import type { TestResult } from '../database/entities/test-result.entity';
import { describeCheck, describeStep } from './runner/describe';

/** Describes a result for the AI model. */
export function describeResult(result: TestResult): string {
  const { snapshotJson: test, metricsJson, status, errorSummary } = result;
  const { steps = [], checks = [] } = metricsJson ?? {};
  const lines = [
    `Test: ${test.title}`,
    `Module: ${test.module}. Type: ${test.type}.`,
    test.expectedResult && `Expected: ${test.expectedResult}`,
    ...test.preconditions.map((item) => `Precondition: ${item}`),
    ...test.steps.map((step, index) => {
      const outcome = steps.at(index);
      const state = !outcome ? 'not run' : outcome.ok ? 'done' : 'PROBLEM';
      return line(`Step ${index + 1}`, describeStep(step), state, outcome);
    }),
    ...test.assertions.map((assertion, index) => {
      const outcome = checks.at(index);
      const state = !outcome ? 'not run' : outcome.ok ? 'passed' : 'FAILED';
      return line(
        `Check ${index + 1}`,
        describeCheck(assertion),
        state,
        outcome,
      );
    }),
    `Result: ${status}. ${errorSummary ?? ''}`,
  ];
  return lines.filter(Boolean).join('\n');
}

const line = (
  label: string,
  what: string,
  state: string,
  outcome?: { detail: string | null },
) =>
  `${label}: ${what}: ${state}${outcome?.detail ? `. ${outcome.detail}` : ''}`;
