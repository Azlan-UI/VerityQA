/** Thrown instead of trying again while the other side is known to be down. */
export class CircuitOpenError extends Error {}

/**
 * Stops calling a service that keeps failing. After `failures` in a row, calls
 * fail at once for `pauseMs`; then one call may try again.
 */
export class CircuitBreaker {
  private failed = 0;
  private openUntil = 0;

  constructor(
    private readonly failures: number,
    private readonly pauseMs: number,
  ) {}

  async run<T>(
    work: () => Promise<T>,
    isFailure: (error: unknown) => boolean = () => true,
  ): Promise<T> {
    if (Date.now() < this.openUntil) throw new CircuitOpenError('Paused');
    // Holds other calls back while this one tries again.
    if (this.failed >= this.failures) this.pause();
    try {
      const result = await work();
      this.failed = 0;
      this.openUntil = 0;
      return result;
    } catch (error) {
      if (isFailure(error)) {
        this.failed += 1;
        if (this.failed >= this.failures) this.pause();
      } else {
        this.openUntil = 0;
      }
      throw error;
    }
  }

  private pause(): void {
    this.openUntil = Date.now() + this.pauseMs;
  }
}
