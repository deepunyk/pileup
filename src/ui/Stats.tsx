import type { Stats as SimStats } from '../engine';
import { fmtInt, fmtMinutes, fmtPct } from './format';
import { theoryApplies, theoryFor, theoryP90, type Settings } from './model';

const fmtQ = (v: number) => (v >= 100 ? fmtInt(v) : v.toFixed(1));

interface Row {
  label: string;
  sim: string;
  theory: string;
}

export function Stats({ stats, history, settings }: { stats: SimStats; history: number[]; settings: Settings }) {
  const applies = theoryApplies(settings);
  const th = theoryFor(settings);
  const lq = th.stable ? (settings.arrivalsPerHour / 60) * th.meanWait : Infinity;
  const avgQueue = history.length ? history.reduce((a, b) => a + b, 0) / history.length : 0;
  const started = stats.arrived - stats.queueLength;
  const rows: Row[] = [
    { label: 'Avg queue, 24h', sim: fmtQ(avgQueue), theory: th.stable ? fmtQ(lq) : '∞' },
    { label: 'Mean wait', sim: fmtMinutes(stats.meanWait), theory: fmtMinutes(th.meanWait) },
    { label: 'p90 wait', sim: fmtMinutes(stats.p90Wait), theory: fmtMinutes(theoryP90(settings, th)) },
    { label: `Over ${settings.slaMinutes} min SLA`, sim: fmtPct(stats.slaBreachRate, 1), theory: fmtPct(th.slaBreachProb, 1) },
    { label: 'Utilization', sim: fmtPct(stats.utilization), theory: fmtPct(th.utilization) },
  ];
  return (
    <div className="stats">
      <table>
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col">Simulated</th>
            {applies && <th scope="col">Theory, M/M/c</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>{r.sim}</td>
              {applies && <td className="theory">{r.theory}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="stats-foot">
        {fmtInt(stats.arrived)} arrived, {fmtInt(Math.max(0, started))} picked up, longest queue {fmtInt(stats.maxQueue)}.{' '}
        {applies
          ? 'Simulated numbers are averages since the start, so give them a sim-day or two to settle.'
          : 'Theory assumes exponential handle times and steady arrivals, so it is hidden for these settings.'}
      </p>
    </div>
  );
}
