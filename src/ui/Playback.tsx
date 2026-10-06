import { fmtClock } from './format';

const SPEEDS = [0.25, 0.5, 1, 2, 5, 15, 30, 60, 120];

interface Props {
  time: number;
  paused: boolean;
  speed: number;
  onPause: () => void;
  onReset: () => void;
  onSpeed: (s: number) => void;
}

export function Playback({ time, paused, speed, onPause, onReset, onSpeed }: Props) {
  return (
    <div className="playback">
      <div className="clock" aria-live="off">
        {fmtClock(time)}
      </div>
      <div className="playback-buttons">
        <button type="button" onClick={onPause} className="btn">
          {paused ? 'Play' : 'Pause'}
        </button>
        <button type="button" onClick={onReset} className="btn">
          Reset
        </button>
      </div>
      <label className="speed">
        <span>Speed</span>
        <select value={speed} onChange={(e) => onSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s} sim-min / frame
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
