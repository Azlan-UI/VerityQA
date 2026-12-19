import { type APIRequestContext, request as httpClient } from 'playwright';
import { isObject } from '../../common/evidence-cleaner';
import type {
  TestAssertion,
  TestStep,
} from '../../database/entities/test-case.entity';
import { AssertionType } from '../../database/entities/test-case.enums';
import type { CheckOutcome } from '../../database/entities/test-result.entity';
import { RUN_LIMITS } from '../run-limits';
import type { DriverContext, StepInfo, TestDriver } from './driver';
import { connectionProblem } from './connection-problem';
import { TestProblem } from './test-problem';

const TOKEN_NAMES = /^(access_?token|auth_?token|id_?token|token|jwt|bearer)$/i;

interface LastResponse {
  status: number;
  durationMs: number;
  body: unknown;
  isJson: boolean;
}

/**
 * Sends a test's requests. Cookies last for the test. A token that the API
 * returns for the test account is sent with the requests that follow.
 */
export class ApiDriver implements TestDriver {
  private last: LastResponse | null = null;
  private token: string | null = null;

  private constructor(
    private readonly client: APIRequestContext,
    private readonly context: DriverContext,
  ) {}

  static async start(context: DriverContext): Promise<ApiDriver> {
    const client = await httpClient.newContext({
      proxy: { server: context.proxyUrl },
      userAgent: 'VerityQA',
    });
    return new ApiDriver(client, context);
  }

  async step(step: TestStep, { secret }: StepInfo): Promise<string> {
    const { redactor, log, target } = this.context;
    const url = target.baseUrl + step.path;
    const started = performance.now();
    let response;
    let body: Buffer;
    try {
      response = await this.client.fetch(url, {
        method: step.method,
        // A redirect is an answer the test may want to check.
        maxRedirects: 0,
        timeout: RUN_LIMITS.navigationTimeoutMs,
        headers: {
          accept: 'application/json, */*;q=0.5',
          ...(step.body ? { 'content-type': 'application/json' } : {}),
          ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        },
        ...(step.body ? { data: Buffer.from(step.body) } : {}),
      });
      body = await response.body();
    } catch (error) {
      throw connectionProblem(error, url, this.context);
    }
    const durationMs = Math.round(performance.now() - started);
    const status = response.status();
    const text = body.toString('utf8');
    const json = parseJson(text);
    this.last = { status, durationMs, body: json, isJson: json !== undefined };

    log(`  ${step.method} ${redactor.url(url)}`);
    if (step.body) {
      log(indent(`sent: ${redactor.json(JSON.parse(step.body))}`));
    }
    const type = response.headers()['content-type'] ?? 'no content type';
    log(
      `  answered ${status} in ${durationMs} ms, ${redactor.text(type, 100)}`,
    );
    const { location } = response.headers();
    if (location) log(`  location: ${redactor.url(location)}`);
    if (text) {
      const shown = this.last.isJson
        ? redactor.json(json)
        : redactor.text(text, 5000);
      log(indent(`body: ${shown}`));
    }
    if (secret && response.ok()) this.token = findToken(json) ?? this.token;
    return `Answered ${status} in ${durationMs} ms`;
  }

  check(assertion: TestAssertion): Promise<CheckOutcome> {
    return Promise.resolve(this.compare(assertion));
  }

  collect(): Promise<[]> {
    return Promise.resolve([]);
  }

  async close(): Promise<void> {
    await this.client.dispose();
  }

  private compare({ type, target = '', value = '' }: TestAssertion) {
    if (!this.last) throw new TestProblem('There was no response to check');
    const { status, durationMs, body, isJson } = this.last;
    switch (type) {
      case AssertionType.STATUS_IS: {
        const ok = new RegExp(`^${value.replace(/x/gi, '\\d')}$`).test(
          String(status),
        );
        const hint =
          !ok && status === 401 && !this.token
            ? '. The test did not sign in first'
            : '';
        return { ok, detail: `The status was ${status}${hint}` };
      }
      case AssertionType.RESPONDS_WITHIN_MS:
        return {
          ok: durationMs <= Number(value),
          detail: `The answer took ${durationMs} ms`,
        };
      case AssertionType.BODY_HAS:
      case AssertionType.BODY_EQUALS: {
        if (!isJson) return { ok: false, detail: 'The answer was not JSON' };
        const found = readField(body, target);
        if (found === undefined) {
          return { ok: false, detail: `The answer has no field "${target}"` };
        }
        if (type === AssertionType.BODY_HAS) return { ok: true, detail: null };
        // The field's name decides whether its value is safe to show.
        const name = target.split('.').at(-1) ?? target;
        const shown = this.context.redactor.json({ [name]: found }, 300);
        return { ok: isSame(found, value), detail: `The answer has ${shown}` };
      }
      default:
        throw new TestProblem(`${type} cannot be checked on a response`);
    }
  }
}

const indent = (text: string) =>
  text
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** Reads a path such as items.0.name. */
export function readField(body: unknown, path: string): unknown {
  let current = body;
  for (const key of path.split('.')) {
    if (typeof current !== 'object' || current === null) return undefined;
    if (!Object.hasOwn(current, key)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** Expected values are text, so "2" also matches the number 2. */
export function isSame(found: unknown, expected: string): boolean {
  if (typeof found === 'string') return found === expected;
  return JSON.stringify(found) === JSON.stringify(parseJson(expected));
}

/** Looks for a sign-in token near the top of the response. */
export function findToken(body: unknown, depth = 0): string | null {
  if (!isObject(body) || depth > 2) return null;
  for (const [key, value] of Object.entries(body)) {
    if (TOKEN_NAMES.test(key) && typeof value === 'string' && value) {
      // Anything else could not be sent as a header.
      return /^[\x21-\x7e]+$/.test(value) ? value : null;
    }
  }
  for (const value of Object.values(body)) {
    const token = findToken(value, depth + 1);
    if (token) return token;
  }
  return null;
}
