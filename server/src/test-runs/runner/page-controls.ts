import type { Locator, Page } from 'playwright';
import { setTimeout as sleep } from 'node:timers/promises';
import { StepAction } from '../../database/entities/test-case.enums';
import { RUN_LIMITS } from '../run-limits';
import { TestProblem } from './test-problem';

const POLL_MS = 200;

type ControlAction =
  StepAction.CLICK | StepAction.FILL | StepAction.SELECT | StepAction.CHECK;

const DESCRIPTIONS: Record<ControlAction, string> = {
  [StepAction.CLICK]: 'button or link',
  [StepAction.FILL]: 'field',
  [StepAction.SELECT]: 'list',
  [StepAction.CHECK]: 'checkbox or option',
};

const FIELDS: Record<Exclude<ControlAction, StepAction.CLICK>, string> = {
  [StepAction.FILL]:
    'textarea, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="file"], [type="submit"], [type="button"], [type="reset"], [type="image"])',
  [StepAction.SELECT]: 'select',
  [StepAction.CHECK]:
    'input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"], [role="switch"]',
};

/** The ways to find a control by the name discovery gave it, best first. */
function candidates(
  page: Page,
  action: ControlAction,
  name: string,
): Locator[] {
  if (action === StepAction.CLICK) {
    return [
      page.getByRole('button', { name, exact: true }),
      page.getByRole('link', { name, exact: true }),
      page.getByRole('tab', { name, exact: true }),
      page.getByRole('menuitem', { name, exact: true }),
      page.getByText(name, { exact: true }),
      page.getByRole('button', { name }),
      page.getByRole('link', { name }),
    ];
  }
  const fields = page.locator(FIELDS[action]);
  const quoted = `"${name.replace(/["\\]/g, '\\$&').replace(/\s/g, ' ')}"`;
  return [
    page.getByLabel(name, { exact: true }).and(fields),
    page.getByPlaceholder(name, { exact: true }).and(fields),
    page.locator(`[name=${quoted}], [id=${quoted}]`).and(fields),
    page.getByLabel(name).and(fields),
  ];
}

/** Waits for a visible control with this name. */
export async function findControl(
  page: Page,
  action: ControlAction,
  name: string,
): Promise<{ control: Locator; matches: number }> {
  const options = candidates(page, action, name).map((locator) =>
    locator.filter({ visible: true }),
  );
  const deadline = Date.now() + RUN_LIMITS.stepTimeoutMs;
  do {
    for (const option of options) {
      const matches = await option.count().catch((error: Error) => {
        // Counting can fail while the page changes, but not once it is gone.
        if (page.isClosed()) throw error;
        return 0;
      });
      if (matches > 0) return { control: option.first(), matches };
    }
    await sleep(POLL_MS);
  } while (Date.now() < deadline);
  throw new TestProblem(
    `No visible ${DESCRIPTIONS[action]} named "${name}" was found`,
  );
}

/** Finds a choice by its text or, failing that, its value. */
export async function chooseOption(
  list: Locator,
  wanted: string,
): Promise<void> {
  const index = await list.evaluate((element, value) => {
    const options = [...(element as HTMLSelectElement).options];
    const byText = options.findIndex(({ text }) => text.trim() === value);
    return byText < 0
      ? options.findIndex((option) => option.value === value)
      : byText;
  }, wanted);
  if (index < 0) throw new TestProblem(`The list has no choice "${wanted}"`);
  await list.selectOption({ index });
}
