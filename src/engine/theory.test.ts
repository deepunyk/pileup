import { describe, expect, it } from 'vitest';
import { erlangC } from './theory';

describe('erlangC', () => {
  it('matches the M/M/1 closed form', () => {
    // rho = 0.8, mean service 10 min: Wq = rho / (mu - lambda) = 40 min, P(wait) = rho.
    const t = erlangC({ arrivalsPerHour: 4.8, agents: 1, slaMinutes: 15, meanServiceMinutes: 10 });
    expect(t.stable).toBe(true);
    expect(t.utilization).toBeCloseTo(0.8, 12);
    expect(t.probWait).toBeCloseTo(0.8, 12);
    expect(t.meanWait).toBeCloseTo(40, 9);
    expect(t.slaBreachProb).toBeCloseTo(0.8 * Math.exp(-0.02 * 15), 12);
  });

  it('matches a textbook M/M/2 value', () => {
    // A = 1 Erlang, c = 2: C = 1/3.
    const t = erlangC({ arrivalsPerHour: 6, agents: 2, slaMinutes: 0, meanServiceMinutes: 10 });
    expect(t.probWait).toBeCloseTo(1 / 3, 12);
    expect(t.slaBreachProb).toBeCloseTo(1 / 3, 12);
  });

  it('stays finite for large teams', () => {
    const t = erlangC({ arrivalsPerHour: 0.95 * 200 * 6, agents: 200, slaMinutes: 1, meanServiceMinutes: 10 });
    expect(Number.isFinite(t.probWait)).toBe(true);
    expect(t.probWait).toBeGreaterThan(0);
    expect(t.probWait).toBeLessThan(1);
  });

  it('reports instability at rho >= 1', () => {
    const t = erlangC({ arrivalsPerHour: 6, agents: 1, slaMinutes: 15, meanServiceMinutes: 10 });
    expect(t.stable).toBe(false);
    expect(t.probWait).toBeNaN();
    expect(t.meanWait).toBe(Infinity);
    expect(t.slaBreachProb).toBe(1);
  });
});
