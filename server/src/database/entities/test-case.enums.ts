export enum TestCaseStatus {
  DRAFT = 'DRAFT',
  /** The only status that can be executed. */
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  ARCHIVED = 'ARCHIVED',
}

export enum TestCasePriority {
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}

/** Who wrote the first version. Editing a test case does not change it. */
export enum TestCaseAuthor {
  AI = 'AI',
  TEMPLATE = 'TEMPLATE',
  DEVELOPER = 'DEVELOPER',
}

export enum PlanningRunStatus {
  QUEUED = 'QUEUED',
  RUNNING = 'RUNNING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

/** Everything a test may do. Nothing outside these lists is ever executed. */
export enum StepAction {
  OPEN = 'OPEN',
  CLICK = 'CLICK',
  FILL = 'FILL',
  SELECT = 'SELECT',
  CHECK = 'CHECK',
  REQUEST = 'REQUEST',
}

export enum AssertionType {
  URL_CONTAINS = 'URL_CONTAINS',
  TITLE_CONTAINS = 'TITLE_CONTAINS',
  TEXT_VISIBLE = 'TEXT_VISIBLE',
  TEXT_NOT_VISIBLE = 'TEXT_NOT_VISIBLE',
  ACCESSIBLE = 'ACCESSIBLE',
  STATUS_IS = 'STATUS_IS',
  BODY_HAS = 'BODY_HAS',
  BODY_EQUALS = 'BODY_EQUALS',
  RESPONDS_WITHIN_MS = 'RESPONDS_WITHIN_MS',
}
