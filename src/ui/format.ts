const int = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export const fmtInt = (n: number) => int.format(n);

export const fmtPct = (x: number, digits = 0) =>
  Number.isFinite(x) ? `${(x * 100).toFixed(digits)}%` : '–';

/** A duration in minutes, picking a readable unit. */
export function fmtMinutes(m: number): string {
  if (!Number.isFinite(m)) return '∞';
  if (m < 1) return m < 0.05 ? '0 min' : `${m.toFixed(1)} min`;
  if (m < 120) return `${Math.round(m)} min`;
  if (m < 48 * 60) return `${(m / 60).toFixed(1)} h`;
  return `${(m / 1440).toFixed(1)} days`;
}

/** Sim clock: "Day 2 09:15". */
export function fmtClock(t: number): string {
  const day = Math.floor(t / 1440) + 1;
  const mins = Math.floor(t % 1440);
  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  return `Day ${day} ${hh}:${mm}`;
}
