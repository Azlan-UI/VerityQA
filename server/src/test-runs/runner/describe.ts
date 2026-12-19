import type {
  TestAssertion,
  TestStep,
} from '../../database/entities/test-case.entity';
import { StepAction } from '../../database/entities/test-case.enums';

/** Pass the original step, so that {{account.password}} stays a placeholder. */
export function describeStep(step: TestStep): string {
  const { action, target, value, method, path } = step;
  switch (action) {
    case StepAction.OPEN:
      return `Open ${path}`;
    case StepAction.REQUEST:
      return `${method} ${path}`;
    case StepAction.FILL:
      return `Fill "${target}" with "${value}"`;
    case StepAction.SELECT:
      return `Select "${value}" in "${target}"`;
    case StepAction.CLICK:
      return `Click "${target}"`;
    case StepAction.CHECK:
      return `Tick "${target}"`;
  }
}

export function describeCheck({ type, target, value }: TestAssertion): string {
  const name = type.toLowerCase().replaceAll('_', ' ');
  return [
    name.charAt(0).toUpperCase() + name.slice(1),
    target && `"${target}"`,
    value && `"${value}"`,
  ]
    .filter(Boolean)
    .join(' ');
}
