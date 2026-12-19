import axe from 'axe-core';
import type { Page } from 'playwright';
import type { CheckOutcome } from '../../database/entities/test-result.entity';

interface Violation {
  id: string;
  impact: string;
  help: string;
  places: number;
}

/** WCAG 2.0 to 2.2, levels A and AA. */
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const MAX_SHOWN = 8;

/** Automatic checks find only some of all accessibility problems. */
export async function checkAccessibility(page: Page): Promise<CheckOutcome> {
  await page.evaluate(axe.source);
  const violations = await page.evaluate(
    async (rules): Promise<Violation[]> => {
      const { axe: checker } = window as unknown as { axe: typeof axe };
      const result = await checker.run(document, {
        runOnly: { type: 'tag', values: rules },
        resultTypes: ['violations'],
      });
      return result.violations.map(({ id, impact, help, nodes }) => ({
        id,
        impact: impact ?? 'unknown',
        help,
        places: nodes.length,
      }));
    },
    RULES,
  );
  if (violations.length === 0) return { ok: true, detail: null };

  const shown = violations.slice(0, MAX_SHOWN).map(({ id, ...item }) => {
    const places = `${item.places} ${item.places === 1 ? 'place' : 'places'}`;
    return `${item.help} (${id}, ${item.impact}, ${places})`;
  });
  const more = violations.length - shown.length;
  if (more > 0) shown.push(`${more} more`);
  return { ok: false, detail: shown.join('; ') };
}
