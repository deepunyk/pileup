// Headless benchmark: runs the scenarios used in the blog post and prints Markdown tables.
// Results are also written to scripts/bench-results.json.
//
// Method: every scenario runs SEEDS independent replications of MINUTES sim-minutes each, starting empty.
// Numbers are the mean across replications; "±" is the 95% confidence half-width across replications
// (Student t). All scenarios use urgentShare 0 so results are comparable with Erlang C.

import { writeFileSync } from 'node:fs';
import { createSimulation, erlangC, workdayFactor, type Config, type ServiceDist, type Stats } from '../src/engine/index.ts';

const MINUTES = 2_000_000; // ~1389 days per replication
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const T_95 = 2.365; // Student t, 7 degrees of freedom
const MEAN_SERVICE = 20;
const SLA = 15;

interface Agg {
  mean: number;
  ci: number;
}

interface Result {
  meanWait: Agg;
  p90Wait: Agg;
  breachRate: Agg;
  utilization: Agg;
  tickets: number;
}

const agg = (xs: number[]): Agg => {
  const n = xs.length;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const variance = xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1);
  return { mean, ci: (T_95 * Math.sqrt(variance)) / Math.sqrt(n) };
};

const exp: ServiceDist = { kind: 'exponential', mean: MEAN_SERVICE };

const config = (agents: number, arrivalsPerHour: number, service: ServiceDist = exp, pattern: Config['pattern'] = 'flat'): Omit<Config, 'seed'> => ({
  agents,
  arrivalsPerHour,
  service,
  pattern,
  urgentShare: 0,
  slaMinutes: SLA,
});

/** Arrival rate (per hour) giving utilization rho on c agents. */
const arrivalsFor = (rho: number, agents: number) => (rho * agents * 60) / MEAN_SERVICE;

function runOne(cfg: Omit<Config, 'seed'>, seed: number): Stats {
  const sim = createSimulation({ ...cfg, seed });
  sim.advance(MINUTES);
  return sim.snapshot().stats;
}

function summarize(perSeed: Stats[]): Result {
  return {
    meanWait: agg(perSeed.map((s) => s.meanWait)),
    p90Wait: agg(perSeed.map((s) => s.p90Wait)),
    breachRate: agg(perSeed.map((s) => s.slaBreachRate)),
    utilization: agg(perSeed.map((s) => s.utilization)),
    tickets: perSeed.reduce((a, s) => a + s.completed, 0),
  };
}

const run = (cfg: Omit<Config, 'seed'>): Result => summarize(SEEDS.map((seed) => runOne(cfg, seed)));

/** Erlang C 90th percentile wait: P(W > t) = C·e^(-θt), so p90 = ln(C / 0.1) / θ when C > 0.1. */
function erlangP90(arrivalsPerHour: number, agents: number): number {
  const t = erlangC({ arrivalsPerHour, agents, slaMinutes: 0, meanServiceMinutes: MEAN_SERVICE });
  if (!t.stable) return Infinity;
  const theta = agents / MEAN_SERVICE - arrivalsPerHour / 60;
  return t.probWait > 0.1 ? Math.log(t.probWait / 0.1) / theta : 0;
}

// --- formatting ---------------------------------------------------------------------------------

const min = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '∞');
const pct = (x: number) => (x * 100).toFixed(1) + '%';
// Two decimals when the confidence interval would otherwise round to zero.
const minCi = (a: Agg) => (a.ci < 0.05 ? `${a.mean.toFixed(2)} ± ${a.ci.toFixed(2)}` : `${min(a.mean)} ± ${a.ci.toFixed(1)}`);
const pctCi = (a: Agg) => `${pct(a.mean)} ± ${(a.ci * 100).toFixed(1)}`;

function table(title: string, note: string, headers: string[], rows: string[][]): void {
  console.log(`\n### ${title}\n`);
  if (note) console.log(`${note}\n`);
  console.log(`| ${headers.join(' | ')} |`);
  console.log(`| ${headers.map(() => '---').join(' | ')} |`);
  for (const r of rows) console.log(`| ${r.join(' | ')} |`);
}

const started = performance.now();
const json: Record<string, unknown> = {
  method: {
    minutesPerReplication: MINUTES,
    seeds: SEEDS,
    ci: '95% confidence half-width across replications (Student t, 7 df)',
    meanServiceMinutes: MEAN_SERVICE,
    slaMinutes: SLA,
    urgentShare: 0,
    p90Resolution: 'log histogram, ±0.13% relative',
  },
};

console.log(`# Pileup benchmark\n`);
console.log(
  `Each row: ${SEEDS.length} replications × ${MINUTES.toLocaleString('en-US')} sim-minutes, mean service ${MEAN_SERVICE} min, ` +
    `SLA ${SLA} min (first response), no urgent tickets. "±" = 95% CI across replications.`,
);

// a. Utilization sweep -------------------------------------------------------------------------------
{
  const agents = 5;
  const loads = [0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.925, 0.95, 0.975];
  const rows: string[][] = [];
  const out = [];
  for (const rho of loads) {
    const aph = arrivalsFor(rho, agents);
    const r = run(config(agents, aph));
    const th = erlangC({ arrivalsPerHour: aph, agents, slaMinutes: SLA, meanServiceMinutes: MEAN_SERVICE });
    const thP90 = erlangP90(aph, agents);
    out.push({ targetUtilization: rho, arrivalsPerHour: aph, sim: r, erlangC: { meanWait: th.meanWait, p90Wait: thP90, breachRate: th.slaBreachProb, probWait: th.probWait } });
    rows.push([
      pct(rho),
      aph.toFixed(2),
      pct(r.utilization.mean),
      minCi(r.meanWait),
      min(th.meanWait),
      minCi(r.p90Wait),
      min(thP90),
      pctCi(r.breachRate),
      pct(th.slaBreachProb),
    ]);
  }
  json.utilizationSweep = { agents, service: exp, rows: out };
  table(
    'a. Utilization sweep (5 agents, exponential service)',
    '',
    ['Target util', 'Tickets/h', 'Measured util', 'Mean wait (min)', 'Erlang C mean', 'p90 wait (min)', 'Erlang C p90', 'SLA breach', 'Erlang C breach'],
    rows,
  );
}

// b. Service-time distribution at 90% --------------------------------------------------------------
{
  const agents = 5;
  const aph = arrivalsFor(0.9, agents);
  const dists: [string, ServiceDist][] = [
    ['Fixed (cv 0)', { kind: 'fixed', mean: MEAN_SERVICE }],
    ['Exponential (cv 1)', exp],
    ['Lognormal (cv 2)', { kind: 'lognormal', mean: MEAN_SERVICE, cv: 2 }],
  ];
  const out = [];
  const rows: string[][] = [];
  for (const [label, service] of dists) {
    const r = run(config(agents, aph, service));
    out.push({ label, service, sim: r });
    rows.push([label, pct(r.utilization.mean), minCi(r.meanWait), minCi(r.p90Wait), pctCi(r.breachRate)]);
  }
  json.serviceDistribution = { agents, arrivalsPerHour: aph, targetUtilization: 0.9, rows: out };
  table(
    'b. Same 90% load, different service-time variability (5 agents, mean 20 min)',
    '',
    ['Service time', 'Measured util', 'Mean wait (min)', 'p90 wait (min)', 'SLA breach'],
    rows,
  );
}

// c. Pooling -----------------------------------------------------------------------------------------
{
  const rho = 0.85;
  const totalAph = arrivalsFor(rho, 6);
  const pooled = run(config(6, totalAph));
  // Three independent 2-agent teams, each with a third of the traffic. Per replication, combine the three
  // teams weighting by tickets served. The teams are identically distributed, so the pooled p90 equals
  // each team's p90 in expectation; we report their ticket-weighted average.
  const splitPerSeed: Stats[] = SEEDS.map((seed) => {
    const teams = [0, 1, 2].map((k) => runOne(config(2, totalAph / 3), seed * 1000 + k));
    const n = teams.reduce((a, s) => a + s.completed, 0);
    const w = (f: (s: Stats) => number) => teams.reduce((a, s) => a + f(s) * s.completed, 0) / n;
    return {
      ...teams[0],
      completed: n,
      meanWait: w((s) => s.meanWait),
      p90Wait: w((s) => s.p90Wait),
      slaBreachRate: w((s) => s.slaBreachRate),
      utilization: w((s) => s.utilization),
    };
  });
  const split = summarize(splitPerSeed);
  const thPooled = erlangC({ arrivalsPerHour: totalAph, agents: 6, slaMinutes: SLA, meanServiceMinutes: MEAN_SERVICE });
  const thSplit = erlangC({ arrivalsPerHour: totalAph / 3, agents: 2, slaMinutes: SLA, meanServiceMinutes: MEAN_SERVICE });
  json.pooling = {
    totalArrivalsPerHour: totalAph,
    targetUtilization: rho,
    pooled: { agents: 6, sim: pooled, erlangC: { meanWait: thPooled.meanWait, breachRate: thPooled.slaBreachProb } },
    split: { teams: 3, agentsPerTeam: 2, sim: split, erlangC: { meanWait: thSplit.meanWait, breachRate: thSplit.slaBreachProb } },
  };
  table(
    `c. Pooling: one team of 6 vs three teams of 2 (same ${totalAph.toFixed(1)} tickets/h total, ${pct(rho)} load)`,
    '',
    ['Setup', 'Measured util', 'Mean wait (min)', 'Erlang C mean', 'p90 wait (min)', 'SLA breach', 'Erlang C breach'],
    [
      ['1 team × 6 agents', pct(pooled.utilization.mean), minCi(pooled.meanWait), min(thPooled.meanWait), minCi(pooled.p90Wait), pctCi(pooled.breachRate), pct(thPooled.slaBreachProb)],
      ['3 teams × 2 agents', pct(split.utilization.mean), minCi(split.meanWait), min(thSplit.meanWait), minCi(split.p90Wait), pctCi(split.breachRate), pct(thSplit.slaBreachProb)],
    ],
  );
}

// d. One more agent ----------------------------------------------------------------------------------
{
  const aph = arrivalsFor(0.95, 5);
  const rows: string[][] = [];
  const out = [];
  for (const agents of [5, 6]) {
    const r = run(config(agents, aph));
    const th = erlangC({ arrivalsPerHour: aph, agents, slaMinutes: SLA, meanServiceMinutes: MEAN_SERVICE });
    out.push({ agents, sim: r, erlangC: { meanWait: th.meanWait, breachRate: th.slaBreachProb } });
    rows.push([String(agents), pct(r.utilization.mean), minCi(r.meanWait), min(th.meanWait), minCi(r.p90Wait), pctCi(r.breachRate), pct(th.slaBreachProb)]);
  }
  json.oneMoreAgent = { arrivalsPerHour: aph, rows: out };
  table(
    `d. One more agent (${aph.toFixed(2)} tickets/h: 95% load on 5 agents)`,
    '',
    ['Agents', 'Measured util', 'Mean wait (min)', 'Erlang C mean', 'p90 wait (min)', 'SLA breach', 'Erlang C breach'],
    rows,
  );
}

// e. Workday vs flat ---------------------------------------------------------------------------------
{
  const agents = 5;
  const rho = 0.75;
  const aph = arrivalsFor(rho, agents);
  let peak = 0;
  let trough = Infinity;
  for (let m = 0; m < 1440; m++) {
    peak = Math.max(peak, workdayFactor(m));
    trough = Math.min(trough, workdayFactor(m));
  }
  const rows: string[][] = [];
  const out = [];
  for (const pattern of ['flat', 'workday'] as const) {
    const r = run(config(agents, aph, exp, pattern));
    out.push({ pattern, sim: r });
    rows.push([pattern, pct(r.utilization.mean), minCi(r.meanWait), minCi(r.p90Wait), pctCi(r.breachRate)]);
  }
  json.workdayVsFlat = { agents, arrivalsPerHour: aph, targetUtilization: rho, workdayPeakFactor: peak, workdayTroughFactor: trough, rows: out };
  table(
    `e. Daily pattern vs flat at the same daily average (5 agents, ${aph.toFixed(2)} tickets/h average, ${pct(rho)} average load)`,
    `Workday curve: ${trough.toFixed(2)}× the average rate overnight, ${peak.toFixed(2)}× at 10:00–14:00 ` +
      `(peak offered load ${pct(rho * peak)}).`,
    ['Arrivals', 'Measured util', 'Mean wait (min)', 'p90 wait (min)', 'SLA breach'],
    rows,
  );
}

writeFileSync(new URL('./bench-results.json', import.meta.url), JSON.stringify(json, null, 2) + '\n');
console.log(`\nWrote scripts/bench-results.json in ${((performance.now() - started) / 1000).toFixed(1)}s.`);
