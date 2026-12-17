import { CircuitBreaker } from './circuit-breaker';

describe('CircuitBreaker', () => {
  it('stays open for the given duration, then closes', () => {
    let now = 1_000;
    const breaker = new CircuitBreaker(() => now);
    expect(breaker.isOpen()).toBe(false);

    breaker.open(500);
    expect(breaker.isOpen()).toBe(true);

    now = 1_499;
    expect(breaker.isOpen()).toBe(true);
    now = 1_500;
    expect(breaker.isOpen()).toBe(false);
  });

  it('can be reset early', () => {
    const breaker = new CircuitBreaker(() => 0);
    breaker.open(10_000);
    breaker.reset();
    expect(breaker.isOpen()).toBe(false);
  });
});
