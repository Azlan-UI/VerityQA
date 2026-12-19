import { redactUrl } from '../../common/evidence-cleaner';

const MAX_URL = 2048;
const MAX_SKIPPED = 50;
/** Pages that differ only by an ID, such as /products/1 and /products/2. */
const MAX_SIMILAR_PAGES = 3;

/** Opening these links could change something, even with a plain GET. */
const RISKY =
  /(^|[^a-z])(log[-_ ]?(out|off)|sign[-_ ]?(out|off)|delete|remove|destroy|unsubscribe|deactivate|cancel|buy|purchase|add[-_ ]?to[-_ ]?(cart|basket|bag|wishlist))([^a-z]|$)/i;
const NOT_A_PAGE =
  /\.(7z|avi|bmp|css|csv|docx?|dmg|eot|exe|gif|gz|ico|iso|jpe?g|js|json|map|mjs|mov|mp[34]|msi|ogg|pdf|png|pptx?|rar|rss|svg|tar|tgz|tiff?|ttf|txt|wav|webm|webp|woff2?|xlsx?|xml|zip)$/i;
const ID_SEGMENT =
  /^(\d+|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{16,}|(?=.*\d)(?=.*[a-z])\w{24,}|.+(@|%40).+)$/i;

export const isStaticFile = (path: string) => NOT_A_PAGE.test(path);

/** Replaces segments that look like IDs or tokens: /users/42 -> /users/{id}. */
export const templatePath = (path: string) =>
  path
    .split('/')
    .map((segment) => (ID_SEGMENT.test(segment) ? '{id}' : segment))
    .join('/');

export function isRisky(url: URL): boolean {
  const text = url.pathname + url.search + url.hash;
  try {
    return RISKY.test(decodeURIComponent(text));
  } catch {
    return RISKY.test(text);
  }
}

/** Drops the fragment unless it is a client-side route such as #/cart. */
function pageUrl(target: URL): URL {
  const url = new URL(target);
  if (!/^#!?\//.test(url.hash)) url.hash = '';
  return url;
}

/** Identifies a page. Query values usually select data, not another page. */
export function pageKey(target: URL): string {
  const url = pageUrl(target);
  const names = [...new Set(url.searchParams.keys())].sort();
  const path = url.pathname.replace(/\/+$/, '') || '/';
  return `${path}${url.hash}${names.length ? `?${names.join('&')}` : ''}`;
}

/** Decides which URLs one crawl may open. Each page is admitted once. */
export class CrawlScope {
  readonly origin: string;
  readonly skippedLinks = new Set<string>();
  /** True once a page was left out because of the page limit. */
  full = false;
  private readonly admitted = new Set<string>();
  private readonly similar = new Map<string, number>();

  constructor(
    baseUrl: string,
    private readonly maxPages: number,
  ) {
    this.origin = new URL(baseUrl).origin;
  }

  contains(url: URL): boolean {
    return url.origin === this.origin;
  }

  /** Returns the URL to open, or null if it must not be opened (again). */
  admit(target: URL): string | null {
    if (!this.contains(target) || target.username || target.password) {
      return null;
    }
    const url = pageUrl(target);
    if (url.href.length > MAX_URL || isStaticFile(url.pathname)) return null;
    if (isRisky(url)) {
      if (this.skippedLinks.size < MAX_SKIPPED) {
        this.skippedLinks.add(redactUrl(url));
      }
      return null;
    }

    const key = pageKey(url);
    if (this.admitted.has(key)) return null;
    const template = templatePath(key);
    const similar = this.similar.get(template) ?? 0;
    if (template !== key && similar >= MAX_SIMILAR_PAGES) return null;
    if (this.admitted.size >= this.maxPages) {
      this.full = true;
      return null;
    }
    this.admitted.add(key);
    this.similar.set(template, similar + 1);
    return url.href;
  }
}
