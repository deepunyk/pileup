import { describe, expect, it } from 'vitest';
import { createSimulation } from './simulation';
import { erlangC } from './theory';
import type { Config } from './types';

const base: Config = {
  arrivalsPerHour: 12,
  agents: 5,
  service: { kind: 'exponential', mean: 20 },
  urgentShare: 0,
  slaMinutes: 15,
  pattern: 'flat',
  seed: 1,
};

/** Arrival rate (per hour) that gives utilization rho with c agents. */
const arrivalsFor = (rho: number, agents: number, meanService: number) => (rho * agents * 60) / meanService;

describe('createSimulation', () => {
  it('is deterministic for the same seed', () => {
    const cfg: Config = { ...base, urgentShare: 0.2, service: { kind: 'lognormal', mean: 20, cv: 2 }, pattern: 'workday' };
    const a = createSimulation(cfg);
    const b = createSimulation(cfg);
    for (let i = 0; i < 50; i++) {
      a.advance(37);
      b.advance(37);
      expect(a.recentlyCompleted().map((t) => t.id)).toEqual(b.recentlyCompleted().map((t) => t.id));
    }
    expect(a.snapshot()).toEqual(b.snapshot());
    const c = createSimulation({ ...cfg, seed: 2 });
    c.advance(50 * 37);
    expect(c.snapshot().stats).not.toEqual(a.snapshot().stats);
  });

  it('keeps tickets consistent', () => {
    const sim = createSimulation({ ...base, arrivalsPerHour: 16, urgentShare: 0.3 });
    let finished = 0;
    for (let i = 0; i < 500; i++) {
      sim.advance(10);
      for (const t of sim.recentlyCompleted()) {
        finished++;
        expect(t.finishedAt! - t.startedAt!).toBeCloseTo(t.serviceTime, 9);
        expect(t.startedAt!).toBeGreaterThanOrEqual(t.arrivedAt);
        expect(t.finishedAt!).toBeGreaterThan(sim.snapshot().time - 10 - 1e-9);
      }
    }
    const snap = sim.snapshot();
    const inService = snap.agents.filter(Boolean).length;
    expect(snap.time).toBe(5000);
    expect(snap.stats.completed).toBe(finished);
    expect(snap.stats.arrived).toBe(snap.stats.completed + inService + snap.queue.length);
    expect(snap.stats.queueLength).toBe(snap.queue.length);
    // Queue order: urgent first, FIFO within class.
    const firstNormal = snap.queue.findIndex((t) => !t.urgent);
    if (firstNormal >= 0) expect(snap.queue.slice(firstNormal).every((t) => !t.urgent)).toBe(true);
    // Nobody waits while an agent is idle.
    if (snap.queue.length > 0) expect(inService).toBe(base.agents);
  });

  it.each([
    { name: '1 agent, rho 0.8', agents: 1, rho: 0.8, mean: 10 },
    { name: '5 agents, rho 0.9', agents: 5, rho: 0.9, mean: 20 },
  ])('matches Erlang C for exponential service and flat arrivals ($name)', ({ agents, rho, mean }) => {
    const arrivalsPerHour = arrivalsFor(rho, agents, mean);
    const theory = erlangC({ arrivalsPerHour, agents, slaMinutes: 15, meanServiceMinutes: mean });
    let waitSum = 0;
    let breaches = 0;
    let started = 0;
    let busy = 0;
    const seeds = [1, 2, 3, 4];
    for (const seed of seeds) {
      const sim = createSimulation({ ...base, agents, arrivalsPerHour, service: { kind: 'exponential', mean }, seed });
      sim.advance(500_000);
      const s = sim.snapshot().stats;
      const n = s.completed; // started ≈ completed over a long run; close enough for weighting
      waitSum += s.meanWait * n;
      breaches += s.slaBreachRate * n;
      started += n;
      busy += s.utilization;
    }
    expect(waitSum / started / theory.meanWait).toBeGreaterThan(0.9);
    expect(waitSum / started / theory.meanWait).toBeLessThan(1.1);
    expect(breaches / started / theory.slaBreachProb).toBeGreaterThan(0.9);
    expect(breaches / started / theory.slaBreachProb).toBeLessThan(1.1);
    expect(busy / seeds.length).toBeCloseTo(rho, 1);
  });

  it('serves urgent tickets faster than normal ones', () => {
    const sim = createSimulation({ ...base, arrivalsPerHour: arrivalsFor(0.9, 5, 20), urgentShare: 0.2 });
    const wait = { urgent: { sum: 0, n: 0 }, normal: { sum: 0, n: 0 } };
    for (let i = 0; i < 200; i++) {
      sim.advance(1000);
      for (const t of sim.recentlyCompleted()) {
        const w = t.urgent ? wait.urgent : wait.normal;
        w.sum += t.startedAt! - t.arrivedAt;
        w.n++;
      }
    }
    const urgentMean = wait.urgent.sum / wait.urgent.n;
    const normalMean = wait.normal.sum / wait.normal.n;
    expect(urgentMean).toBeLessThan(normalMean / 3);
  });

  it('grows the queue without bound when overloaded', () => {
    const sim = createSimulation({ ...base, arrivalsPerHour: arrivalsFor(1.1, 5, 20) });
    const lengths: number[] = [];
    for (let i = 0; i < 5; i++) {
      sim.advance(20_000);
      lengths.push(sim.snapshot().stats.queueLength);
    }
    for (let i = 1; i < lengths.length; i++) expect(lengths[i]).toBeGreaterThan(lengths[i - 1]);
    // Excess arrival rate is 0.1 * 15/h = 1.5/h, i.e. ~2500 tickets over 100k minutes.
    expect(lengths.at(-1)).toBeGreaterThan(1500);
    expect(sim.snapshot().stats.utilization).toBeGreaterThan(0.99);
  });

  it('workday pattern keeps the daily average arrival rate', () => {
    const sim = createSimulation({ ...base, arrivalsPerHour: 12, pattern: 'workday', agents: 50 });
    sim.advance(1440 * 200);
    expect(sim.snapshot().stats.arrived / (200 * 24)).toBeCloseTo(12, 0);
  });

  it('computes p90 and breach rate for a fixed-service single agent', () => {
    // No arrivals queue behind each other when arrivals are rare, so waits are all zero.
    const sim = createSimulation({ ...base, arrivalsPerHour: 0.01, agents: 1, service: { kind: 'fixed', mean: 1 } });
    sim.advance(100_000);
    const s = sim.snapshot().stats;
    expect(s.p90Wait).toBe(0);
    expect(s.slaBreachRate).toBe(0);
  });

  it('runs thousands of sim-minutes quickly', () => {
    const sim = createSimulation({ ...base, agents: 50, arrivalsPerHour: arrivalsFor(0.95, 50, 20) });
    const t0 = performance.now();
    for (let i = 0; i < 60; i++) {
      sim.advance(5000);
      sim.snapshot();
    }
    expect((performance.now() - t0) / 60).toBeLessThan(16);
  });
});
