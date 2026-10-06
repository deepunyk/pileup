import { createSimulation, type Config, type Simulation, type Snapshot, type Ticket } from '../engine';

/** Sim minutes between queue-length samples, and how many samples the rolling chart keeps (24 sim-hours). */
export const HISTORY_STEP = 5;
export const HISTORY_LEN = 288;
/** Stop advancing past this queue length so a runaway overload cannot freeze the tab. */
export const QUEUE_LIMIT = 50_000;

export interface Frame {
  snap: Snapshot;
  /** Tickets finished since the previous frame. */
  completed: Ticket[];
  now: number; // performance.now()
}

type Drawer = (f: Frame) => void;

/** Owns the Simulation and advances it once per animation frame. Framework-free. */
export class Runner {
  sim!: Simulation;
  snap!: Snapshot;
  history: number[] = [];
  /** Sim minutes advanced per 1/60 s of wall time. */
  speed = 2;
  paused = false;
  halted = false;
  private nextSample = 0;
  private drawers = new Set<Drawer>();

  constructor(config: Config) {
    this.reset(config);
  }

  reset(config: Config) {
    this.sim = createSimulation(config);
    this.snap = this.sim.snapshot();
    this.history = [];
    this.nextSample = 0;
    this.halted = false;
  }

  setPlayback(speed: number, paused: boolean) {
    this.speed = speed;
    this.paused = paused;
  }

  onFrame(d: Drawer) {
    this.drawers.add(d);
    return () => void this.drawers.delete(d);
  }

  step(dtMs: number, now: number) {
    let completed: Ticket[] = [];
    if (!this.paused && !this.halted) {
      const minutes = (this.speed * Math.min(dtMs, 50)) / (1000 / 60);
      this.sim.advance(minutes);
      completed = this.sim.recentlyCompleted();
      this.snap = this.sim.snapshot();
      const q = this.snap.stats.queueLength;
      while (this.nextSample <= this.snap.time) {
        this.history.push(q);
        this.nextSample += HISTORY_STEP;
      }
      if (this.history.length > HISTORY_LEN) this.history.splice(0, this.history.length - HISTORY_LEN);
      if (q >= QUEUE_LIMIT) this.halted = true;
    }
    const frame = { snap: this.snap, completed, now };
    for (const d of this.drawers) d(frame);
  }
}
