import type { ReactNode } from 'react';
import type { DistKind, Settings } from './model';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display: ReactNode;
  onChange: (v: number) => void;
}

function Slider({ label, value, min, max, step = 1, display, onChange }: SliderProps) {
  return (
    <label className="field">
      <span className="field-head">
        <span>{label}</span>
        <output>{display}</output>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

interface Option<T extends string> {
  value: T;
  label: string;
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Option<T>[]; onChange: (v: T) => void }) {
  return (
    <div className="field" role="radiogroup" aria-label={label}>
      <span className="field-head">
        <span>{label}</span>
      </span>
      <div className="segmented">
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const DISTS: Option<DistKind>[] = [
  { value: 'exponential', label: 'Exponential' },
  { value: 'lognormal', label: 'Long tail' },
  { value: 'fixed', label: 'Fixed' },
];

const PATTERNS: Option<Settings['pattern']>[] = [
  { value: 'flat', label: 'Flat' },
  { value: 'workday', label: 'Workday' },
];

export function Controls({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const set = <K extends keyof Settings>(k: K) => (v: Settings[K]) => onChange({ ...settings, [k]: v });
  return (
    <div className="controls">
      <Slider label="Arrivals per hour" value={settings.arrivalsPerHour} min={1} max={400} display={settings.arrivalsPerHour} onChange={set('arrivalsPerHour')} />
      <Slider label="Agents" value={settings.agents} min={1} max={30} display={settings.agents} onChange={set('agents')} />
      <Slider label="Mean handle time" value={settings.handleMinutes} min={1} max={90} display={`${settings.handleMinutes} min`} onChange={set('handleMinutes')} />
      <Segmented label="Handle time spread" value={settings.dist} options={DISTS} onChange={set('dist')} />
      <Slider label="Urgent tickets" value={Math.round(settings.urgentShare * 100)} min={0} max={50} display={`${Math.round(settings.urgentShare * 100)}%`} onChange={(v) => set('urgentShare')(v / 100)} />
      <Slider label="SLA (first response)" value={settings.slaMinutes} min={5} max={240} step={5} display={`${settings.slaMinutes} min`} onChange={set('slaMinutes')} />
      <Segmented label="Arrival pattern" value={settings.pattern} options={PATTERNS} onChange={set('pattern')} />
      <p className="hint">
        {settings.dist === 'lognormal' && 'Long tail: lognormal, coefficient of variation 2. Most tickets are quick, a few take hours. '}
        {settings.pattern === 'workday' && 'Workday: quiet nights, a late-morning peak, same daily average.'}
      </p>
    </div>
  );
}
