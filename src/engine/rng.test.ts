import { describe, expect, it } from 'vitest';
import { createRng } from './rng';

const sampleMean = (draw: () => number, n: number) => {
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const x = draw();
    sum += x;
    sumSq += x * x;
  }
  const mean = sum / n;
  return { mean, sd: Math.sqrt(sumSq / n - mean * mean) };
};

describe('rng', () => {
  it('is deterministic per seed and in [0, 1)', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 1000; i++) {
      const x = a.next();
      expect(x).toBe(b.next());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(createRng(43).next()).not.toBe(createRng(42).next());
  });

  it('exponential has the requested mean', () => {
    const rng = createRng(1);
    const { mean, sd } = sampleMean(() => rng.exponential(20), 200_000);
    expect(mean).toBeCloseTo(20, 0);
    expect(sd / mean).toBeCloseTo(1, 1);
  });

  it('normal is standard', () => {
    const rng = createRng(2);
    const { mean, sd } = sampleMean(() => rng.normal(), 200_000);
    expect(Math.abs(mean)).toBeLessThan(0.01);
    expect(sd).toBeCloseTo(1, 1);
  });

  it('lognormal has the requested mean and cv', () => {
    const rng = createRng(3);
    const { mean, sd } = sampleMean(() => rng.lognormal(20, 0.5), 400_000);
    expect(mean / 20).toBeCloseTo(1, 1);
    expect(sd / mean).toBeCloseTo(0.5, 1);
  });
});
