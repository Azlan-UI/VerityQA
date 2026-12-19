import type { TestCredentials } from '../../connections/credentials-cipher';
import type {
  TestAssertion,
  TestInput,
  TestStep,
} from '../../database/entities/test-case.entity';
import { SAFE_PATH } from '../../test-cases/plan-rules';
import { TestProblem } from './test-problem';

const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g;
const ACCOUNT = /\{\{\s*account\./;

export const usesAccount = (item: TestStep | TestAssertion) =>
  ACCOUNT.test(JSON.stringify(item));

/** Puts the test's values and the test account into steps and checks. */
export class TestInputs {
  private readonly values: Map<string, string>;

  constructor(inputs: TestInput[], account: TestCredentials | null) {
    this.values = new Map(inputs.map(({ name, value }) => [name, value]));
    if (account) {
      this.values.set('account.username', account.username);
      this.values.set('account.password', account.password);
    }
  }

  step(step: TestStep): TestStep {
    const filled: TestStep = { ...step };
    if (step.target) filled.target = this.fill(step.target);
    if (step.value) filled.value = this.fill(step.value);
    if (step.path) {
      filled.path = this.fill(step.path, encodeURIComponent);
      // Values may only fill in the path, never change where it leads.
      if (!SAFE_PATH.test(filled.path)) {
        throw new TestProblem('An input value makes the path invalid');
      }
    }
    if (step.body) {
      filled.body = this.fill(step.body, (value) =>
        JSON.stringify(value).slice(1, -1),
      );
      try {
        JSON.parse(filled.body);
      } catch {
        throw new TestProblem('An input value makes the body invalid JSON');
      }
    }
    return filled;
  }

  assertion(assertion: TestAssertion): TestAssertion {
    const { target, value } = assertion;
    return {
      ...assertion,
      ...(target && { target: this.fill(target) }),
      ...(value && { value: this.fill(value) }),
    };
  }

  private fill(text: string, encode = (value: string) => value): string {
    return text.replace(PLACEHOLDER, (_match, name: string) => {
      const value = this.values.get(name);
      if (value === undefined) {
        throw new TestProblem(
          name.startsWith('account.')
            ? 'This environment has no test account. Add one to the connection.'
            : `The input value "${name}" is missing`,
        );
      }
      return encode(value);
    });
  }
}
