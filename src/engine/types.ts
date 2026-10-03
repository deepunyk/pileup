// Shared contract between the simulation engine (src/engine) and the UI (src/ui).
// Engine code must not import anything from React or the DOM.

/** How long a ticket takes to handle, in minutes. */
export type ServiceDist =
  | { kind: 'exponential'; mean: number }
  // Lognormal with the given mean and coefficient of variation (stddev/mean). Real support work is long-tailed.
  | { kind: 'lognormal'; mean: number; cv: number }
  | { kind: 'fixed'; mean: number };

export interface Config {
  /** Tickets arriving per hour (Poisson arrivals). */
  arrivalsPerHour: number;
  /** Number of agents answering tickets in parallel. */
  agents: number;
  service: ServiceDist;
  /** Fraction (0..1) of tickets that are urgent. Urgent tickets jump the queue (non-preemptive priority). */
  urgentShare: number;
  /** First-response SLA target in minutes: a ticket breaches if it waits longer than this before an agent picks it up. */
  slaMinutes: number;
  /**
   * Arrival pattern. 'flat' = constant rate. 'workday' = rate follows a daily curve (quiet nights, peak late morning)
   * whose 24h average equals arrivalsPerHour.
   */
  pattern: 'flat' | 'workday';
  seed: number;
}

export type TicketState = 'waiting' | 'in-service' | 'done';

export interface Ticket {
  id: number;
  urgent: boolean;
  arrivedAt: number; // sim minutes
  startedAt?: number;
  finishedAt?: number;
  agent?: number; // index of the agent handling it
  serviceTime: number; // minutes, drawn at arrival
}

export interface Snapshot {
  time: number; // sim minutes since start
  /** Tickets currently waiting, in queue order (urgent first, then FIFO). */
  queue: Ticket[];
  /** One entry per agent: the ticket being handled, or null if idle. */
  agents: (Ticket | null)[];
  stats: Stats;
}

export interface Stats {
  arrived: number;
  completed: number;
  /** Mean wait (arrival -> service start) of tickets that have started, minutes. */
  meanWait: number;
  /** 90th percentile wait of started tickets, minutes. */
  p90Wait: number;
  /** Share (0..1) of started tickets that waited longer than slaMinutes. */
  slaBreachRate: number;
  /** Time-averaged agent utilization (0..1) so far. */
  utilization: number;
  /** Current queue length. */
  queueLength: number;
  /** Max queue length seen. */
  maxQueue: number;
}

/** A stepping simulation. Deterministic for a given Config (seeded RNG). */
export interface Simulation {
  readonly config: Config;
  /** Advance the simulation by `minutes` of simulated time, processing all events in that window. */
  advance(minutes: number): void;
  snapshot(): Snapshot;
  /** Tickets that finished during the last advance() call (for animations). */
  recentlyCompleted(): Ticket[];
}

export type CreateSimulation = (config: Config) => Simulation;

/** Closed-form M/M/c results (Erlang C). Valid for exponential service and flat arrivals. */
export interface Theory {
  /** Offered load per agent, rho = lambda / (c * mu). */
  utilization: number;
  /** Probability an arriving ticket has to wait at all. NaN when rho >= 1. */
  probWait: number;
  /** Expected wait in queue, minutes. Infinity when rho >= 1. */
  meanWait: number;
  /** P(wait > slaMinutes). 1 when rho >= 1. */
  slaBreachProb: number;
  stable: boolean;
}

export type ErlangC = (config: Pick<Config, 'arrivalsPerHour' | 'agents' | 'slaMinutes'> & { meanServiceMinutes: number }) => Theory;
