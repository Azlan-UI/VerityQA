import { config as loadEnv } from 'dotenv';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { OWNERSHIP_FILE, SHOP_HOST, SHOPPER } from './shop';

/**
 * Fills the running demo (npm run demo) with one project, the way a developer
 * would: through the API, so every rule and audit record applies.
 */
loadEnv({ path: ['.env', '../.env'], quiet: true });

const API = `http://localhost:${process.env.PORT ?? 3000}/api`;
const PROJECT = 'Demo shop';
const COLLECTION = join(__dirname, 'demo-shop.postman_collection.json');

let token = '';

async function call<T = { id: string }>(
  method: string,
  path: string,
  body?: object,
): Promise<T> {
  const isForm = body instanceof FormData;
  const response = await fetch(API + path, {
    method,
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(body && !isForm && { 'content-type': 'application/json' }),
    },
    body: isForm ? body : body && JSON.stringify(body),
  });
  const data = (await response.json()) as T & { message?: unknown };
  if (!response.ok) {
    throw new Error(
      `${method} ${path}: ${response.status} ${JSON.stringify(data.message)}`,
    );
  }
  return data;
}

interface Run {
  id: string;
  status: string;
  errorSummary: string | null;
  completedAt: string | null;
}

async function finish(path: string): Promise<Run> {
  for (const end = Date.now() + 300_000; Date.now() < end; await sleep(1000)) {
    const run = await call<Run>('GET', path);
    if (run.completedAt) return run;
  }
  throw new Error(`${path} did not end in 5 minutes. Is the demo running?`);
}

const open = (path: string) => ({ action: 'OPEN', path });
const request = (method: string, path: string, body?: string) => ({
  action: 'REQUEST',
  method,
  path,
  ...(body && { body }),
});
const sees = (value: string) => ({ type: 'TEXT_VISIBLE', value });
const signIn = [
  open('/login'),
  { action: 'FILL', target: 'Email', value: '{{account.username}}' },
  { action: 'FILL', target: 'Password', value: '{{account.password}}' },
  { action: 'CLICK', target: 'Sign in' },
];
const apiSignIn =
  '{"email":"{{account.username}}","password":"{{account.password}}"}';

const TEST_CASES = [
  {
    title: 'A shopper can sign in',
    module: 'Authentication',
    type: 'FUNCTIONAL',
    priority: 'HIGH',
    steps: signIn,
    assertions: [{ type: 'URL_CONTAINS', value: '/cart' }, sees('Your cart')],
  },
  {
    title: 'A wrong password is refused',
    module: 'Authentication',
    type: 'NEGATIVE',
    steps: [
      request('POST', '/api/login', '{"email":"a@b.test","password":"no"}'),
    ],
    assertions: [{ type: 'STATUS_IS', value: '401' }],
  },
  {
    title: 'The total follows the quantity',
    description: 'Finds a bug that the demo shop has on purpose.',
    module: 'Shopping Cart',
    type: 'FUNCTIONAL',
    priority: 'HIGH',
    steps: [
      ...signIn,
      { action: 'SELECT', target: 'Quantity', value: '2' },
      { action: 'CLICK', target: 'Update cart' },
    ],
    assertions: [sees('2 items'), sees('$50')],
  },
  {
    title: 'The cart API returns the items after signing in',
    module: 'Shopping Cart',
    type: 'API',
    steps: [
      request('POST', '/api/login', apiSignIn),
      request('GET', '/api/cart'),
    ],
    assertions: [
      { type: 'STATUS_IS', value: '200' },
      { type: 'BODY_EQUALS', target: 'items.0.quantity', value: '1' },
    ],
  },
  {
    title: 'The help page is accessible',
    description: 'Finds a field without a label, left in on purpose.',
    module: 'Support',
    type: 'ACCESSIBILITY',
    steps: [open('/help')],
    assertions: [{ type: 'ACCESSIBLE' }],
  },
];

async function main(): Promise<void> {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw new Error('Set DEMO_PASSWORD in .env');
  const session = await call<{ accessToken: string }>('POST', '/auth/login', {
    email: 'developer@demo.verityqa.test',
    password,
  });
  token = session.accessToken;

  const existing = await call<{ items: { name: string }[] }>(
    'GET',
    `/projects?status=ACTIVE&search=${encodeURIComponent(PROJECT)}`,
  );
  if (existing.items.some(({ name }) => name === PROJECT)) {
    console.log(`"${PROJECT}" already exists. Archive it to create a new one.`);
    return;
  }

  console.log('Creating the project and its connection');
  const project = await call('POST', '/projects', {
    name: PROJECT,
    description: 'A small shop that runs on this computer.',
  });
  const base = `/projects/${project.id}`;
  const connection = await call('POST', `${base}/connections`, {
    name: 'Shop',
    kind: 'BOTH',
    allowedHosts: [SHOP_HOST],
    authorizationConfirmed: true,
  });
  const environments = `${base}/connections/${connection.id}/environments`;
  const environment = await call<{ id: string; verificationToken: string }>(
    'POST',
    environments,
    { name: 'Staging', type: 'STAGING', baseUrl: `http://${SHOP_HOST}` },
  );
  const target = { connectionId: connection.id, environmentId: environment.id };
  await call('PUT', `${environments}/${environment.id}/credentials`, SHOPPER);

  console.log('Proving who owns the shop');
  await mkdir(dirname(OWNERSHIP_FILE), { recursive: true });
  await writeFile(OWNERSHIP_FILE, environment.verificationToken);
  const { problem } = await call<{ problem: string | null }>(
    'POST',
    `${environments}/${environment.id}/verification`,
  );
  if (problem) throw new Error(problem);

  console.log('Importing the API and exploring the website');
  const form = new FormData();
  form.set('connectionId', connection.id);
  form.set('file', new Blob([await readFile(COLLECTION)]), 'demo-shop.json');
  await call('POST', `${base}/api-imports`, form);
  const discovery = await call('POST', `${base}/discovery-runs`, target);
  const explored = await finish(`${base}/discovery-runs/${discovery.id}`);
  if (explored.status !== 'COMPLETED') {
    throw new Error(`Discovery: ${explored.errorSummary}`);
  }

  console.log('Writing and approving the test cases');
  const requirement = await call('POST', `${base}/requirements`, {
    description:
      'Shoppers must be able to sign in and change their cart, and the help page must work for everyone.',
    modules: ['Authentication', 'Shopping Cart', 'Support'],
    testTypes: ['FUNCTIONAL', 'NEGATIVE', 'API', 'ACCESSIBILITY'],
  });
  await call('POST', `${base}/requirements/${requirement.id}/approve`);
  for (const testCase of TEST_CASES) {
    const { id } = await call('POST', `${base}/test-cases`, {
      ...testCase,
      requirementId: requirement.id,
    });
    await call('POST', `/test-cases/${id}/approve`);
  }

  console.log('Running the tests');
  const testRun = await call('POST', `${base}/test-runs`, target);
  const tested = await finish(`/test-runs/${testRun.id}`);
  if (tested.status !== 'PARTIAL') {
    throw new Error(
      `Two of the tests should fail, but the run ended as ${tested.status}. ${tested.errorSummary ?? ''}`,
    );
  }

  console.log('Measuring the search with 5 users');
  const { items } = await call<{ items: { id: string; path: string }[] }>(
    'GET',
    `${base}/api-endpoints?search=search`,
  );
  const search = items.find(({ path }) => path === '/api/search');
  if (!search) throw new Error('The search endpoint was not imported');
  const load = await call('POST', `${base}/performance-runs`, {
    ...target,
    type: 'LOAD',
    virtualUsers: 5,
    durationSeconds: 20,
    requests: [{ endpointId: search.id, url: '/api/search?q=lamp' }],
  });
  const measured = await finish(`/performance-runs/${load.id}`);
  console.log(
    measured.status === 'PASSED'
      ? 'The demo is ready.'
      : `The demo is ready, except for the load test (${measured.status}): ${measured.errorSummary}`,
  );
  if (measured.status !== 'PASSED' && process.env.CI) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
