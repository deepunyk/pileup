import { erlangC, type Config, type Theory } from '../engine';

export type DistKind = 'exponential' | 'lognormal' | 'fixed';

/** What the controls edit. Converted to the engine Config with toConfig(). */
export interface Settings {
  arrivalsPerHour: number;
  agents: number;
  handleMinutes: number;
  dist: DistKind;
  urgentShare: number;
  slaMinutes: number;
  pattern: Config['pattern'];
}

export const LONG_TAIL_CV = 2;

export function toConfig(s: Settings, seed: number): Config {
  const service: Config['service'] =
    s.dist === 'lognormal'
      ? { kind: 'lognormal', mean: s.handleMinutes, cv: LONG_TAIL_CV }
      : { kind: s.dist, mean: s.handleMinutes };
  return {
    arrivalsPerHour: s.arrivalsPerHour,
    agents: s.agents,
    service,
    urgentShare: s.urgentShare,
    slaMinutes: s.slaMinutes,
    pattern: s.pattern,
    seed,
  };
}

/** Offered load per agent: arrivals * handle time / (60 * agents). */
export const utilizationOf = (s: Pick<Settings, 'arrivalsPerHour' | 'handleMinutes' | 'agents'>) =>
  (s.arrivalsPerHour * s.handleMinutes) / (60 * s.agents);

export const theoryApplies = (s: Settings) => s.dist === 'exponential' && s.pattern === 'flat';

export function theoryFor(s: Settings): Theory {
  return erlangC({
    arrivalsPerHour: s.arrivalsPerHour,
    agents: s.agents,
    slaMinutes: s.slaMinutes,
    meanServiceMinutes: s.handleMinutes,
  });
}

/** 90th percentile wait for M/M/c: P(W > t) = C * exp(-(c*mu - lambda) * t). */
export function theoryP90(s: Settings, t: Theory): number {
  if (!t.stable) return Infinity;
  if (t.probWait <= 0.1) return 0;
  const drain = s.agents / s.handleMinutes - s.arrivalsPerHour / 60;
  return Math.log(t.probWait / 0.1) / drain;
}

export type LoadLevel = 'ok' | 'warn' | 'hot' | 'over';

export function loadLevel(rho: number): LoadLevel {
  if (rho >= 1) return 'over';
  if (rho >= 0.85) return 'hot';
  if (rho >= 0.7) return 'warn';
  return 'ok';
}
