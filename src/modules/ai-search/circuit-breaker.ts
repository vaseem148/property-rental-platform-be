/** Minimal time-based circuit breaker: once opened, it stays open for the given duration. */
export class CircuitBreaker {
  private openUntil = 0;

  constructor(private readonly now: () => number = () => Date.now()) {}

  isOpen(): boolean {
    return this.now() < this.openUntil;
  }

  open(durationMs: number): void {
    this.openUntil = this.now() + durationMs;
  }

  reset(): void {
    this.openUntil = 0;
  }
}
