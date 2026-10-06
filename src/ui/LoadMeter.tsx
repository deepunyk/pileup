import { loadLevel } from './model';

const NOTE = {
  ok: 'Comfortable. Agents have slack to absorb bursts.',
  warn: 'Getting busy. Waits start to rise faster than load.',
  hot: 'Hot. Small changes in load now cause large changes in wait.',
  over: 'Overloaded: the queue will grow forever.',
};

/** Offered load per agent, the number that decides everything else. */
export function LoadMeter({ rho }: { rho: number }) {
  const level = loadLevel(rho);
  const pct = Math.round(rho * 100);
  return (
    <div className={`load load-${level}`}>
      <div className="load-num">
        <span className="load-value">{pct}%</span>
        <span className="load-label">utilization</span>
      </div>
      <div className="load-body">
        <div className="load-bar" aria-hidden>
          <div className="load-fill" style={{ width: `${Math.min(100, pct)}%` }} />
          <div className="load-tick" style={{ left: '85%' }} />
        </div>
        <p className="load-note">{NOTE[level]}</p>
        <p className="load-formula">arrivals × handle time ÷ (60 × agents)</p>
      </div>
    </div>
  );
}
