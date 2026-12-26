import { BUCKETS, findPercentile } from './latency.service';

describe('findPercentile', () => {
  const counts = (groups: Record<number, number>) =>
    [...BUCKETS, Infinity].map((limit) => groups[limit] ?? 0);

  it('returns the limit of the group that holds the 95th answer of 100', () => {
    expect(findPercentile(counts({ 10: 95, 500: 5 }), 0.95)).toBe(10);
    expect(findPercentile(counts({ 10: 94, 500: 6 }), 0.95)).toBe(500);
  });

  it('has a result for one answer and none beyond the scale', () => {
    expect(findPercentile(counts({ 5: 1 }), 0.95)).toBe(5);
    expect(findPercentile(counts({ [Infinity]: 1 }), 0.95)).toBeNull();
  });
});
