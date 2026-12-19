import { EntityManager, Not } from 'typeorm';
import { TestCase } from '../database/entities/test-case.entity';
import { TestCaseStatus } from '../database/entities/test-case.enums';

/** A generated test case, before it belongs to a project. */
export type TestCaseDraft = Pick<
  TestCase,
  | 'module'
  | 'title'
  | 'description'
  | 'type'
  | 'priority'
  | 'preconditionsJson'
  | 'inputDataJson'
  | 'stepsJson'
  | 'assertionsJson'
  | 'expectedResult'
  | 'assumptionsJson'
  | 'targetPageId'
  | 'targetEndpointId'
>;

type Origin = Pick<
  TestCase,
  'projectId' | 'requirementId' | 'generatedBy' | 'createdById'
> & { planningRunId?: string };

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const titleKey = (item: Pick<TestCase, 'module' | 'title'>) =>
  `${item.module}|${plain(item.title)}`;
const planKey = (item: Pick<TestCase, 'stepsJson' | 'assertionsJson'>) =>
  [
    ...item.stepsJson.map((step) =>
      [
        step.action,
        step.method,
        step.path,
        step.target,
        step.value,
        step.body,
      ].join('|'),
    ),
    ...item.assertionsJson.map((check) =>
      [check.type, check.target, check.value].join('|'),
    ),
  ].join('\n');

/**
 * Stores drafts, leaving out those that repeat a test the project has. A
 * rejected test counts too, so it is not suggested again.
 */
export async function saveDrafts(
  manager: EntityManager,
  origin: Origin,
  drafts: TestCaseDraft[],
): Promise<{ saved: TestCase[]; duplicates: TestCaseDraft[] }> {
  const existing = await manager.find(TestCase, {
    select: {
      id: true,
      module: true,
      title: true,
      stepsJson: true,
      assertionsJson: true,
    },
    where: {
      projectId: origin.projectId,
      status: Not(TestCaseStatus.ARCHIVED),
    },
  });
  const titles = new Set(existing.map(titleKey));
  const plans = new Set(existing.map(planKey));
  const fresh: TestCaseDraft[] = [];
  const duplicates: TestCaseDraft[] = [];
  for (const draft of drafts) {
    if (titles.has(titleKey(draft)) || plans.has(planKey(draft))) {
      duplicates.push(draft);
      continue;
    }
    titles.add(titleKey(draft));
    plans.add(planKey(draft));
    fresh.push(draft);
  }
  const saved = await manager.save(
    fresh.map((draft) => manager.create(TestCase, { ...draft, ...origin })),
  );
  return { saved, duplicates };
}
