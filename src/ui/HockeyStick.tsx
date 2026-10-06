import { erlangC } from '../engine';
import { fmtMinutes } from './format';
import { useWidth } from './useWidth';

const X0 = 0.5;
const X1 = 0.99;
const M = { l: 48, r: 16, t: 20, b: 34 };

interface Props {
  agents: number;
  handleMinutes: number;
  slaMinutes: number;
  rho: number;
}

/** A round tick step so that about four steps cover v. */
function niceStep(v: number) {
  const raw = v / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const k of [1, 2, 5, 10]) if (k * p >= raw) return k * p;
  return 10 * p;
}

/** Erlang C mean wait against utilization for the current team. The hero chart. */
export function HockeyStick({ agents, handleMinutes, slaMinutes, rho }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const h = width < 500 ? 240 : 320;
  const wait = (u: number) =>
    erlangC({ arrivalsPerHour: (u * agents * 60) / handleMinutes, agents, slaMinutes, meanServiceMinutes: handleMinutes }).meanWait;

  const curve: [number, number][] = [];
  for (let u = X0; u <= X1 + 1e-9; u += 0.0025) curve.push([u, wait(u)]);

  const step = niceStep(Math.max(wait(0.96), slaMinutes * 1.2, 1));
  const yMax = step * Math.ceil(Math.max(wait(0.96), slaMinutes * 1.2, 1) / step);
  const iw = width - M.l - M.r;
  const ih = h - M.t - M.b;
  const sx = (u: number) => M.l + ((u - X0) / (X1 - X0)) * iw;
  const sy = (w: number) => M.t + (1 - Math.min(w, yMax * 1.5) / yMax) * ih;
  const path = curve.map(([u, w], i) => `${i ? 'L' : 'M'}${sx(u).toFixed(1)},${sy(w).toFixed(1)}`).join('');

  const over = rho >= 1;
  const below = rho < X0;
  const mu = Math.min(Math.max(rho, X0), X1);
  const mw = wait(mu);
  const mx = sx(mu);
  const my = over || mw > yMax ? M.t : sy(mw);
  const youLabel = over ? 'You: overloaded, wait grows without limit' : below ? `You: ${Math.round(rho * 100)}%, off the left edge` : `You: ${fmtMinutes(wait(rho))} avg wait`;
  const labelRight = mx > M.l + iw * 0.6;

  const yTicks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);
  const xTicks = [0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95, 0.99];

  return (
    <div ref={ref} className="hockey">
      <svg width={width} height={h} role="img" aria-label={`Average wait versus utilization for ${agents} agents. ${youLabel}.`}>
        <defs>
          <clipPath id="hs-clip">
            <rect x={M.l} y={M.t - 2} width={iw + 2} height={ih + 2} />
          </clipPath>
          <linearGradient id="hs-zone" x1="0" x2="1">
            <stop offset="0" stopColor="var(--hot)" stopOpacity="0.02" />
            <stop offset="1" stopColor="var(--bad)" stopOpacity="0.16" />
          </linearGradient>
        </defs>
        <rect x={sx(0.85)} y={M.t} width={sx(X1) - sx(0.85)} height={ih} fill="url(#hs-zone)" />
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={M.l + iw} y1={sy(v)} y2={sy(v)} className="grid" />
            <text x={M.l - 8} y={sy(v) + 4} textAnchor="end" className="tick">
              {v < 120 ? `${+v.toFixed(1)}m` : `${+(v / 60).toFixed(1)}h`}
            </text>
          </g>
        ))}
        {xTicks.filter((u) => width >= 500 || u !== 0.95).map((u) => (
          <text key={u} x={sx(u)} y={h - M.b + 18} textAnchor="middle" className={u === 0.85 ? 'tick tick-strong' : 'tick'}>
            {Math.round(u * 100)}%
          </text>
        ))}
        <line x1={sx(0.85)} x2={sx(0.85)} y1={M.t} y2={M.t + ih} className="guide" />
        {slaMinutes <= yMax && (
          <g>
            <line x1={M.l} x2={M.l + iw} y1={sy(slaMinutes)} y2={sy(slaMinutes)} className="sla" />
            <text x={M.l + 6} y={sy(slaMinutes) - 6} className="sla-label">
              SLA {slaMinutes} min
            </text>
          </g>
        )}
        <path d={path} className="curve" clipPath="url(#hs-clip)" />
        <line x1={mx} x2={mx} y1={my} y2={M.t + ih} className="you-line" />
        <circle cx={mx} cy={my} r={6} className={over ? 'you over' : 'you'} />
        <text x={labelRight ? mx - 10 : mx + 10} y={Math.max(M.t + 12, my - 10)} textAnchor={labelRight ? 'end' : 'start'} className="you-label">
          {youLabel}
        </text>
        <text x={M.l + iw} y={h - 4} textAnchor="end" className="axis-title">
          utilization
        </text>
      </svg>
    </div>
  );
}
