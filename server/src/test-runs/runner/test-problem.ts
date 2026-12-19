/** Why a test could not go on. The message is shown to the developer. */
export class TestProblem extends Error {
  constructor(
    message: string,
    /** A lost connection or a crash, which may not happen again. */
    readonly technical = false,
  ) {
    super(message);
  }
}
