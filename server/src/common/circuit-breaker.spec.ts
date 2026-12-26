import { CircuitBreaker, CircuitOpenError } from './circuit-breaker';

describe('CircuitBreaker', () => {
  const fail = () => Promise.reject(new Error('down'));
  let now = 0;

  beforeEach(() => {
    now = 1000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => jest.restoreAllMocks());

  it('stops calling after the failures and tries again after the pause', async () => {
    const breaker = new CircuitBreaker(2, 100);
    await expect(breaker.run(fail)).rejects.toThrow('down');
    await expect(breaker.run(fail)).rejects.toThrow('down');

    const work = jest.fn(() => Promise.resolve('up'));
    await expect(breaker.run(work)).rejects.toThrow(CircuitOpenError);
    expect(work).not.toHaveBeenCalled();

    now += 100;
    await expect(breaker.run(work)).resolves.toBe('up');
    await expect(breaker.run(work)).resolves.toBe('up');
  });

  it('pauses again when the new attempt fails', async () => {
    const breaker = new CircuitBreaker(1, 100);
    await expect(breaker.run(fail)).rejects.toThrow('down');
    now += 100;
    await expect(breaker.run(fail)).rejects.toThrow('down');
    await expect(breaker.run(fail)).rejects.toThrow(CircuitOpenError);
  });

  it('counts only failures in a row, and not every error', async () => {
    const breaker = new CircuitBreaker(2, 100);
    await expect(breaker.run(fail)).rejects.toThrow();
    await breaker.run(() => Promise.resolve());
    await expect(breaker.run(fail)).rejects.toThrow('down');
    await expect(breaker.run(fail, () => false)).rejects.toThrow('down');
    await expect(breaker.run(() => Promise.resolve(1))).resolves.toBe(1);
  });
});
