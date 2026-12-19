import { HttpMethod } from '../database/entities/api-endpoint.enums';
import type {
  LoadStats,
  PerformanceConfig,
  PerformanceResults,
} from '../database/entities/performance-run.entity';
import { PerformanceType } from '../database/entities/performance-run.enums';
import {
  ApplicationModule,
  TestType,
} from '../database/entities/requirement.enums';
import {
  StepAction,
  TestCasePriority,
} from '../database/entities/test-case.enums';
import type { TestSnapshot } from '../database/entities/test-result.entity';
import { TestResultStatus } from '../database/entities/test-run.enums';
import { compareEndpoints, compareTests, hadSameLoad } from './compare-runs';
import { toCsv } from './csv';
import {
  countByModule,
  countTests,
  describeEndpoints,
} from './summarize-tests';

const { PASSED, FAILED, BLOCKED, INCONCLUSIVE, SKIPPED } = TestResultStatus;
const [MODULE_A, MODULE_B] = Object.values(ApplicationModule);

describe('toCsv', () => {
  const body = (value: string | number | null) =>
    toCsv(['x'], [[value]])
      .split('\r\n')
      .slice(1)
      .join('\r\n');

  it('quotes separators, quotes and line breaks', () => {
    expect(toCsv(['a', 'b'], [['1,2', 'say "hi"\nnow']])).toBe(
      '\uFEFFa,b\r\n"1,2","say ""hi""\nnow"\r\n',
    );
  });

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1+1', ' =1+1'])(
    'keeps %j from running as a formula',
    (text) => {
      expect(body(text)).toBe(`'${text}\r\n`);
    },
  );

  it('leaves numbers and empty cells alone', () => {
    expect(body(-5)).toBe('-5\r\n');
    expect(body(null)).toBe('\r\n');
  });
});

describe('counting tests', () => {
  const tests = [
    { status: PASSED, module: MODULE_A },
    { status: FAILED, module: MODULE_A },
    { status: BLOCKED, module: MODULE_B },
    { status: INCONCLUSIVE, module: MODULE_B },
    { status: null, module: MODULE_B },
  ] as Parameters<typeof countByModule>[0];

  it('puts every approved test in exactly one group', () => {
    const { approved, ...groups } = countTests(tests);
    expect(approved).toBe(5);
    expect(Object.values(groups).reduce((sum, n) => sum + n)).toBe(5);
    expect(countTests([])).toMatchObject({ approved: 0, passed: 0, notRun: 0 });
  });

  it('counts each module on its own', () => {
    expect(countByModule(tests)).toMatchObject([
      { module: MODULE_A, approved: 2, passed: 1, failed: 1, notRun: 0 },
      { module: MODULE_B, approved: 3, blocked: 1, inconclusive: 1, notRun: 1 },
    ]);
  });
});

const measured = (
  path: string,
  p95Ms: number,
  passed = true,
): PerformanceResults['endpoints'][number] => {
  const stats = { p95Ms, errorPercent: 0 } as LoadStats;
  return {
    ...stats,
    method: HttpMethod.GET,
    path,
    steps: [{ ...stats, passed }],
  };
};
const resultsWith = (...endpoints: PerformanceResults['endpoints']) =>
  ({ endpoints }) as PerformanceResults;

describe('describeEndpoints', () => {
  const endpoints = [
    { method: HttpMethod.GET, path: '/items/{id}' },
    { method: HttpMethod.POST, path: '/login' },
    { method: HttpMethod.GET, path: '/never-tested' },
  ];
  const request = (method: HttpMethod, path: string) => ({
    action: StepAction.REQUEST,
    method,
    path,
  });
  const test = {
    status: PASSED,
    steps: [
      request(HttpMethod.POST, '/login'),
      request(HttpMethod.GET, '/items/7?full=1'),
    ],
    endpointMethod: null,
    endpointPath: null,
  } as Parameters<typeof describeEndpoints>[1][number];

  it('counts a test for the endpoint of its last request only', () => {
    const failed = { ...test, status: FAILED } as typeof test;
    expect(describeEndpoints(endpoints, [test, failed], [])).toEqual([
      {
        method: 'GET',
        path: '/items/{id}',
        passed: 1,
        failed: 1,
        unclear: 0,
        performance: null,
      },
    ]);
  });

  it('ignores tests without a result and browser tests', () => {
    const open = { action: StepAction.OPEN, path: '/items/7' };
    expect(
      describeEndpoints(
        endpoints,
        [
          { ...test, status: null },
          { ...test, steps: [open] },
        ],
        [],
      ),
    ).toEqual([]);
  });

  it('uses the newest measurement', () => {
    const createdAt = new Date();
    const [health] = describeEndpoints(
      endpoints,
      [],
      [
        {
          id: 'new',
          createdAt,
          resultsJson: resultsWith(measured('/items/{id}', 900, false)),
        },
        {
          id: 'old',
          createdAt,
          resultsJson: resultsWith(measured('/items/{id}', 100)),
        },
      ],
    );
    expect(health.performance).toMatchObject({
      runId: 'new',
      p95Ms: 900,
      passed: false,
    });
  });
});

describe('compareTests', () => {
  const result = (
    testCaseId: string | null,
    status: TestResultStatus,
    title = `Test ${testCaseId}`,
    value = 'x',
  ) => ({
    testCaseId,
    status,
    durationMs: 10,
    snapshotJson: {
      title,
      module: MODULE_A,
      type: TestType.FUNCTIONAL,
      priority: TestCasePriority.HIGH,
      steps: [{ action: StepAction.OPEN, path: `/${value}` }],
      assertions: [],
    } as unknown as TestSnapshot,
  });

  it('names what changed, the most important first', () => {
    const compared = compareTests(
      [
        result('same', FAILED),
        result('gone', PASSED),
        result('unclear', PASSED),
        result('fixed', FAILED),
        result('broken', PASSED),
      ],
      [
        result('same', FAILED),
        result('new', PASSED),
        result('unclear', SKIPPED),
        result('fixed', PASSED),
        result('broken', FAILED),
      ],
    );
    expect(compared.map(({ title, change }) => [title, change])).toEqual([
      ['Test broken', 'BROKEN'],
      ['Test fixed', 'FIXED'],
      ['Test unclear', 'UNCLEAR'],
      ['Test new', 'ADDED'],
      ['Test gone', 'REMOVED'],
      ['Test same', 'SAME'],
    ]);
  });

  it('says when the test itself was edited', () => {
    const [{ edited, change }] = compareTests(
      [result('a', FAILED)],
      [result('a', PASSED, 'New title', 'other')],
    );
    expect({ edited, change }).toEqual({ edited: true, change: 'FIXED' });
  });

  it('finds a deleted test case by its title', () => {
    expect(
      compareTests([result(null, PASSED, 'A')], [result(null, PASSED, 'A')]),
    ).toMatchObject([{ change: 'SAME', edited: false }]);
  });
});

describe('comparing performance runs', () => {
  const load = (virtualUsers: number, resultsJson: PerformanceResults) => ({
    type: PerformanceType.LOAD,
    configJson: {
      virtualUsers,
      requests: [{ method: HttpMethod.GET, url: '/a', body: null }],
    } as unknown as PerformanceConfig,
    resultsJson,
  });

  it('matches endpoints and keeps those of only one run', () => {
    const from = load(5, resultsWith(measured('/a', 100), measured('/b', 5)));
    const to = load(5, resultsWith(measured('/a', 300), measured('/c', 7)));
    expect(compareEndpoints(from, to)).toEqual([
      {
        method: 'GET',
        path: '/a',
        from: { p95Ms: 100, errorPercent: 0 },
        to: { p95Ms: 300, errorPercent: 0 },
      },
      {
        method: 'GET',
        path: '/c',
        from: null,
        to: { p95Ms: 7, errorPercent: 0 },
      },
      {
        method: 'GET',
        path: '/b',
        from: { p95Ms: 5, errorPercent: 0 },
        to: null,
      },
    ]);
    expect(hadSameLoad(from, to)).toBe(true);
    expect(hadSameLoad(from, load(6, resultsWith()))).toBe(false);
  });
});
