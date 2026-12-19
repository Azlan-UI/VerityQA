export const PLANNING_LIMITS = {
  /** Change this whenever the prompt or schema changes. */
  promptVersion: 2,
  contextTokens: 8192,
  maxCases: 10,
  /** For the whole run, including loading the model. */
  timeoutMs: 10 * 60_000,
  /** About 3000 tokens, which leaves room for the instructions and answer. */
  maxEvidenceChars: 9000,
  maxItemsPerModule: 15,
  maxAnswerTokens: 3800,
};
