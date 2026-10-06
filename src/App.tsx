import { useMemo, useState } from 'react';
import './App.css';
import { Controls } from './ui/Controls';
import { Floor } from './ui/Floor';
import { HockeyStick } from './ui/HockeyStick';
import { LoadMeter } from './ui/LoadMeter';
import { Playback } from './ui/Playback';
import { Presets } from './ui/Presets';
import { QueueChart } from './ui/QueueChart';
import { Stats } from './ui/Stats';
import { toConfig, utilizationOf, type Settings } from './ui/model';
import { DEFAULT_PRESET, type Preset } from './ui/presets';
import { useRunner } from './ui/useRunner';

const SEED = 42;

export default function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_PRESET.settings);
  const [preset, setPreset] = useState<string | null>(DEFAULT_PRESET.id);
  const [speed, setSpeed] = useState(0.5);
  const [paused, setPaused] = useState(false);
  const config = useMemo(() => toConfig(settings, SEED), [settings]);
  const { runner, view, reset } = useRunner(config, speed, paused);
  const rho = utilizationOf(settings);

  const pick = (p: Preset) => {
    setSettings(p.settings);
    setPreset(p.id);
    setPaused(false);
  };
  const edit = (s: Settings) => {
    setSettings(s);
    setPreset(null);
  };

  return (
    <div className="page">
      <header className="masthead">
        <h1>Pileup</h1>
        <p className="pitch">Why your support queue explodes at 85%.</p>
        <p className="lede">
          Tickets arrive at random, agents answer them. Push the team's utilization toward 100% and the wait does not
          grow steadily: it bends upward and then goes vertical. This simulates a queue so you can watch it happen.
        </p>
      </header>

      <Presets active={preset} onPick={pick} />

      <div className="grid-main">
        <section className="card floor-card" aria-label="Live floor">
          <Playback
            time={view.time}
            paused={paused}
            speed={speed}
            onPause={() => setPaused((p) => !p)}
            onReset={reset}
            onSpeed={setSpeed}
          />
          <Floor runner={runner} />
          <div className="legend">
            <span><i className="sw sw-normal" />ticket</span>
            <span><i className="sw sw-urgent" />urgent (jumps the queue)</span>
            <span><i className="sw sw-breach" />waiting past SLA</span>
            <span><i className="sw sw-ring" />handle progress</span>
          </div>
          {view.halted && <p className="halted">Stopped at 50,000 waiting tickets. Lower the load or add agents.</p>}
          <QueueChart history={view.history} slaBreaching={rho >= 1} />
        </section>

        <aside className="card controls-card" aria-label="Controls">
          <LoadMeter rho={rho} />
          <Controls settings={settings} onChange={edit} />
        </aside>
      </div>

      <div className="grid-bottom">
        <section className="card hero-card" aria-labelledby="hs-title">
          <h2 id="hs-title">The hockey stick</h2>
          <p className="card-sub">
            Average wait for {settings.agents} {settings.agents === 1 ? 'agent' : 'agents'} at {settings.handleMinutes} min per
            ticket, from Erlang C. Each step right adds the same amount of work; the wait does not grow the same way.
          </p>
          <HockeyStick agents={settings.agents} handleMinutes={settings.handleMinutes} slaMinutes={settings.slaMinutes} rho={rho} />
        </section>

        <section className="card stats-card" aria-labelledby="stats-title">
          <h2 id="stats-title">Numbers</h2>
          <Stats stats={view.stats} history={view.history} settings={settings} />
        </section>
      </div>

      <footer className="footer">
        <a href="https://github.com/deepunyk/pileup">Source on GitHub</a>
        <span aria-hidden>·</span>
        <a href="https://www.deepaknayak.online/blog/pileup-support-queues">The write-up</a>
      </footer>
    </div>
  );
}
