import type { Browser, BrowserContext, Page, Response } from 'playwright';
import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type {
  TestAssertion,
  TestStep,
} from '../../database/entities/test-case.entity';
import {
  AssertionType,
  StepAction,
} from '../../database/entities/test-case.enums';
import type { CheckOutcome } from '../../database/entities/test-result.entity';
import { EvidenceKind } from '../../database/entities/test-run.enums';
import { RUN_LIMITS } from '../run-limits';
import { checkAccessibility } from './accessibility';
import { connectionProblem } from './connection-problem';
import type {
  DriverContext,
  EvidenceFile,
  StepInfo,
  TestDriver,
} from './driver';
import { chooseOption, findControl } from './page-controls';
import { TestProblem } from './test-problem';
import { cleanTrace } from './trace-cleaner';

const POLL_MS = 200;
const QUIET_TIMEOUT_MS = 3000;
const SCREENSHOT_TIMEOUT_MS = 10_000;
const MAX_LOGGED_EVENTS = 200;

/** Carries out a test's steps in a fresh browser profile. */
export class BrowserDriver implements TestDriver {
  private crashed = false;
  private tracing = false;
  /** The test account's password was readable, so no pictures are kept. */
  private exposed = false;

  private constructor(
    private readonly session: BrowserContext,
    private page: Page,
    private readonly context: DriverContext,
  ) {}

  static async start(
    browser: Browser,
    context: DriverContext,
  ): Promise<BrowserDriver> {
    const session = await browser.newContext({
      proxy: { server: context.proxyUrl, bypass: '<-loopback>' },
      viewport: { width: 1280, height: 800 },
      serviceWorkers: 'block',
      acceptDownloads: false,
    });
    try {
      session.setDefaultTimeout(RUN_LIMITS.stepTimeoutMs);
      session.setDefaultNavigationTimeout(RUN_LIMITS.navigationTimeoutMs);
      const page = await session.newPage();
      const driver = new BrowserDriver(session, page, context);
      await driver.limitNetwork();
      driver.recordEvents();
      return driver;
    } catch (error) {
      await session.close().catch(() => undefined);
      throw error;
    }
  }

  async step(step: TestStep, info: StepInfo): Promise<string | null> {
    // A trace records typed text, so it starts after the account was used.
    if (!info.secret && !info.secretAhead) await this.startTrace();
    try {
      return await this.act(step);
    } catch (error) {
      throw error instanceof TestProblem ? error : this.explain(error, step);
    } finally {
      await this.lookForPassword();
    }
  }

  async check(assertion: TestAssertion): Promise<CheckOutcome> {
    const { type, value = '' } = assertion;
    const { redactor } = this.context;
    switch (type) {
      case AssertionType.URL_CONTAINS: {
        const ok = await this.poll(() => this.page.url().includes(value));
        const address = redactor.url(this.page.url());
        return { ok, detail: `The address was ${address}` };
      }
      case AssertionType.TITLE_CONTAINS: {
        const wanted = value.toLowerCase();
        let title = '';
        const ok = await this.poll(async () => {
          title = await this.page.title();
          return title.toLowerCase().includes(wanted);
        });
        return { ok, detail: `The title was "${title}"` };
      }
      case AssertionType.TEXT_VISIBLE: {
        const ok = await this.poll(() => this.shows(value));
        return { ok, detail: ok ? null : 'The text was not on the page' };
      }
      case AssertionType.TEXT_NOT_VISIBLE: {
        const ok = await this.poll(async () => !(await this.shows(value)));
        return { ok, detail: ok ? null : 'The text was on the page' };
      }
      case AssertionType.ACCESSIBLE:
        return checkAccessibility(this.page).catch((error: unknown) => {
          throw this.explain(error);
        });
      default:
        throw new TestProblem(`${type} cannot be checked on a page`);
    }
  }

  async collect(passed: boolean): Promise<EvidenceFile[]> {
    const { log, redactor } = this.context;
    if (this.crashed || this.page.isClosed()) return [];
    await this.lookForPassword();
    if (this.exposed) {
      log('No pictures were kept, because the page showed the password');
      return [];
    }
    const files: EvidenceFile[] = [];
    const picture = await this.page
      .screenshot({ timeout: SCREENSHOT_TIMEOUT_MS })
      .catch(() => null);
    if (picture)
      files.push({ kind: EvidenceKind.SCREENSHOT, content: picture });
    else log('The screenshot could not be taken');
    if (this.tracing && !passed) {
      const trace = cleanTrace(await this.readTrace(), redactor);
      files.push({ kind: EvidenceKind.TRACE, content: trace });
    }
    return files;
  }

  async close(): Promise<void> {
    await this.session.close();
  }

  private async act(step: TestStep): Promise<string | null> {
    const { action, target = '', value = '' } = step;
    if (action === StepAction.OPEN) {
      return this.open(this.context.target.baseUrl + step.path);
    }
    if (action === StepAction.REQUEST) {
      throw new TestProblem('Requests cannot be sent from a browser test');
    }
    const { control, matches } = await findControl(this.page, action, target);
    switch (action) {
      case StepAction.CLICK:
        await control.click();
        break;
      case StepAction.FILL:
        await control.fill(value);
        break;
      case StepAction.SELECT:
        await chooseOption(control, value);
        break;
      case StepAction.CHECK:
        await control.check();
        break;
    }
    if (action !== StepAction.FILL) await this.settle();
    return matches > 1
      ? `${matches} controls have this name; the first was used`
      : null;
  }

  private async open(url: string): Promise<string | null> {
    let response: Response | null;
    try {
      response = await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    } catch (error) {
      throw this.crashed
        ? this.explain(error)
        : connectionProblem(error, url, this.context);
    }
    await this.settle();
    const status = response?.status();
    return status ? `The page answered with status ${status}` : null;
  }

  /** Waits until the page is quiet, but not for long: some never are. */
  private async settle(): Promise<void> {
    // After a click, the page needs a moment before it starts to change.
    await sleep(POLL_MS);
    await this.page
      .waitForLoadState('load', { timeout: RUN_LIMITS.stepTimeoutMs })
      .catch(() => undefined);
    await this.page
      .waitForLoadState('networkidle', { timeout: QUIET_TIMEOUT_MS })
      .catch(() => undefined);
  }

  private async poll(test: () => boolean | Promise<boolean>): Promise<boolean> {
    const deadline = Date.now() + RUN_LIMITS.checkTimeoutMs;
    for (;;) {
      try {
        if (await test()) return true;
      } catch (error) {
        // Reading can fail while the page changes, but not once it is gone.
        if (this.crashed || this.page.isClosed()) throw this.explain(error);
      }
      if (Date.now() >= deadline) return false;
      await sleep(POLL_MS);
    }
  }

  private async shows(text: string): Promise<boolean> {
    const found = this.page.getByText(text).filter({ visible: true });
    return (await found.count()) > 0;
  }

  private explain(error: unknown, step?: TestStep): TestProblem {
    if (this.crashed || !this.session.browser()?.isConnected()) {
      return new TestProblem('The browser crashed', true);
    }
    if (this.page.isClosed()) return new TestProblem('The page was closed');
    const message = error instanceof Error ? error.message : '';
    let reason = 'it did not react in time';
    if (message.includes('intercepts pointer events')) {
      reason = 'something else covers it';
    } else if (message.includes('not enabled')) {
      reason = 'it is disabled';
    } else if (message.includes('not editable')) {
      reason = 'it cannot be changed';
    }
    return new TestProblem(
      step?.target
        ? `"${step.target}" could not be used: ${reason}`
        : 'The page did not react in time',
    );
  }

  /** The proxy enforces this too; here it also keeps the log readable. */
  private async limitNetwork(): Promise<void> {
    const { allowedHosts } = this.context.target;
    await this.session.routeWebSocket(/.*/, (socket) => void socket.close());
    await this.session.route('**/*', (route) =>
      allowedHosts.includes(new URL(route.request().url()).hostname)
        ? route.continue()
        : route.abort('blockedbyclient'),
    );
  }

  private recordEvents(): void {
    const { target, log, redactor } = this.context;
    let events = 0;
    const note = (line: string) => {
      events += 1;
      if (events <= MAX_LOGGED_EVENTS) log(`  ${line}`);
    };

    const follow = (page: Page) => {
      page.on('crash', () => {
        this.crashed = true;
      });
      page.on('pageerror', ({ message }) =>
        note(`page error: ${redactor.text(message, 500)}`),
      );
    };
    follow(this.page);
    // A link may open a new tab; the test goes on there.
    this.session.on('page', (page) => {
      follow(page);
      this.page = page;
      page.on('close', () => {
        this.page = this.session.pages().at(-1) ?? page;
      });
    });

    this.session.on('console', (message) => {
      const type = message.type();
      if (type !== 'error' && type !== 'warning') return;
      note(`console ${type}: ${redactor.text(message.text(), 500)}`);
    });
    const refused = new Set<string>();
    this.session.on('requestfailed', (request) => {
      const { hostname } = new URL(request.url());
      if (target.allowedHosts.includes(hostname)) {
        const reason = request.failure()?.errorText ?? 'failed';
        note(`${request.method()} ${redactor.url(request.url())}: ${reason}`);
      } else if (!refused.has(hostname)) {
        refused.add(hostname);
        note(`blocked: ${hostname} is not an allowed host`);
      }
    });
    this.session.on('response', (response) => {
      const request = response.request();
      const isApi = ['xhr', 'fetch'].includes(request.resourceType());
      if (!isApi && response.status() < 400) return;
      note(
        `${request.method()} ${redactor.url(response.url())}: ${response.status()}`,
      );
    });
  }

  private async startTrace(): Promise<void> {
    if (this.tracing) return;
    this.tracing = true;
    // Snapshots would also keep requests, cookies and form values.
    await this.session.tracing.start({ screenshots: true, snapshots: false });
  }

  private async readTrace(): Promise<Buffer> {
    const path = join(tmpdir(), `verityqa-${randomUUID()}.zip`);
    try {
      await this.session.tracing.stop({ path });
      return await readFile(path);
    } finally {
      await rm(path, { force: true });
    }
  }

  /** Password fields show dots, but a page can repeat the value elsewhere. */
  private async lookForPassword(): Promise<void> {
    if (this.exposed || this.crashed || this.page.isClosed()) return;
    const text = await this.page
      .evaluate(() =>
        [...document.querySelectorAll<HTMLInputElement>('input, textarea')]
          .filter(({ type }) => type !== 'password')
          .map(({ value }) => value)
          .concat(document.body?.innerText ?? '')
          .join('\n'),
      )
      .catch(() => '');
    this.exposed = this.context.hasPassword(text);
  }
}
