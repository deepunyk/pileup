import { PRESETS, type Preset } from './presets';

export function Presets({ active, onPick }: { active: string | null; onPick: (p: Preset) => void }) {
  const current = PRESETS.find((p) => p.id === active);
  return (
    <section className="presets" aria-label="Scenarios">
      <div className="preset-buttons">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className={`preset ${p.id === active ? 'on' : ''}`} aria-pressed={p.id === active} onClick={() => onPick(p)}>
            {p.label}
          </button>
        ))}
      </div>
      <p className="preset-caption">{current ? current.caption : 'Custom settings. Pick a scenario above to reset to a story.'}</p>
    </section>
  );
}
