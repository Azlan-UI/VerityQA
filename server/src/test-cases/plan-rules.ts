import { TestType } from '../database/entities/requirement.enums';
import type {
  TestAssertion,
  TestInput,
  TestStep,
} from '../database/entities/test-case.entity';
import {
  AssertionType,
  StepAction,
} from '../database/entities/test-case.enums';

/** Performance tests are set up as runs of their own, not as test cases. */
export const TEST_CASE_TYPES = [
  TestType.FUNCTIONAL,
  TestType.API,
  TestType.NEGATIVE,
  TestType.EDGE_CASE,
  TestType.INTEGRATION,
  TestType.REGRESSION,
  TestType.BROWSER_UI,
  TestType.ACCESSIBILITY,
] as const;

/** Filled in from the environment's stored test account when a test runs. */
export const ACCOUNT_INPUTS = ['account.username', 'account.password'];

/** A path on the tested site itself, never another host. */
export const SAFE_PATH = /^\/(?![/\\])[^\s\\]*$/;

type StepField = 'target' | 'value' | 'method' | 'path' | 'body';

const STEP_FIELDS: Record<
  StepAction,
  { required: StepField[]; optional?: StepField[] }
> = {
  [StepAction.OPEN]: { required: ['path'] },
  [StepAction.CLICK]: { required: ['target'] },
  [StepAction.FILL]: { required: ['target', 'value'] },
  [StepAction.SELECT]: { required: ['target', 'value'] },
  [StepAction.CHECK]: { required: ['target'] },
  [StepAction.REQUEST]: { required: ['method', 'path'], optional: ['body'] },
};

const ASSERTION_FIELDS: Record<
  AssertionType,
  { api: boolean; required: ('target' | 'value')[]; value?: RegExp }
> = {
  [AssertionType.URL_CONTAINS]: { api: false, required: ['value'] },
  [AssertionType.TITLE_CONTAINS]: { api: false, required: ['value'] },
  [AssertionType.TEXT_VISIBLE]: { api: false, required: ['value'] },
  [AssertionType.TEXT_NOT_VISIBLE]: { api: false, required: ['value'] },
  [AssertionType.ACCESSIBLE]: { api: false, required: [] },
  [AssertionType.STATUS_IS]: {
    api: true,
    required: ['value'],
    value: /^[1-5](\d\d|xx)$/,
  },
  [AssertionType.BODY_HAS]: { api: true, required: ['target'] },
  [AssertionType.BODY_EQUALS]: { api: true, required: ['target', 'value'] },
  [AssertionType.RESPONDS_WITHIN_MS]: {
    api: true,
    required: ['value'],
    value: /^[1-9]\d{0,4}$/,
  },
};

export interface TestPlan {
  inputData: TestInput[];
  steps: TestStep[];
  assertions: TestAssertion[];
}

const isApi = ({ action }: TestStep) => action === StepAction.REQUEST;

/** Keeps only the fields that the action or assertion uses. */
export function tidyPlan({ inputData, steps, assertions }: TestPlan): TestPlan {
  const pick = <T extends object>(item: T, keys: string[]): T =>
    Object.fromEntries(
      Object.entries(item).filter(
        ([key, value]) =>
          keys.includes(key) && value !== undefined && value !== null,
      ),
    ) as T;
  return {
    inputData: inputData.map(({ name, value }) => ({ name, value })),
    steps: steps.map((step) => {
      const { required, optional = [] } = STEP_FIELDS[step.action];
      return pick(step, ['action', ...required, ...optional]);
    }),
    assertions: assertions.map((assertion) =>
      pick(assertion, ['type', ...ASSERTION_FIELDS[assertion.type].required]),
    ),
  };
}

/**
 * Why a runner could not carry out this plan. The same rules apply to people,
 * templates and the AI model. An empty plan is a valid unfinished draft.
 */
export function findPlanProblems(plan: TestPlan): string[] {
  const { inputData, steps, assertions } = plan;
  const problems: string[] = [];

  const names = inputData.map(({ name }) => name);
  if (new Set(names).size !== names.length) {
    problems.push('Two input values have the same name');
  }

  steps.forEach((step, index) => {
    const label = `Step ${index + 1}`;
    for (const field of STEP_FIELDS[step.action].required) {
      // Filling a field with nothing is a useful test.
      const empty = field === 'value' && step.action === StepAction.FILL;
      if (step[field] === undefined || (!empty && !step[field])) {
        problems.push(`${label} needs a ${field}`);
      }
    }
    const path = step.path?.replace(/\{\{[^{}]*\}\}/g, 'x');
    if (path && !SAFE_PATH.test(path)) {
      problems.push(`${label}: the path must begin with a single /`);
    } else if (path && /[{}]/.test(path)) {
      problems.push(`${label}: replace the {…} in the path with a value`);
    }
    // An input value may stand for a number, so it need not be quoted.
    if (step.body && !isJson(step.body.replace(/\{\{[^{}]*\}\}/g, '0'))) {
      problems.push(`${label}: the body is not valid JSON`);
    }
  });

  if (steps.some(isApi) && !steps.every(isApi)) {
    problems.push('A test uses either browser steps or API requests, not both');
  } else if (steps.length > 0) {
    const api = isApi(steps[0]);
    if (!api && steps[0].action !== StepAction.OPEN) {
      problems.push('The first step must open a page');
    }
    if (assertions.some(({ type }) => ASSERTION_FIELDS[type].api !== api)) {
      problems.push(
        api
          ? 'API requests can only be checked by status, body or response time'
          : 'Browser steps can only be checked by address, title, text or accessibility',
      );
    }
  }

  assertions.forEach((assertion, index) => {
    const label = `Check ${index + 1}`;
    const { required, value } = ASSERTION_FIELDS[assertion.type];
    for (const field of required) {
      if (!assertion[field]) problems.push(`${label} needs a ${field}`);
    }
    if (value && assertion.value && !value.test(assertion.value)) {
      problems.push(`${label}: "${assertion.value}" is not a valid value`);
    }
  });

  const statuses = assertions.filter(
    ({ type }) => type === AssertionType.STATUS_IS,
  );
  if (statuses.length > 1) {
    problems.push('Check one status only; a group such as 4xx covers several');
  }

  const known = new Set([...names, ...ACCOUNT_INPUTS]);
  const used = JSON.stringify({ steps, assertions }).matchAll(
    /\{\{\s*([^{}]*?)\s*\}\}/g,
  );
  for (const name of new Set([...used].map(([, name]) => name))) {
    if (!known.has(name)) problems.push(`{{${name}}} has no input value`);
  }
  return problems;
}

/** What an otherwise valid plan still lacks before it can be approved. */
export function findMissingParts({ steps, assertions }: TestPlan): string[] {
  return [
    ...(steps.length === 0 ? ['Add at least one step'] : []),
    ...(assertions.length === 0 ? ['Add at least one check'] : []),
  ];
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}
