import { HttpMethod } from '../database/entities/api-endpoint.enums';
import type { TestStep } from '../database/entities/test-case.entity';
import {
  AssertionType,
  StepAction,
} from '../database/entities/test-case.enums';
import { findPlanProblems, type TestPlan, tidyPlan } from './plan-rules';

const open: TestStep = { action: StepAction.OPEN, path: '/login' };
const request: TestStep = {
  action: StepAction.REQUEST,
  method: HttpMethod.POST,
  path: '/api/items',
};
const problems = (plan: Partial<TestPlan>) =>
  findPlanProblems({ inputData: [], steps: [], assertions: [], ...plan }).join(
    '; ',
  );

describe('findPlanProblems', () => {
  it('accepts an unfinished draft and a complete test', () => {
    expect(problems({})).toBe('');
    expect(
      problems({
        inputData: [{ name: 'term', value: 'shoes' }],
        steps: [
          open,
          { action: StepAction.FILL, target: 'Name', value: '{{term}}' },
          {
            action: StepAction.FILL,
            target: 'Password',
            value: '{{account.password}}',
          },
          { action: StepAction.FILL, target: 'Note', value: '' },
        ],
        assertions: [{ type: AssertionType.ACCESSIBLE }],
      }),
    ).toBe('');
  });

  it('accepts an input value used as a number in a body', () => {
    expect(
      problems({
        inputData: [{ name: 'id', value: '7' }],
        steps: [{ ...request, body: '{"id":{{id}},"tag":"{{id}}"}' }],
      }),
    ).toBe('');
  });

  it.each<[string, Partial<TestPlan>]>([
    ['needs a path', { steps: [{ action: StepAction.OPEN }] }],
    ['single /', { steps: [{ ...open, path: 'https://evil.test' }] }],
    ['single /', { steps: [{ ...open, path: '//evil.test' }] }],
    ['single /', { steps: [{ ...open, path: '/\\evil.test' }] }],
    ['replace the {…}', { steps: [{ ...request, path: '/api/items/{id}' }] }],
    ['not valid JSON', { steps: [{ ...request, body: '{oops' }] }],
    ['not both', { steps: [open, request] }],
    [
      'must open a page',
      { steps: [{ action: StepAction.CLICK, target: 'Go' }] },
    ],
    [
      'only be checked by status',
      {
        steps: [request],
        assertions: [{ type: AssertionType.TEXT_VISIBLE, value: 'Hi' }],
      },
    ],
    [
      'not a valid value',
      {
        steps: [request],
        assertions: [{ type: AssertionType.STATUS_IS, value: '2000' }],
      },
    ],
    [
      'one status only',
      {
        steps: [request],
        assertions: [
          { type: AssertionType.STATUS_IS, value: '400' },
          { type: AssertionType.STATUS_IS, value: '404' },
        ],
      },
    ],
    ['{{who}} has no input value', { steps: [{ ...open, path: '/{{who}}' }] }],
    [
      'same name',
      {
        inputData: [
          { name: 'a', value: '1' },
          { name: 'a', value: '2' },
        ],
      },
    ],
  ])('reports "%s"', (expected, plan) => {
    expect(problems(plan)).toContain(expected);
  });
});

it('tidyPlan drops fields that the action does not use', () => {
  const { steps } = tidyPlan({
    inputData: [],
    steps: [{ ...open, target: 'ignored', body: '{}' }],
    assertions: [],
  });
  expect(steps).toEqual([open]);
});
