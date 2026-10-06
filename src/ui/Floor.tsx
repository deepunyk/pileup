import { useEffect, useRef } from 'react';
import type { Ticket } from '../engine';
import type { Frame, Runner } from './runner';
import { fmtInt } from './format';

const C = {
  desk: '#1b2130',
  deskBusy: '#202a3d',
  deskEdge: '#2c3548',
  label: '#7d879c',
  text: '#c9d1e0',
  normal: '#7aa2f7',
  urgent: '#ff8a3d',
  breach: '#f05a5a',
  ring: '#3a4560',
  done: '#5fd39a',
};

const DOT = 3.2; // queue dot radius
const SP = 9; // queue dot spacing
const MAX_DOTS = 1500;
const MAX_FLIGHTS = 160;
const PAD = 16;

interface Layout {
  w: number;
  h: number;
  wide: boolean;
  desk: number; // desk size
  desks: { x: number; y: number }[];
  deskLabelY: number;
  deskLabelX: number;
  q: { left: number; right: number; top: number; bottom: number; cols: number; rows: number };
}

function layout(w: number, n: number): Layout {
  const wide = w >= 640;
  const desk = 44;
  const cell = desk + 10;
  if (wide) {
    const areaW = Math.min(w * 0.42, 9 * cell);
    const cols = Math.max(1, Math.floor(areaW / cell));
    const rows = Math.ceil(n / cols);
    const h = Math.max(250, rows * cell + 64);
    const x0 = w - PAD - cols * cell + 10;
    const y0 = 44;
    const desks = Array.from({ length: n }, (_, i) => ({ x: x0 + (i % cols) * cell, y: y0 + Math.floor(i / cols) * cell }));
    const q = { left: PAD + 4, right: x0 - 36, top: y0 + desk / 2 + 4, bottom: h - PAD };
    return { w, h, wide, desk, desks, deskLabelX: x0, deskLabelY: 28, q: withGrid(q) };
  }
  const cols = Math.max(1, Math.floor((w - 2 * PAD + 10) / cell));
  const rows = Math.ceil(n / cols);
  const x0 = PAD;
  const y0 = 40;
  const desks = Array.from({ length: n }, (_, i) => ({ x: x0 + (i % cols) * cell, y: y0 + Math.floor(i / cols) * cell }));
  const qTop = y0 + rows * cell + 34;
  const h = qTop + 120;
  const q = { left: PAD + 4, right: w - PAD - 4, top: qTop, bottom: h - PAD };
  return { w, h, wide, desk, desks, deskLabelX: x0, deskLabelY: 26, q: withGrid(q) };
}

function withGrid(q: { left: number; right: number; top: number; bottom: number }) {
  const cols = Math.max(1, Math.floor((q.right - q.left) / SP) + 1);
  const rows = Math.max(1, Math.floor((q.bottom - q.top) / SP) + 1);
  return { ...q, cols, rows };
}

/** Position of the i-th ticket. Slot 0 is the head, next to the desks; the line grows away from them and wraps. */
function slot(l: Layout, i: number) {
  const { q } = l;
  const row = Math.floor(i / q.cols);
  return { x: q.right - (i % q.cols) * SP, y: q.top + row * SP };
}

interface Flight {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  start: number;
  dur: number;
  color: string;
  fade: boolean;
  agent: number; // -1 for completions
}

const ease = (t: number) => 1 - (1 - t) ** 3;

export function Floor({ runner }: { runner: Runner }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext('2d')!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = wrap.clientWidth;
    let l = layout(width, runner.sim.config.agents);
    let dpr = 1;
    let flights: Flight[] = [];
    let prevIds: (number | null)[] = [];
    let prevSim: unknown = null;

    const resize = () => {
      width = wrap.clientWidth;
      l = layout(width, runner.sim.config.agents);
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(l.w * dpr);
      canvas.height = Math.round(l.h * dpr);
      canvas.style.height = `${l.h}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const dot = (x: number, y: number, r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const draw = ({ snap, completed, now }: Frame) => {
      const cfg = runner.sim.config;
      if (prevSim !== runner.sim) {
        // New simulation (reset or config change): relayout and drop in-flight animations.
        prevSim = runner.sim;
        flights = [];
        prevIds = [];
        resize();
      }
      // Flights only make sense when a ticket stays at a desk long enough to see; at high speed they are noise.
      const handleMs = (cfg.service.mean / Math.max(runner.speed, 1e-3)) * (1000 / 60);
      const flightMs = Math.min(220, handleMs * 0.35);
      const animate = !reduced.matches && !runner.paused && flightMs >= 60;
      const deskCenter = (i: number) => ({ x: l.desks[i].x + l.desk / 2, y: l.desks[i].y + l.desk / 2 + 4 });

      // Detect new assignments and completions, and queue up flights.
      if (animate) {
        const head = slot(l, 0);
        snap.agents.forEach((t, i) => {
          if (t && prevIds[i] !== t.id) {
            const to = deskCenter(i);
            const from = t.startedAt! > t.arrivedAt ? head : { x: head.x - 30, y: head.y };
            flights.push({ x0: from.x, y0: from.y, x1: to.x, y1: to.y, start: now, dur: flightMs, color: t.urgent ? C.urgent : C.normal, fade: false, agent: i });
          }
        });
        for (const t of completed.slice(-cfg.agents)) {
          if (t.agent === undefined || t.agent >= l.desks.length) continue;
          const from = deskCenter(t.agent);
          const dx = l.wide ? 26 : 18;
          flights.push({ x0: from.x, y0: from.y, x1: from.x + dx, y1: from.y - 22, start: now, dur: flightMs * 1.5, color: C.done, fade: true, agent: -1 });
        }
        if (flights.length > MAX_FLIGHTS) flights = flights.slice(-MAX_FLIGHTS);
      } else {
        flights = [];
      }
      prevIds = snap.agents.map((t) => (t ? t.id : null));
      flights = flights.filter((f) => now - f.start < f.dur);
      const landing = new Set(flights.filter((f) => f.agent >= 0).map((f) => f.agent));

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, l.w, l.h);
      ctx.font = '600 11px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textBaseline = 'alphabetic';

      // Labels
      const busy = snap.agents.filter(Boolean).length;
      ctx.fillStyle = C.label;
      ctx.textAlign = 'left';
      ctx.fillText(`AGENTS  ${busy}/${cfg.agents} BUSY`, l.deskLabelX, l.deskLabelY);
      const qLen = snap.queue.length;
      const qLabel = `QUEUE  ${fmtInt(qLen)}`;
      if (l.wide) {
        ctx.textAlign = 'right';
        ctx.fillText(qLabel, l.q.right + 4, l.deskLabelY);
      } else {
        ctx.fillText(qLabel, l.q.left - 4, l.q.top - 14);
      }

      // Desks
      for (let i = 0; i < l.desks.length; i++) {
        const { x, y } = l.desks[i];
        const t: Ticket | null = snap.agents[i] ?? null;
        ctx.fillStyle = t ? C.deskBusy : C.desk;
        ctx.strokeStyle = t ? (t.urgent ? C.urgent : C.deskEdge) : C.deskEdge;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x + 0.5, y + 0.5, l.desk - 1, l.desk - 1, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = C.label;
        ctx.textAlign = 'left';
        ctx.font = '500 9px "IBM Plex Mono", ui-monospace, monospace';
        ctx.fillText(String(i + 1), x + 5, y + 12);
        const c = { x: x + l.desk / 2, y: y + l.desk / 2 + 4 };
        if (t && !landing.has(i)) {
          const p = Math.min(1, Math.max(0, (snap.time - t.startedAt!) / Math.max(t.serviceTime, 1e-6)));
          ctx.strokeStyle = C.ring;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(c.x, c.y, 11, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = t.urgent ? C.urgent : C.normal;
          ctx.beginPath();
          ctx.arc(c.x, c.y, 11, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
          ctx.stroke();
          dot(c.x, c.y, 6, t.urgent ? C.urgent : C.normal);
        } else if (!t) {
          ctx.strokeStyle = C.deskEdge;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Queue
      const capacity = Math.min(MAX_DOTS, l.q.cols * l.q.rows);
      const overflow = qLen > capacity ? qLen - (capacity - 1) : 0;
      const shown = overflow ? capacity - 1 : qLen;
      for (let i = 0; i < shown; i++) {
        const t = snap.queue[i];
        const { x, y } = slot(l, i);
        const waited = snap.time - t.arrivedAt;
        if (waited > cfg.slaMinutes) {
          ctx.strokeStyle = C.breach;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(x, y, DOT + 1.2, 0, Math.PI * 2);
          ctx.stroke();
        }
        dot(x, y, DOT, t.urgent ? C.urgent : C.normal);
      }
      if (overflow) {
        const { x, y } = slot(l, capacity - 1);
        const text = `+${fmtInt(overflow)}`;
        ctx.font = '700 12px "IBM Plex Mono", ui-monospace, monospace';
        const tw = ctx.measureText(text).width;
        const bx = Math.max(l.q.left, x - tw - 8);
        const by = Math.min(l.q.bottom - 18, y - 9);
        ctx.fillStyle = 'rgba(14,17,24,0.92)';
        ctx.beginPath();
        ctx.roundRect(bx - 4, by, tw + 12, 20, 6);
        ctx.fill();
        ctx.fillStyle = C.breach;
        ctx.textAlign = 'left';
        ctx.fillText(text, bx + 2, by + 14);
      }
      if (qLen === 0) {
        ctx.fillStyle = C.label;
        ctx.font = '500 12px Inter, system-ui, sans-serif';
        ctx.textAlign = l.wide ? 'right' : 'left';
        const p = slot(l, 0);
        ctx.fillText('No one waiting', l.wide ? p.x - 4 : l.q.left, p.y + 4);
      }

      // Flights
      for (const f of flights) {
        const k = ease(Math.min(1, (now - f.start) / f.dur));
        ctx.globalAlpha = f.fade ? 1 - k : 1;
        dot(f.x0 + (f.x1 - f.x0) * k, f.y0 + (f.y1 - f.y0) * k, f.fade ? 4 : 5, f.color);
      }
      ctx.globalAlpha = 1;
    };

    const off = runner.onFrame(draw);
    return () => {
      off();
      ro.disconnect();
    };
  }, [runner]);

  return (
    <div className="floor" ref={wrapRef}>
      <canvas ref={canvasRef} role="img" aria-label="Live view of agents and the ticket queue" />
    </div>
  );
}
