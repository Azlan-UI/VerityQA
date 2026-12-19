import { isObject } from '../common/evidence-cleaner';
import type { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import { HttpMethod } from '../database/entities/api-endpoint.enums';
import type { DiscoveredPage } from '../database/entities/discovered-page.entity';
import {
  ApplicationModule,
  TestType,
} from '../database/entities/requirement.enums';
import {
  AssertionType,
  StepAction,
  TestCasePriority,
} from '../database/entities/test-case.enums';
import type { DetailedEvidence } from '../evidence/evidence.service';
import type { TestCaseDraft } from '../test-cases/draft-writer';

const UNKNOWN_ID = '00000000-0000-0000-0000-000000000000';
const SIGNED_IN = 'Signed in with the test account.';

type Draft = Pick<
  TestCaseDraft,
  'title' | 'type' | 'stepsJson' | 'assertionsJson'
> &
  Partial<TestCaseDraft>;

/**
 * Basic tests made from fixed rules, for when the AI model is not available.
 * The same evidence always gives the same tests.
 */
export function buildTemplates(
  module: ApplicationModule,
  types: TestType[],
  { pages, endpoints }: DetailedEvidence,
): TestCaseDraft[] {
  const drafts: Draft[] = [
    ...pages.flatMap((page) =>
      forPage(page).map((draft) => ({ ...draft, targetPageId: page.id })),
    ),
    ...endpoints.flatMap((endpoint) =>
      forEndpoint(endpoint).map((draft) => ({
        ...draft,
        targetEndpointId: endpoint.id,
      })),
    ),
  ];
  // Two types can lead to the same test; one is enough.
  const titles = new Set<string>();
  return drafts
    .filter(({ type }) => types.includes(type))
    .filter(({ title }) => !titles.has(title) && titles.add(title))
    .map((draft) => ({
      module,
      description: null,
      priority: TestCasePriority.MEDIUM,
      preconditionsJson: [],
      inputDataJson: [],
      expectedResult: null,
      assumptionsJson: [],
      targetPageId: null,
      targetEndpointId: null,
      ...draft,
      title: draft.title.slice(0, 200),
    }));
}

function forPage({ path, title, elementsJson }: DiscoveredPage): Draft[] {
  // A protected page was never seen, so nothing is known about it.
  if (!elementsJson || /[\s\\{}]/.test(path)) return [];
  const open = { action: StepAction.OPEN, path };
  const heading = elementsJson.headings.at(0)?.text;
  const opens: Draft = {
    title: `${path} opens`,
    type: TestType.FUNCTIONAL,
    priority: TestCasePriority.HIGH,
    stepsJson: [open],
    assertionsJson: [
      heading
        ? { type: AssertionType.TEXT_VISIBLE, value: heading }
        : title
          ? { type: AssertionType.TITLE_CONTAINS, value: title }
          : { type: AssertionType.URL_CONTAINS, value: path },
    ],
    expectedResult: 'The page opens and shows its usual content.',
  };
  const drafts: Draft[] = [
    opens,
    { ...opens, type: TestType.BROWSER_UI },
    {
      title: `${path} has no accessibility problems`,
      type: TestType.ACCESSIBILITY,
      stepsJson: [open],
      assertionsJson: [{ type: AssertionType.ACCESSIBLE }],
      expectedResult: 'The automatic accessibility check finds no problems.',
    },
  ];
  const form = elementsJson.forms.find(
    ({ fields, buttons }) =>
      buttons.length > 0 && fields.some(({ required }) => required),
  );
  if (form) {
    drafts.push({
      title: `${path} refuses an empty form`,
      type: TestType.NEGATIVE,
      stepsJson: [open, { action: StepAction.CLICK, target: form.buttons[0] }],
      assertionsJson: [{ type: AssertionType.URL_CONTAINS, value: path }],
      expectedResult: 'The form is not sent and the page stays open.',
      assumptionsJson: ['The page keeps its address when the form is refused.'],
    });
  }
  return drafts;
}

function forEndpoint(endpoint: ApiEndpoint): Draft[] {
  const { method, path, authType, parametersJson } = endpoint;
  const address = path.replace(/\{[^{}]*\}/g, UNKNOWN_ID);
  if (/[\s\\{}]/.test(address)) return [];
  const name = `${method} ${path}`;
  const hasId = address !== path;
  const isGet = method === HttpMethod.GET;
  const isDelete = method === HttpMethod.DELETE;
  const needsQuery = parametersJson.some(
    (item) => item.in === 'query' && item.required,
  );
  const request = {
    action: StepAction.REQUEST,
    method,
    path: address,
    ...(isGet || isDelete ? {} : { body: '{}' }),
  };
  const refused = [{ type: AssertionType.STATUS_IS, value: '4xx' }];
  const preconditionsJson = authType ? [SIGNED_IN] : [];
  const drafts: Draft[] = [];

  if (isGet && !hasId && !needsQuery) {
    const success = endpoint.responseExamplesJson
      .map(({ status }) => status)
      .find((status) => /^2\d\d$/.test(status));
    const answers: Draft = {
      title: `${name} answers`,
      type: TestType.FUNCTIONAL,
      priority: TestCasePriority.HIGH,
      preconditionsJson,
      stepsJson: [request],
      assertionsJson: [
        { type: AssertionType.STATUS_IS, value: success ?? '2xx' },
      ],
      expectedResult: 'The request succeeds.',
      assumptionsJson: success ? [] : ['No success status is documented.'],
    };
    drafts.push(answers, { ...answers, type: TestType.API });
  }
  if (isGet && hasId && !needsQuery) {
    drafts.push({
      title: `${name} reports an unknown ID`,
      type: TestType.EDGE_CASE,
      preconditionsJson,
      stepsJson: [request],
      assertionsJson: refused,
      expectedResult: 'The request reports that nothing was found.',
    });
  }
  // If the check fails, a DELETE without an ID could remove real data.
  if (authType && (!isDelete || hasId)) {
    drafts.push({
      title: `${name} refuses a request without a sign-in`,
      type: TestType.NEGATIVE,
      priority: TestCasePriority.HIGH,
      preconditionsJson: ['Not signed in.'],
      stepsJson: [request],
      assertionsJson: refused,
      expectedResult: 'The request is refused.',
    });
  }
  if (request.body && hasRequiredField(endpoint)) {
    drafts.push({
      title: `${name} refuses an empty body`,
      type: TestType.NEGATIVE,
      preconditionsJson,
      stepsJson: [request],
      assertionsJson: refused,
      expectedResult: 'The request is refused and nothing is changed.',
    });
  }
  return drafts;
}

function hasRequiredField({ requestSchemaJson }: ApiEndpoint): boolean {
  const schema = requestSchemaJson?.schema;
  return (
    isObject(schema) &&
    Array.isArray(schema.required) &&
    schema.required.length > 0
  );
}
