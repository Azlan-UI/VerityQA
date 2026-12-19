import { Injectable, Logger } from '@nestjs/common';
import { type Browser, chromium } from 'playwright';
import {
  GuardedProxy,
  TargetConnector,
} from '../../common/target-safety/guarded-proxy';
import { TargetGuardService } from '../../common/target-safety/target-guard.service';
import type { TestCredentials } from '../../connections/credentials-cipher';
import { StepAction } from '../../database/entities/test-case.enums';
import type {
  TestMetrics,
  TestSnapshot,
} from '../../database/entities/test-result.entity';
import {
  EvidenceKind,
  TestResultStatus,
} from '../../database/entities/test-run.enums';
import type { RunTarget } from '../../connections/run-target.service';
import { RUN_LIMITS } from '../run-limits';
import { ApiDriver } from './api-driver';
import { BrowserDriver } from './browser-driver';
import { describeCheck, describeStep } from './describe';
import type { DriverContext, EvidenceFile, TestDriver } from './driver';
import { Redactor } from './redactor';
import { TestInputs, usesAccount } from './test-inputs';
import { TestProblem } from './test-problem';

export interface TestOutcome {
  status: TestResultStatus;
  errorSummary: string | null;
  metrics: TestMetrics;
  evidence: EvidenceFile[];
  /** It stopped for a technical reason, so trying once more could help. */
  technical: boolean;
}

const CLOSE_TIMEOUT_MS = 10_000;
const COLLECT_TIMEOUT_MS = 20_000;

/**
 * Runs tests one at a time. Only the listed actions exist; nothing in a test
 * is ever run as code.
 */
@Injectable()
export class TestRunner {
  private readonly logger = new Logger(TestRunner.name);
  private browser: Browser | null = null;

  constructor(
    private readonly guard: TargetGuardService,
    private readonly connector: TargetConnector,
  ) {}

  /** To stop the test early, abort with a TestProblem that says why. */
  async run(
    test: TestSnapshot,
    target: RunTarget,
    account: TestCredentials | null,
    stop: AbortSignal,
  ): Promise<TestOutcome> {
    const redactor = new Redactor(
      account ? [account.username, account.password] : [],
    );
    const password = new Redactor(account ? [account.password] : []);
    const log = new TestLog(redactor);
    const metrics: TestMetrics = { steps: [], checks: [] };
    const limit = new AbortController();
    const timer = setTimeout(() => {
      const seconds = RUN_LIMITS.testTimeoutMs / 1000;
      limit.abort(
        new TestProblem(`The test did not finish within ${seconds} seconds`),
      );
    }, RUN_LIMITS.testTimeoutMs);
    const signal = AbortSignal.any([stop, limit.signal]);
    log.add(`"${test.title}" on ${redactor.url(target.baseUrl)}`);

    const proxy = await GuardedProxy.start(this.guard, this.connector, {
      allowedHosts: target.allowedHosts,
      maxDownloadBytes: RUN_LIMITS.maxDownloadBytes,
      readOnly: false,
      onLimit: () =>
        limit.abort(new TestProblem('The application sent too much data')),
    });
    const context: DriverContext = {
      target,
      proxyUrl: proxy.url,
      blockedHosts: proxy.blocked,
      redactor,
      hasPassword: (text) => password.contains(text),
      log: (line) => log.add(line),
    };

    let driver: TestDriver | null = null;
    let problem: TestProblem | null = null;
    const evidence: EvidenceFile[] = [];
    try {
      // Everything is filled in first, so a missing value changes nothing.
      const inputs = new TestInputs(test.inputData, account);
      const steps = test.steps.map((step) => inputs.step(step));
      const checks = test.assertions.map((item) => inputs.assertion(item));
      driver = await this.startDriver(test, context);

      const lastSecret = test.steps.findLastIndex(usesAccount);
      for (const [index, step] of steps.entries()) {
        const original = test.steps[index];
        log.add(`step ${index + 1}: ${describeStep(original)}`);
        const started = performance.now();
        const record = (ok: boolean, detail: string | null) => {
          const durationMs = Math.round(performance.now() - started);
          const text = detail && redactor.text(detail);
          metrics.steps.push({ ok, durationMs, detail: text });
          if (text) log.add(`  ${text}`);
        };
        try {
          const info = {
            secret: usesAccount(original),
            secretAhead: index < lastSecret,
          };
          record(true, await unlessStopped(driver.step(step, info), signal));
        } catch (error) {
          record(false, this.toProblem(error).message);
          throw error;
        }
      }

      for (const [index, check] of checks.entries()) {
        const outcome = await unlessStopped(driver.check(check), signal);
        const detail = outcome.detail && redactor.text(outcome.detail);
        metrics.checks.push({ ok: outcome.ok, detail });
        log.add(
          `check ${index + 1}: ${describeCheck(test.assertions[index])}: ${outcome.ok ? 'passed' : 'FAILED'}`,
        );
        if (detail) log.add(`  ${detail}`);
      }
    } catch (error) {
      problem = this.toProblem(error);
      log.add(`stopped: ${redactor.text(problem.message)}`);
    } finally {
      clearTimeout(timer);
    }

    const failed = metrics.checks.findIndex(({ ok }) => !ok);
    let status = TestResultStatus.PASSED;
    let errorSummary: string | null = null;
    if (problem) {
      const started = metrics.steps.some(({ ok }) => ok);
      status = started
        ? TestResultStatus.INCONCLUSIVE
        : TestResultStatus.BLOCKED;
      errorSummary = redactor.text(problem.message, 900);
    } else if (failed >= 0) {
      status = TestResultStatus.FAILED;
      const check = describeCheck(test.assertions[failed]);
      const { detail } = metrics.checks[failed];
      errorSummary = redactor.text(`${check}. ${detail ?? ''}`.trim(), 900);
    }

    if (driver) {
      const passed = status === TestResultStatus.PASSED;
      try {
        const collecting = driver.collect(passed);
        evidence.push(...(await within(collecting, COLLECT_TIMEOUT_MS, [])));
      } catch (error) {
        this.logger.warn(`Could not collect evidence: ${String(error)}`);
      }
      await this.close(driver);
    }
    await proxy.close();
    for (const [host, reason] of proxy.blocked) {
      log.add(`blocked: ${host}: ${reason}`);
    }
    log.add(`result: ${status}`);
    evidence.push({ kind: EvidenceKind.LOG, content: log.toBuffer() });
    return {
      status,
      errorSummary,
      metrics,
      evidence,
      technical: problem?.technical ?? false,
    };
  }

  /** Ends the browser. The next test starts a new one. */
  async stop(): Promise<void> {
    const { browser } = this;
    this.browser = null;
    await browser?.close().catch(() => undefined);
  }

  private async startDriver(
    { steps }: TestSnapshot,
    context: DriverContext,
  ): Promise<TestDriver> {
    if (steps[0].action === StepAction.REQUEST) {
      return ApiDriver.start(context);
    }
    if (!this.browser?.isConnected()) {
      this.browser = await chromium.launch({
        headless: true,
        args: [
          // The browser itself must not look up or contact anything.
          '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
          '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        ],
      });
    }
    return BrowserDriver.start(this.browser, context);
  }

  private async close(driver: TestDriver): Promise<void> {
    const closing = driver.close().then(
      () => true,
      () => false,
    );
    // Whatever hangs must not reach the next test.
    if (!(await within(closing, CLOSE_TIMEOUT_MS, false))) {
      await within(this.stop(), CLOSE_TIMEOUT_MS, undefined);
    }
  }

  private toProblem(error: unknown): TestProblem {
    if (error instanceof TestProblem) return error;
    this.logger.error(error instanceof Error ? error.stack : String(error));
    return new TestProblem('The test runner had an internal problem', true);
  }
}

class TestLog {
  private readonly started = Date.now();
  private readonly lines: string[] = [];

  constructor(private readonly redactor: Redactor) {}

  add(line: string): void {
    const seconds = ((Date.now() - this.started) / 1000).toFixed(1);
    this.lines.push(`[${seconds.padStart(5)}s] ${this.redactor.known(line)}`);
  }

  toBuffer(): Buffer {
    return Buffer.from(`${this.lines.join('\n')}\n`);
  }
}

/** Stops waiting as soon as the signal is aborted. */
async function unlessStopped<T>(
  work: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  let onAbort = () => {};
  const stopped = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason as Error);
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
  // Unfinished work fails later, when the test is closed.
  work.catch(() => undefined);
  try {
    return await Promise.race([work, stopped]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

async function within<T>(
  work: Promise<T>,
  ms: number,
  otherwise: T,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(otherwise), ms);
  });
  work.catch(() => undefined);
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
