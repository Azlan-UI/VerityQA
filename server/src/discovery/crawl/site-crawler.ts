import { Injectable, Logger } from '@nestjs/common';
import {
  Configuration,
  log as crawleeLog,
  LogLevel,
  MemoryStorageBackend,
  playwrightBrowserPool,
  PlaywrightCrawler,
  type PlaywrightCrawlingContext,
} from '@crawlee/playwright';
import { setTimeout as sleep } from 'node:timers/promises';
import { type Page, request as httpClient } from 'playwright';
import { browserOptions } from '../../common/browser-options';
import { cleanText, redactUrl } from '../../common/evidence-cleaner';
import {
  GuardedProxy,
  TargetConnector,
} from '../../common/target-safety/guarded-proxy';
import { TargetGuardService } from '../../common/target-safety/target-guard.service';
import type { DiscoveredPage } from '../../database/entities/discovered-page.entity';
import type {
  DiscoveryLimits,
  DiscoverySummary,
} from '../../database/entities/discovery-run.entity';
import { DiscoveredPageStatus } from '../../database/entities/discovery.enums';
import { classifyPage, isLoginPath } from './classify-page';
import { CrawlScope, isRisky, pageKey } from './crawl-scope';
import { type ObservedEndpoint, ObservedEndpoints } from './observed-endpoints';
import { inspectPage } from './page-inspector';

const SETTLE_MS = 5000;
const MAX_SITEMAP_BYTES = 2 * 1024 * 1024;
const MAX_BLOCKED_HOSTS = 50;
const SERVER_ERRORS = Array.from({ length: 100 }, (_, i) => 500 + i);
const READ_ONLY = new Set(['GET', 'HEAD', 'OPTIONS']);

export type CrawledPage = Pick<
  DiscoveredPage,
  | 'url'
  | 'path'
  | 'title'
  | 'status'
  | 'httpStatus'
  | 'detail'
  | 'depth'
  | 'pageType'
  | 'moduleCandidate'
  | 'elementsJson'
>;

export interface CrawlTarget {
  baseUrl: string;
  startPaths: string[];
  allowedHosts: string[];
  limits: DiscoveryLimits;
}

export type CrawlResult = Pick<
  DiscoverySummary,
  'stoppedBy' | 'blockedHosts' | 'skippedLinks'
> & { pages: CrawledPage[]; endpoints: ObservedEndpoint[] };

/**
 * Opens a site's pages in a real browser and records what they show.
 *
 * It only reads: it never clicks, types or submits, it opens no link that
 * looks like an action, and requests that could change data are recorded but
 * stopped before they leave the browser.
 */
@Injectable()
export class SiteCrawler {
  private readonly logger = new Logger(SiteCrawler.name);

  constructor(
    private readonly guard: TargetGuardService,
    private readonly connector: TargetConnector,
  ) {}

  /** Aborting the signal ends the crawl early with what was found so far. */
  async crawl(
    target: CrawlTarget,
    onPage: (page: CrawledPage) => Promise<void>,
    signal: AbortSignal,
  ): Promise<CrawlResult> {
    const { limits, allowedHosts } = target;
    const scope = new CrawlScope(target.baseUrl, limits.maxPages);
    const endpoints = new ObservedEndpoints(allowedHosts, target.baseUrl);
    const blockedHosts = new Set<string>();
    const pages: CrawledPage[] = [];
    let stoppedBy: CrawlResult['stoppedBy'] = null;

    const limit = new AbortController();
    const stopped = AbortSignal.any([signal, limit.signal]);
    const limitReached = (reason: 'TIME' | 'DATA') => {
      if (stopped.aborted) return;
      stoppedBy = reason;
      limit.abort();
    };
    const timer = setTimeout(() => limitReached('TIME'), limits.maxDurationMs);
    const proxy = await GuardedProxy.start(this.guard, this.connector, {
      allowedHosts,
      maxDownloadBytes: limits.maxDownloadBytes,
      readOnly: true,
      onLimit: () => limitReached('DATA'),
    });

    /** Where each page's main navigation failed, if it did. */
    const failedAt = new WeakMap<Page, URL>();
    let currentPage: Page | undefined;
    let nextOpening = 0;

    const save = async (page: CrawledPage) => {
      if (stopped.aborted) return;
      pages.push(page);
      await onPage(page);
    };

    const enqueue = async (urls: URL[], depth: number) => {
      const requests = urls.flatMap((url) => {
        const admitted = scope.admit(url);
        return admitted
          ? [{ url: admitted, uniqueKey: admitted, userData: { depth } }]
          : [];
      });
      if (requests.length > 0) await crawler.addRequests(requests);
    };

    /** Sets up the network rules before anything is loaded. */
    const prepare = async (page: Page, requested: string) => {
      currentPage = page;
      const context = page.context();
      await context.routeWebSocket(/.*/, (socket) => void socket.close());
      await context.route('**/*', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (!allowedHosts.includes(url.hostname)) {
          blockedHosts.add(url.hostname);
          return route.abort('blockedbyclient');
        }
        if (!READ_ONLY.has(request.method())) {
          endpoints.add(request);
          return route.abort('blockedbyclient');
        }
        // A script on the page is trying to go somewhere else.
        const leaves =
          request.isNavigationRequest() && request.url() !== requested;
        if (leaves && isRisky(url)) return route.abort('blockedbyclient');
        return route.continue();
      });
      context.on('response', (response) =>
        endpoints.add(response.request(), response),
      );
      page.on('requestfailed', (request) => {
        if (
          request.isNavigationRequest() &&
          request.frame() === page.mainFrame()
        ) {
          failedAt.set(page, new URL(request.url()));
        }
      });
    };

    const visit = async ({
      page,
      request,
      response,
    }: PlaywrightCrawlingContext) => {
      await page
        .waitForLoadState('networkidle', { timeout: SETTLE_MS })
        .catch(() => undefined);
      if (stopped.aborted) return;

      const requested = new URL(request.url);
      const landed = new URL(page.url());
      const depth = depthOf(request);
      const httpStatus = response?.status() ?? null;
      const base = { ...describe(requested, depth), httpStatus };

      if (pageKey(landed) !== pageKey(requested) || !scope.contains(landed)) {
        const needsLogin =
          isLoginPath(landed.pathname + landed.hash) &&
          !isLoginPath(requested.pathname + requested.hash);
        await save({
          ...base,
          httpStatus: null,
          status: needsLogin
            ? DiscoveredPageStatus.PROTECTED
            : DiscoveredPageStatus.REDIRECTED,
          detail: `${needsLogin ? 'Asks for a sign-in at' : 'Redirects to'} ${redactUrl(landed)}`,
        });
        await enqueue([landed], depth);
        return;
      }
      if (httpStatus === 401 || httpStatus === 403) {
        await save({
          ...base,
          status: DiscoveredPageStatus.PROTECTED,
          detail: 'The server refused access without a sign-in',
        });
        return;
      }
      const contentType = response?.headers()['content-type'] ?? 'text/html';
      const isHtml = /html/i.test(contentType);
      if ((httpStatus ?? 200) >= 400 || !isHtml) {
        await save({
          ...base,
          status: DiscoveredPageStatus.INACCESSIBLE,
          detail: isHtml
            ? `The server answered with status ${httpStatus}`
            : 'This is a file, not a page',
        });
        return;
      }

      const { title, elements, hrefs } = await inspectPage(page, scope.origin);
      await save({
        ...base,
        title,
        status: DiscoveredPageStatus.ACCESSIBLE,
        elementsJson: elements,
        ...classifyPage(base.path, title, elements),
      });
      if (depth < limits.maxDepth) {
        await enqueue(
          hrefs.filter((href) => URL.canParse(href)).map((h) => new URL(h)),
          depth + 1,
        );
      }
    };

    crawleeLog.setLevel(LogLevel.OFF);
    const browserPool = playwrightBrowserPool({
      headless: true,
      useFingerprints: false,
      launchContext: {
        useIncognitoPages: true,
        launchOptions: {
          ...browserOptions(),
          proxy: { server: proxy.url, bypass: '<-loopback>' },
        },
      },
      prePageCreateHooks: [
        (_id, _controller, options) => {
          if (!options) return;
          options.serviceWorkers = 'block';
          options.acceptDownloads = false;
        },
      ],
    });
    const crawler = new PlaywrightCrawler({
      minConcurrency: 1,
      maxConcurrency: 1,
      maxRequestRetries: limits.pageRetries,
      navigationTimeoutSecs: limits.pageTimeoutMs / 1000,
      requestHandlerTimeoutSecs: limits.pageTimeoutMs / 1000,
      // The status of a page that refuses or fails is recorded, not retried.
      blockedStatusCodes: [],
      ignoreHttpErrorStatusCodes: SERVER_ERRORS,
      saveResponseCookies: false,
      browserPool,
      configuration: new Configuration({
        persistStorage: false,
        purgeOnStart: false,
      }),
      storageBackend: new MemoryStorageBackend(),
      preNavigationHooks: [
        async ({ page, request, gotoOptions }) => {
          gotoOptions.waitUntil = 'domcontentloaded';
          await prepare(page, request.url);
          const wait = nextOpening - Date.now();
          nextOpening = Math.max(nextOpening, Date.now());
          nextOpening += limits.requestIntervalMs;
          if (wait > 0) {
            await sleep(wait, undefined, { signal: stopped }).catch(
              () => undefined,
            );
          }
        },
      ],
      requestHandler: visit,
      errorHandler: ({ page, request }) => {
        const failed = page && failedAt.get(page);
        // Retrying cannot change where the site redirects to.
        if (failed && !scope.contains(failed)) request.noRetry = true;
      },
      failedRequestHandler: async ({ page, request }, error) => {
        const requested = new URL(request.url);
        const failed = page && failedAt.get(page);
        const base = describe(requested, depthOf(request));
        if (failed && !scope.contains(failed)) {
          await save({
            ...base,
            status: DiscoveredPageStatus.REDIRECTED,
            detail: `Redirects to another site: ${failed.origin}`,
          });
          return;
        }
        await save({
          ...base,
          status: DiscoveredPageStatus.INACCESSIBLE,
          detail:
            proxy.blocked.get(requested.hostname) ??
            loadError(error, limits.pageTimeoutMs),
        });
      },
    });

    const halt = () => {
      crawler.stop();
      // Ends the page that is loading instead of waiting for it.
      void currentPage?.close().catch(() => undefined);
    };
    stopped.addEventListener('abort', halt, { once: true });

    try {
      await enqueue(
        ['', ...target.startPaths].map(
          (path) => new URL(target.baseUrl + path),
        ),
        0,
      );
      await enqueue(await this.readSitemap(scope.origin, proxy.url), 1);
      if (!stopped.aborted) await crawler.run();
    } finally {
      clearTimeout(timer);
      stopped.removeEventListener('abort', halt);
      await crawler
        .destroy()
        .finally(() => browserPool.destroy())
        .catch((error: unknown) => {
          this.logger.warn(`Browser did not close cleanly: ${String(error)}`);
        });
      await proxy.close();
    }

    for (const host of proxy.blocked.keys()) blockedHosts.add(host);
    return {
      pages,
      endpoints: endpoints.all,
      stoppedBy: stoppedBy ?? (scope.full ? 'PAGES' : null),
      blockedHosts: [...blockedHosts].slice(0, MAX_BLOCKED_HOSTS),
      skippedLinks: [...scope.skippedLinks],
    };
  }

  /** Any problem just means there is no usable sitemap. */
  private async readSitemap(origin: string, proxy: string): Promise<URL[]> {
    const client = await httpClient.newContext({ proxy: { server: proxy } });
    try {
      const response = await client.get(`${origin}/sitemap.xml`, {
        maxRedirects: 0,
        timeout: 10_000,
      });
      if (!response.ok()) return [];
      const text = (await response.text()).slice(0, MAX_SITEMAP_BYTES);
      return [...text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)]
        .map(([, url]) => url.replaceAll('&amp;', '&'))
        .filter((url) => URL.canParse(url))
        .slice(0, 1000)
        .map((url) => new URL(url));
    } catch {
      return [];
    } finally {
      await client.dispose();
    }
  }
}

/** Set when a page is added, so it is always there. */
const depthOf = (request: { userData: unknown }) =>
  (request.userData as { depth: number }).depth;

const describe = (url: URL, depth: number) => ({
  url: redactUrl(url),
  path: cleanText(url.pathname + url.hash, 1024) ?? '/',
  depth,
  title: null,
  httpStatus: null,
  detail: null,
  pageType: null,
  moduleCandidate: null,
  elementsJson: null,
});

function loadError(error: Error, timeoutMs: number): string {
  if (/timed? ?out/i.test(error.message)) {
    return `The page did not load within ${timeoutMs / 1000} seconds`;
  }
  const code = /net::(ERR_[A-Z_]+)/.exec(error.message)?.[1];
  return `The page could not be loaded${code ? ` (${code})` : ''}`;
}
