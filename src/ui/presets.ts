import type { Settings } from './model';

export interface Preset {
  id: string;
  label: string;
  caption: string;
  settings: Settings;
}

const base: Settings = {
  arrivalsPerHour: 24,
  agents: 8,
  handleMinutes: 12,
  dist: 'exponential',
  urgentShare: 0.1,
  slaMinutes: 30,
  pattern: 'flat',
};

export const PRESETS: Preset[] = [
  {
    id: 'calm',
    label: 'Calm Tuesday',
    caption: '8 agents at 60% load. Most tickets are picked up straight away and the queue rarely gets past a few.',
    settings: { ...base, arrivalsPerHour: 24 },
  },
  {
    id: 'hot',
    label: 'Running hot',
    caption: 'Same team at 90%. Agents still look only a bit busier, but watch the queue surge and the waits stretch.',
    settings: { ...base, arrivalsPerHour: 36 },
  },
  {
    id: 'sick',
    label: 'One person off sick',
    caption: 'Running hot minus one agent puts load just over 100%. Nothing looks broken at first; the queue just never recovers.',
    settings: { ...base, arrivalsPerHour: 36, agents: 7 },
  },
  {
    id: 'pool',
    label: 'Pool the teams',
    caption: 'Two 8-person teams at 90% merged into one team of 16. Same load per agent, a fraction of the wait.',
    settings: { ...base, arrivalsPerHour: 72, agents: 16 },
  },
  {
    id: 'longtail',
    label: 'Long-tail tickets',
    caption: 'Running hot, but a few tickets take hours. Same average handle time, much longer waits than the M/M/c theory predicts.',
    settings: { ...base, arrivalsPerHour: 36, dist: 'lognormal' },
  },
];

export const DEFAULT_PRESET = PRESETS[1];
