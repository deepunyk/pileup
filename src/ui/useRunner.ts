import { useEffect, useRef, useState } from 'react';
import type { Config, Stats } from '../engine';
import { Runner } from './runner';

export interface RunnerView {
  time: number;
  stats: Stats;
  history: number[];
  halted: boolean;
}

const UI_INTERVAL_MS = 125;

const viewOf = (r: Runner): RunnerView => ({
  time: r.snap.time,
  stats: r.snap.stats,
  history: r.history.slice(),
  halted: r.halted,
});

/** Runs the simulation on requestAnimationFrame and publishes a throttled view for React. */
export function useRunner(config: Config, speed: number, paused: boolean) {
  const [runner] = useState(() => new Runner(config));
  const [view, setView] = useState<RunnerView>(() => viewOf(runner));

  const configRef = useRef(config);
  useEffect(() => {
    if (configRef.current === config) return;
    configRef.current = config;
    runner.reset(config);
    setView(viewOf(runner));
  }, [config, runner]);

  useEffect(() => {
    runner.setPlayback(speed, paused);
  }, [runner, speed, paused]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    const tick = (now: number) => {
      runner.step(now - last, now);
      last = now;
      if (now - lastUi >= UI_INTERVAL_MS) {
        lastUi = now;
        setView(viewOf(runner));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [runner]);

  const reset = () => {
    runner.reset(configRef.current);
    setView(viewOf(runner));
  };

  return { runner, view, reset };
}
