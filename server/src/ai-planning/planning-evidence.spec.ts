import { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import { HttpMethod } from '../database/entities/api-endpoint.enums';
import { DiscoveredPage } from '../database/entities/discovered-page.entity';
import {
  ApplicationModule,
  TestType,
} from '../database/entities/requirement.enums';
import { TEST_CASE_TYPES } from '../test-cases/plan-rules';
import { checkDraft } from './draft-checks';
import { redactText } from '../common/redact-text';
import { buildBundle } from './evidence-bundle';
import { PLANNING_LIMITS } from './planning-limits';
import { buildSchema, isPlannable } from './planning-prompt';
import { buildTemplates } from './templates';

const page = (overrides: Partial<DiscoveredPage> = {}) =>
  Object.assign(new DiscoveredPage(), {
    id: 'page-1',
    path: '/login',
    title: 'Sign in',
    pageType: 'login',
    elementsJson: {
      headings: [{ level: 1, text: 'Welcome back' }],
      links: [],
      buttons: [],
      forms: [
        {
          name: null,
          method: 'POST',
          action: '/login',
          fields: [
            { label: 'Email', name: 'email', type: 'email', required: true },
          ],
          buttons: ['Log in'],
        },
      ],
      fields: [],
      landmarks: [],
    },
    ...overrides,
  });

const endpoint = (overrides: Partial<ApiEndpoint> = {}) =>
  Object.assign(new ApiEndpoint(), {
    id: 'endpoint-1',
    method: HttpMethod.POST,
    path: '/api/users/{id}',
    summary: null,
    authType: null,
    parametersJson: [],
    requestSchemaJson: null,
    responseExamplesJson: [],
    ...overrides,
  });

describe('redactText', () => {
  it.each([
    ['Use password: hunter2 here', 'hunter2'],
    ['the password is "open sesame"', 'sesame'],
    ['api key=abc123', 'abc123'],
    ['Authorization: Bearer abcdef123456', 'abcdef123456'],
    ['Sign in as jane.doe@example.com', 'jane.doe'],
    ['id a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6a7b8', 'a1b2c3d4'],
  ])('hides the secret in %j', (text, secret) => {
    expect(redactText(text)).not.toContain(secret);
  });

  it('keeps ordinary sentences', () => {
    const text = 'Check that the password is required and the token expires.';
    expect(redactText(text)).toBe(text);
  });
});

describe('buildBundle', () => {
  it('describes names and types, but never example values', () => {
    const { text } = buildBundle({
      pages: [page()],
      endpoints: [
        endpoint({
          requestSchemaJson: {
            example: { nickname: 'Jane Doe', tags: ['vip'] },
          } as unknown as ApiEndpoint['requestSchemaJson'],
        }),
      ],
    });
    expect(text).toContain('P1: page /login titled "Sign in"');
    expect(text).toContain('"Email" (email, required)');
    expect(text).toContain('nickname: string, tags: array of string');
    expect(text).not.toContain('Jane Doe');
    expect(text).not.toContain('vip');
  });

  it('leaves out whole items that do not fit', () => {
    const pages = Array.from({ length: 200 }, (_, i) =>
      page({ id: `page-${i}`, path: `/login/${i}` }),
    );
    const bundle = buildBundle({ pages, endpoints: [endpoint()] });
    expect(bundle.text.length).toBeLessThan(
      PLANNING_LIMITS.maxEvidenceChars + 200,
    );
    expect(bundle.pages.size).toBeLessThan(200);
    expect(bundle.endpoints.size).toBe(1);
  });
});

describe('buildSchema', () => {
  const schemaFor = (
    types: TestType[],
    pages: DiscoveredPage[],
    endpoints: ApiEndpoint[],
  ) =>
    JSON.stringify(
      buildSchema({
        types,
        bundle: buildBundle({ pages, endpoints }),
        description: '',
        module: ApplicationModule.AUTHENTICATION,
        existing: [],
        count: 2,
      }),
    );

  it('offers only actions and names that the page has', () => {
    const schema = schemaFor([TestType.FUNCTIONAL], [page()], []);
    expect(schema).toContain('"enum":["Log in"]');
    expect(schema).toContain('"enum":["Email"]');
    expect(schema).toContain('"enum":["/login"]');
    for (const missing of ['SELECT', 'CHECK', 'REQUEST', 'ACCESSIBLE']) {
      expect(schema).not.toContain(`"${missing}"`);
    }
  });

  it('offers response checks only when the response is described', () => {
    const describe = (schema?: object) =>
      schemaFor(
        [TestType.API],
        [],
        [endpoint({ responseExamplesJson: [{ status: '200', schema }] })],
      );
    expect(describe()).not.toContain('BODY_HAS');
    expect(
      describe({ type: 'object', properties: { id: { type: 'integer' } } }),
    ).toContain('BODY_HAS');
  });

  it('knows when the evidence does not fit the test types', () => {
    const bundle = buildBundle({ pages: [page()], endpoints: [] });
    expect(isPlannable({ types: [TestType.API], bundle })).toBe(false);
    expect(isPlannable({ types: [TestType.ACCESSIBILITY], bundle })).toBe(true);
  });
});

describe('checkDraft', () => {
  const pages = [page()];
  const endpoints = [endpoint()];
  const context = {
    module: ApplicationModule.AUTHENTICATION,
    types: [TestType.FUNCTIONAL],
    bundle: buildBundle({ pages, endpoints }),
    inventory: { pages, endpoints } as never,
  };
  const good = {
    evidence: 'P1',
    title: 'Signs in',
    type: 'FUNCTIONAL',
    priority: 'HIGH',
    description: '',
    preconditions: [],
    steps: [
      { action: 'OPEN', path: '/login' },
      { action: 'CLICK', target: 'Log in' },
    ],
    assertions: [{ type: 'TEXT_VISIBLE', value: 'Welcome back' }],
    expectedResult: 'It works',
    assumptions: [],
  };
  const check = (changes: object) =>
    checkDraft({ ...good, ...changes }, context);

  it('accepts a test built from the evidence', () => {
    expect(check({})).toMatchObject({
      draft: { targetPageId: 'page-1', assumptionsJson: [] },
    });
  });

  it('keeps one status and notes undocumented ones', () => {
    const result = checkDraft(
      {
        ...good,
        evidence: 'E1',
        steps: [
          {
            action: 'REQUEST',
            method: 'POST',
            path: '/api/users/1',
            body: '{}',
          },
        ],
        assertions: [
          { type: 'STATUS_IS', value: '400' },
          { type: 'STATUS_IS', value: '404' },
        ],
      },
      context,
    );
    expect(result).toMatchObject({
      draft: {
        assertionsJson: [{ type: 'STATUS_IS', value: '400' }],
        assumptionsJson: ['Status 400 is not documented for this module.'],
      },
    });
  });

  it('notes what discovery did not see', () => {
    const result = check({
      steps: [
        { action: 'OPEN', path: '/login' },
        { action: 'CLICK', target: 'Forgot it' },
      ],
    });
    expect(JSON.stringify(result)).toContain('a control named \\"Forgot it\\"');
  });

  it.each([
    [{ evidence: 'P9' }, 'evidence that does not exist'],
    [{ type: 'API' }, 'not asked for'],
    [{ type: 'LOAD' }, 'Not valid'],
    [{ steps: [{ action: 'OPEN', path: '/admin' }] }, 'not discovered'],
    [{ steps: [{ action: 'OPEN', path: '//evil.test/' }] }, 'single /'],
    [{ steps: [{ action: 'RUN', target: 'rm -rf' }] }, 'Not valid'],
    [{ steps: [] }, 'at least one step'],
    [{ assertions: [] }, 'at least one check'],
    [
      {
        steps: [{ action: 'REQUEST', method: 'DELETE', path: '/api/users/1' }],
        assertions: [{ type: 'STATUS_IS', value: '200' }],
      },
      'not discovered',
    ],
  ])('refuses %j', (changes, reason) => {
    const result = check(changes);
    expect('refused' in result && result.refused.reason).toContain(reason);
  });

  it.each([null, 'text', [], 7])('survives %j', (input) => {
    expect(checkDraft(input, context)).toHaveProperty('refused');
  });
});

describe('buildTemplates', () => {
  const build = (pages: DiscoveredPage[], endpoints: ApiEndpoint[]) =>
    buildTemplates(ApplicationModule.AUTHENTICATION, [...TEST_CASE_TYPES], {
      pages,
      endpoints,
    }).map(({ title }) => title);

  it('makes basic tests for a page with a form', () => {
    expect(build([page()], [])).toEqual([
      '/login opens',
      '/login has no accessibility problems',
      '/login refuses an empty form',
    ]);
  });

  it('makes nothing up about a page it never saw', () => {
    expect(build([page({ elementsJson: null })], [])).toEqual([]);
  });

  it('never sends a DELETE that could remove real data', () => {
    const remove = { method: HttpMethod.DELETE, authType: 'bearer' };
    expect(build([], [endpoint({ ...remove, path: '/api/users' })])).toEqual(
      [],
    );
    expect(build([], [endpoint(remove)])).toEqual([
      'DELETE /api/users/{id} refuses a request without a sign-in',
    ]);
  });
});
