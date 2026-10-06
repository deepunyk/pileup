import { HISTORY_LEN, HISTORY_STEP } from './runner';
import { fmtInt } from './format';

const W = 600;
const H = 120;
const PAD_T = 8;
const PAD_B = 18;

/** Rolling sparkline of queue length over the last 24 sim-hours. */
export function QueueChart({ history, slaBreaching }: { history: number[]; slaBreaching: boolean }) {
  const max = Math.max(5, ...history);
  const x = (i: number) => (i / (HISTORY_LEN - 1)) * W;
  const y = (v: number) => PAD_T + (1 - v / max) * (H - PAD_T - PAD_B);
  const offset = HISTORY_LEN - history.length;
  const pts = history.map((v, i) => `${x(i + offset).toFixed(1)},${y(v).toFixed(1)}`);
  const line = pts.length ? `M${pts.join('L')}` : '';
  const area = pts.length ? `${line}L${x(HISTORY_LEN - 1)},${H - PAD_B}L${x(offset)},${H - PAD_B}Z` : '';
  const hours = (HISTORY_LEN * HISTORY_STEP) / 60;
  const cls = slaBreaching ? 'spark spark-bad' : 'spark';
  return (
    <figure className="queue-chart">
      <figcaption>
        <span>Queue length, last {hours} sim-hours</span>
        <span className="muted">peak {fmtInt(history.length ? Math.max(...history) : 0)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cls} role="img" aria-label="Queue length over time">
        <line x1={0} x2={W} y1={H - PAD_B} y2={H - PAD_B} className="axis" />
        <line x1={0} x2={W} y1={PAD_T} y2={PAD_T} className="grid" />
        <path d={area} className="spark-area" />
        <path d={line} className="spark-line" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="spark-labels">
        <span>{hours}h ago</span>
        <span>max {fmtInt(max)}</span>
        <span>now</span>
      </div>
    </figure>
  );
}
