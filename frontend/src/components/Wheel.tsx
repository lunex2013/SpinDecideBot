import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { targetRotation, sectorAtPointer, type Player, type Spin } from '@spin-bot/shared';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/telegram';

export const WHEEL_COLORS = [
  ['#8e9878', '#6b7459'],
  ['#c2ad82', '#957f57'],
  ['#5f6754', '#454c3c'],
  ['#ad9f86', '#807460'],
  ['#7b876c', '#59644d'],
  ['#cdbd98', '#a08e6a'],
  ['#6c6a5b', '#4d4c40'],
  ['#9f9474', '#766c52'],
  ['#87907c', '#626a59'],
  ['#b59c80', '#87705a'],
];

export function colorIndex(i: number, count: number) {
  const n = WHEEL_COLORS.length;
  let c = i % n;
  // avoid two equal neighbours where the wheel wraps around
  if (count > 1 && i === count - 1 && c === 0) c = (c + 2) % n;
  return c;
}

interface Props {
  players: Player[]; // active players, in wheel order
  spin: Spin | null;
  spinning: boolean;
  highlightId: number | null;
  canSpin: boolean;
  durationMs: number;
  spinLabel: string;
  onSpin(): void;
  onSpinEnd(spinId: number): void;
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);

function polar(r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)] as const;
}

function sectorPath(i: number, count: number, r: number) {
  if (count === 1) return `M 0 ${-r} A ${r} ${r} 0 1 1 -0.01 ${-r} Z`;
  const s = 360 / count;
  const [x0, y0] = polar(r, i * s);
  const [x1, y1] = polar(r, (i + 1) * s);
  const large = s > 180 ? 1 : 0;
  return `M 0 0 L ${x0.toFixed(3)} ${y0.toFixed(3)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(3)} ${y1.toFixed(3)} Z`;
}

function shorten(name: string, max: number) {
  return name.length > max ? name.slice(0, max - 1) + '…' : name;
}

/**
 * The spinning wheel. Geometry is shared with the engine (targetRotation / sectorAtPointer),
 * so the sector that ends under the pointer is always exactly the player the engine picked.
 */
export function Wheel({ players, spin, spinning, highlightId, canSpin, durationMs, spinLabel, onSpin, onSpinEnd }: Props) {
  const rotRef = useRef(0);
  const gRef = useRef<SVGGElement>(null);
  const animatedId = useRef<number | null>(null);
  const raf = useRef<number>();
  const mounted = useRef(false);
  const count = players.length;
  const onEndRef = useRef(onSpinEnd);
  onEndRef.current = onSpinEnd;

  const apply = (deg: number) => {
    rotRef.current = deg;
    if (gRef.current) gRef.current.setAttribute('transform', `rotate(${deg.toFixed(3)})`);
  };

  // On first mount, show the wheel pointing at the last result (e.g. after reopening the app).
  useLayoutEffect(() => {
    if (mounted.current) return;
    mounted.current = true;
    if (spin && !spinning) {
      const idx = players.findIndex((p) => p.id === spin.targetId);
      if (idx >= 0) apply(targetRotation(0, idx, count, 0, spin.jitter));
      animatedId.current = spin.id;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!spinning || !spin || animatedId.current === spin.id) return;
    const idx = players.findIndex((p) => p.id === spin.targetId);
    if (idx < 0) return;
    animatedId.current = spin.id;
    const from = rotRef.current;
    const to = targetRotation(from, idx, count, spin.turns, spin.jitter);
    const start = performance.now();
    let lastSector = sectorAtPointer(from, count);
    let lastTick = 0;
    sfx.spinStart();
    haptics.impact('medium');

    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const deg = from + (to - from) * easeOut(t);
      apply(deg);
      const sec = sectorAtPointer(deg, count);
      if (sec !== lastSector) {
        lastSector = sec;
        if (now - lastTick > 45) {
          lastTick = now;
          sfx.tick();
          haptics.select();
        }
      }
      if (t < 1) raf.current = requestAnimationFrame(frame);
      else {
        apply(to);
        haptics.impact('heavy');
        onEndRef.current(spin.id);
      }
    };
    raf.current = requestAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinning, spin?.id]);

  useEffect(() => () => cancelAnimationFrame(raf.current!), []);

  const font = useMemo(() => {
    if (count <= 4) return 11;
    if (count <= 8) return 9.5;
    if (count <= 12) return 8;
    if (count <= 18) return 6.5;
    return 5.5;
  }, [count]);
  const maxChars = count <= 6 ? 12 : count <= 12 ? 10 : 8;
  const s = 360 / Math.max(1, count);

  return (
    <div className={`wheel-wrap ${spinning ? 'is-spinning' : ''} ${highlightId ? 'has-highlight' : ''}`}>
      <div className="wheel-glow" />
      <svg className="wheel" viewBox="-110 -110 220 220" aria-hidden="true">
        <defs>
          {WHEEL_COLORS.map(([a, b], i) => (
            <radialGradient key={i} id={`wg${i}`} cx="0" cy="0" r="100" gradientUnits="userSpaceOnUse">
              <stop offset="0.25" stopColor={b} />
              <stop offset="1" stopColor={a} />
            </radialGradient>
          ))}
          <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f3ead2" />
            <stop offset="0.5" stopColor="#a8987a" />
            <stop offset="1" stopColor="#e2d4b2" />
          </linearGradient>
          <filter id="pglow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <circle r="106" fill="url(#rim)" />
        <circle r="101" fill="#2a2c25" />

        <g ref={gRef} className="wheel-rotor">
          {players.map((p, i) => {
            const mid = i * s + s / 2;
            const hl = highlightId === p.id;
            return (
              <g key={p.id} className={`sector ${hl ? 'hl' : ''}`}>
                <path d={sectorPath(i, count, 100)} fill={`url(#wg${colorIndex(i, count)})`} stroke="#2a2c25" strokeWidth="0.8" />
                <g transform={`rotate(${mid - 90})`}>
                  <text
                    x="90"
                    y="0"
                    textAnchor="end"
                    dominantBaseline="central"
                    fontSize={font}
                    className="sector-text"
                  >
                    {shorten(p.name, maxChars)}
                  </text>
                </g>
              </g>
            );
          })}
          {count === 0 && <circle r="100" fill="#3a3c33" />}
        </g>

        {/* rim lights */}
        {Array.from({ length: 24 }, (_, i) => {
          const [x, y] = polar(103.5, i * 15);
          return <circle key={i} cx={x} cy={y} r="1.6" className={`bulb ${i % 2 ? 'odd' : ''}`} />;
        })}

        {/* pointer */}
        <g filter="url(#pglow)" className="pointer">
          <path d="M -9 -112 L 9 -112 L 0 -88 Z" fill="#f6f0e2" stroke="#b9a479" strokeWidth="1.6" strokeLinejoin="round" />
        </g>
      </svg>

      <button
        type="button"
        className="spin-btn"
        disabled={!canSpin}
        onClick={() => {
          sfx.unlock();
          onSpin();
        }}
      >
        <span>{spinLabel}</span>
      </button>
    </div>
  );
}
