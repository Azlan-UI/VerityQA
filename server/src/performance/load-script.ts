import type {
  LoadRequest,
  PerformanceConfig,
} from '../database/entities/performance-run.entity';
import type { LoadStage } from './load-plan';
import { PERFORMANCE_LIMITS } from './performance-limits';

/** The name under which the script reports when the load began. */
export const STARTED_METRIC = 'verityqa_started';
/** Begins the line that says why the sign-in did not work. */
export const SIGN_IN_FAILED = 'verityqa-sign-in-failed';

/**
 * The only k6 script that VerityQA runs. It is never changed or added to:
 * whatever a run needs is read as data from config.json, and the test account
 * comes from the environment so that it is never written to a file.
 */
export const LOAD_SCRIPT = `import http from 'k6/http';
import exec from 'k6/execution';
import { sleep } from 'k6';
import { Gauge } from 'k6/metrics';

const config = JSON.parse(open('./config.json'));
const started = new Gauge('${STARTED_METRIC}');

export const options = {
  scenarios: {
    load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: config.stages,
      gracefulRampDown: '10s',
      gracefulStop: '10s',
    },
  },
  rps: config.requestsPerSecond,
  maxRedirects: 0,
  discardResponseBodies: true,
  setupTimeout: '30s',
  systemTags: ['name', 'status', 'error_code'],
  userAgent: 'VerityQA',
};

function send(request, name, headers, responseType) {
  return http.request(request.method, config.baseUrl + request.url, request.body, {
    headers: Object.assign(
      { Accept: 'application/json, */*;q=0.5' },
      request.body ? { 'Content-Type': 'application/json' } : {},
      headers,
    ),
    tags: { name: name },
    timeout: config.timeoutMs,
    responseType: responseType,
  });
}

function findToken(value, depth) {
  if (typeof value !== 'object' || value === null || depth > 2) return null;
  for (const key of Object.keys(value)) {
    const found = value[key];
    if (
      /^(access_?token|auth_?token|id_?token|token|jwt|bearer)$/i.test(key) &&
      typeof found === 'string' &&
      /^[\\x21-\\x7e]+$/.test(found)
    ) {
      return found;
    }
  }
  for (const key of Object.keys(value)) {
    const found = findToken(value[key], depth + 1);
    if (found) return found;
  }
  return null;
}

export function setup() {
  if (!config.signIn) return {};
  const inJson = (text) => JSON.stringify(text || '').slice(1, -1);
  const body = (config.signIn.body || '')
    .replace(/\\{\\{\\s*account\\.username\\s*\\}\\}/g, () => inJson(__ENV.VERITYQA_USERNAME))
    .replace(/\\{\\{\\s*account\\.password\\s*\\}\\}/g, () => inJson(__ENV.VERITYQA_PASSWORD));
  const response = send(
    { method: config.signIn.method, url: config.signIn.url, body: body },
    'sign-in',
    {},
    'text',
  );
  if (response.status < 200 || response.status > 399) {
    throw new Error('${SIGN_IN_FAILED} ' + response.status);
  }
  const headers = {};
  let answer = null;
  try {
    answer = JSON.parse(response.body);
  } catch (error) {
    // A sign-in may answer with a cookie only.
  }
  const token = findToken(answer, 0);
  if (token) headers.Authorization = 'Bearer ' + token;
  const cookies = Object.keys(response.cookies).map(
    (name) => name + '=' + response.cookies[name][0].value,
  );
  if (cookies.length > 0) headers.Cookie = cookies.join('; ');
  return headers;
}

let sent = 0;

export default function (headers) {
  if (exec.vu.iterationInInstance === 0) started.add(exec.scenario.startTime);
  for (let index = 0; index < config.requests.length; index += 1) {
    if (config.requestsPerUser && sent >= config.requestsPerUser) {
      sleep(1);
      return;
    }
    sent += 1;
    send(config.requests[index], String(index), headers, 'none');
    if (config.thinkTimeMs > 0) sleep(config.thinkTimeMs / 1000);
  }
}
`;

/** What the script reads. Contains no secrets. */
export function buildScriptConfig(
  baseUrl: string,
  config: PerformanceConfig,
  stages: LoadStage[],
): string {
  const request = ({ method, url, body }: LoadRequest) => ({
    method,
    url,
    body,
  });
  return JSON.stringify({
    baseUrl,
    stages: stages.flatMap(({ users, rampSeconds, holdSeconds }) => [
      { duration: `${rampSeconds}s`, target: users },
      { duration: `${holdSeconds}s`, target: users },
    ]),
    requestsPerSecond: config.requestsPerSecond,
    requestsPerUser: config.requestsPerUser,
    thinkTimeMs: config.thinkTimeMs,
    timeoutMs: PERFORMANCE_LIMITS.requestTimeoutMs,
    requests: config.requests.map(request),
    signIn: config.signIn && request(config.signIn),
  });
}
