import { createRng, type Rng } from './rng';
import type { Config, CreateSimulation, ServiceDist, Simulation, Snapshot, Stats, Ticket } from './types';

// ---------------------------------------------------------------------------
// Workday arrival curve
// ---------------------------------------------------------------------------

/** Raw shape as (hour, relative rate) points, linearly interpolated; normalised below to a 24h mean of 1. */
const WORKDAY_POINTS: readonly [number, number][] = [
  [0, 0.2],
  [6, 0.2],
  [9, 1.4],
  [10, 2],
  [14, 2],
  [18, 1.2],
  [21, 0.4],
  [22, 0.2],
  [24, 0.2],
];

const WORKDAY_MEAN = (() => {
  let area = 0;
  for (let i = 1; i < WORKDAY_POINTS.length; i++) {
    const [h0, r0] = WORKDAY_POINTS[i - 1];
    const [h1, r1] = WORKDAY_POINTS[i];
    area += ((r0 + r1) / 2) * (h1 - h0);
  }
  return area / 24;
})();

const WORKDAY_MAX = Math.max(...WORKDAY_POINTS.map(([, r]) => r)) / WORKDAY_MEAN;

/**
 * Arrival-rate multiplier for the 'workday' pattern at a given sim time (minutes; the sim starts at 00:00).
 * Averages exactly 1 over 24h: about 0.21x at night, about 2.1x from 10:00 to 14:00.
 */
export function workdayFactor(minutes: number): number {
  const hour = (((minutes % 1440) + 1440) % 1440) / 60;
  for (let i = 1; i < WORKDAY_POINTS.length; i++) {
    const [h1, r1] = WORKDAY_POINTS[i];
    if (hour <= h1) {
      const [h0, r0] = WORKDAY_POINTS[i - 1];
      return (r0 + ((r1 - r0) * (hour - h0)) / (h1 - h0)) / WORKDAY_MEAN;
    }
  }
  return WORKDAY_POINTS[0][1] / WORKDAY_MEAN;
}

// ---------------------------------------------------------------------------
// Wait statistics (bounded memory)
// ---------------------------------------------------------------------------

// Waits go into a log-spaced histogram: bins 0.25% wide in relative terms from 0.01 min up to ~1e7 min.
// Memory is fixed (~70 KB) and p90 is accurate to about ±0.13%. Waits under 0.01 min count as zero.
const HIST_MIN = 0.01;
const HIST_RATIO = 1.0025;
const HIST_LOG_RATIO = Math.log(HIST_RATIO);
const HIST_BINS = Math.ceil(Math.log(1e7 / HIST_MIN) / HIST_LOG_RATIO) + 1;

class WaitStats {
  count = 0;
  sum = 0;
  breaches = 0;
  private zeros = 0;
  private bins = new Float64Array(HIST_BINS);

  private readonly sla: number;

  constructor(sla: number) {
    this.sla = sla;
  }

  add(wait: number): void {
    this.count++;
    this.sum += wait;
    if (wait > this.sla) this.breaches++;
    if (wait < HIST_MIN) {
      this.zeros++;
      return;
    }
    const i = Math.min(HIST_BINS - 1, Math.floor(Math.log(wait / HIST_MIN) / HIST_LOG_RATIO));
    this.bins[i]++;
  }

  /** Nearest-rank quantile; returns the geometric midpoint of the bin holding that rank. */
  quantile(q: number): number {
    if (this.count === 0) return 0;
    const rank = Math.max(1, Math.ceil(q * this.count));
    let seen = this.zeros;
    if (seen >= rank) return 0;
    for (let i = 0; i < HIST_BINS; i++) {
      seen += this.bins[i];
      if (seen >= rank) return HIST_MIN * Math.pow(HIST_RATIO, i + 0.5);
    }
    return HIST_MIN * Math.pow(HIST_RATIO, HIST_BINS);
  }
}

// ---------------------------------------------------------------------------
// Data structures
// ---------------------------------------------------------------------------

/** FIFO queue backed by an array with a moving head; compacts occasionally. */
class Fifo<T> {
  private items: T[] = [];
  private head = 0;

  get length(): number {
    return this.items.length - this.head;
  }
  push(item: T): void {
    this.items.push(item);
  }
  shift(): T | undefined {
    if (this.head >= this.items.length) return undefined;
    const item = this.items[this.head++];
    if (this.head > 1024 && this.head * 2 > this.items.length) {
      this.items = this.items.slice(this.head);
      this.head = 0;
    }
    return item;
  }
  toArray(): T[] {
    return this.items.slice(this.head);
  }
}

/** Min-heap of service completions keyed by finish time (ties broken by agent index for determinism). */
class CompletionHeap {
  private times: number[] = [];
  private agents: number[] = [];

  get size(): number {
    return this.times.length;
  }
  peekTime(): number {
    return this.times.length > 0 ? this.times[0] : Infinity;
  }
  private less(i: number, j: number): boolean {
    const a = this.times[i];
    const b = this.times[j];
    return a < b || (a === b && this.agents[i] < this.agents[j]);
  }
  private swap(i: number, j: number): void {
    const t = this.times[i];
    this.times[i] = this.times[j];
    this.times[j] = t;
    const a = this.agents[i];
    this.agents[i] = this.agents[j];
    this.agents[j] = a;
  }
  push(time: number, agent: number): void {
    this.times.push(time);
    this.agents.push(agent);
    let i = this.times.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(i, parent)) break;
      this.swap(i, parent);
      i = parent;
    }
  }
  /** Removes the earliest completion and returns its agent index. */
  pop(): number {
    const agent = this.agents[0];
    const lastTime = this.times.pop()!;
    const lastAgent = this.agents.pop()!;
    const n = this.times.length;
    if (n > 0) {
      this.times[0] = lastTime;
      this.agents[0] = lastAgent;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < n && this.less(l, m)) m = l;
        if (r < n && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return agent;
  }
}

function serviceSampler(dist: ServiceDist, rng: Rng): () => number {
  switch (dist.kind) {
    case 'exponential':
      return () => rng.exponential(dist.mean);
    case 'lognormal':
      return () => rng.lognormal(dist.mean, dist.cv);
    case 'fixed':
      return () => dist.mean;
  }
}

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------

/**
 * Discrete-event M/G/c queue with Poisson arrivals and two-class non-preemptive priority.
 * Tickets in the snapshot are live objects owned by the engine: treat them as read-only.
 */
export const createSimulation: CreateSimulation = (input: Config): Simulation => {
  const config: Config = { ...input, service: { ...input.service } };
  const rng = createRng(config.seed);
  const drawService = serviceSampler(config.service, rng);
  const c = Math.max(0, Math.floor(config.agents));
  const baseRate = Math.max(0, config.arrivalsPerHour) / 60; // per minute
  const workday = config.pattern === 'workday';
  // With 'workday', candidates arrive at the peak rate and are thinned to the curve (Lewis-Shedler).
  const candidateRate = workday ? baseRate * WORKDAY_MAX : baseRate;

  let time = 0;
  let nextId = 1;
  let arrived = 0;
  let completedCount = 0;
  let maxQueue = 0;
  let busy = 0;
  let busyIntegral = 0; // ∫ busy agents dt

  const urgentQueue = new Fifo<Ticket>();
  const normalQueue = new Fifo<Ticket>();
  const agents: (Ticket | null)[] = new Array(c).fill(null);
  // Idle agents as a stack, lowest index on top so idle work goes to agent 0 first.
  const idle: number[] = [];
  for (let i = c - 1; i >= 0; i--) idle.push(i);
  const completions = new CompletionHeap();
  const waits = new WaitStats(config.slaMinutes);
  let recent: Ticket[] = [];

  const drawInterarrival = (): number => (candidateRate > 0 ? rng.exponential(1 / candidateRate) : Infinity);
  let nextArrival = drawInterarrival();

  const startService = (ticket: Ticket, agent: number, now: number): void => {
    ticket.startedAt = now;
    ticket.agent = agent;
    agents[agent] = ticket;
    busy++;
    waits.add(now - ticket.arrivedAt);
    completions.push(now + ticket.serviceTime, agent);
  };

  const handleArrival = (now: number): void => {
    if (workday && rng.next() * WORKDAY_MAX >= workdayFactor(now)) return; // thinned out
    const ticket: Ticket = {
      id: nextId++,
      urgent: rng.next() < config.urgentShare,
      arrivedAt: now,
      serviceTime: drawService(),
    };
    arrived++;
    if (idle.length > 0) {
      startService(ticket, idle.pop()!, now);
      return;
    }
    (ticket.urgent ? urgentQueue : normalQueue).push(ticket);
    const len = urgentQueue.length + normalQueue.length;
    if (len > maxQueue) maxQueue = len;
  };

  const handleCompletion = (now: number): void => {
    const agent = completions.pop();
    const ticket = agents[agent]!;
    ticket.finishedAt = now;
    agents[agent] = null;
    busy--;
    completedCount++;
    recent.push(ticket);
    const nextTicket = urgentQueue.shift() ?? normalQueue.shift();
    if (nextTicket) startService(nextTicket, agent, now);
    else idle.push(agent);
  };

  const advance = (minutes: number): void => {
    recent = [];
    if (!(minutes > 0)) return;
    const end = time + minutes;
    for (;;) {
      const tComplete = completions.peekTime();
      // Completions win ties so a freed agent can take a ticket arriving at the same instant.
      const isCompletion = tComplete <= nextArrival;
      const t = isCompletion ? tComplete : nextArrival;
      if (t > end) break;
      busyIntegral += busy * (t - time);
      time = t;
      if (isCompletion) {
        handleCompletion(t);
      } else {
        handleArrival(t);
        nextArrival = t + drawInterarrival();
      }
    }
    busyIntegral += busy * (end - time);
    time = end;
  };

  const stats = (): Stats => ({
    arrived,
    completed: completedCount,
    meanWait: waits.count > 0 ? waits.sum / waits.count : 0,
    p90Wait: waits.quantile(0.9),
    slaBreachRate: waits.count > 0 ? waits.breaches / waits.count : 0,
    utilization: time > 0 && c > 0 ? busyIntegral / (c * time) : 0,
    queueLength: urgentQueue.length + normalQueue.length,
    maxQueue,
  });

  const snapshot = (): Snapshot => ({
    time,
    queue: urgentQueue.toArray().concat(normalQueue.toArray()),
    agents: agents.slice(),
    stats: stats(),
  });

  return {
    config,
    advance,
    snapshot,
    recentlyCompleted: () => recent,
  };
};
