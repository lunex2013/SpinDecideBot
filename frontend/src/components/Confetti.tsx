import { useEffect, useRef } from 'react';

const COLORS = ['#f4eedf', '#d4b97f', '#e8d9b0', '#9aa58a', '#c2ad82', '#ffffff', '#b59c80', '#7b876c'];

interface Piece {
  x: number; y: number; vx: number; vy: number; r: number; rot: number; vr: number; color: string; shape: 0 | 1 | 2; life: number;
}

/** Lightweight canvas confetti (no dependencies). Re-fires whenever `fireKey` changes. */
export function Confetti({ fireKey, duration = 4500 }: { fireKey: number | string; duration?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
    };
    resize();
    window.addEventListener('resize', resize);
    const W = () => canvas.width / dpr;
    const H = () => canvas.height / dpr;

    const pieces: Piece[] = [];
    const burst = (x: number, y: number, n: number, spread: number) => {
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * spread;
        const sp = 6 + Math.random() * 9;
        pieces.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 4 + Math.random() * 5, rot: Math.random() * 6,
          vr: (Math.random() - 0.5) * 0.4, color: COLORS[(Math.random() * COLORS.length) | 0],
          shape: ((Math.random() * 3) | 0) as 0 | 1 | 2, life: 1,
        });
      }
    };
    burst(W() * 0.15, H() * 0.85, 90, 1.2);
    burst(W() * 0.85, H() * 0.85, 90, 1.2);
    const t2 = window.setTimeout(() => burst(W() * 0.5, H() * 0.6, 120, 2.4), 350);
    const rain = window.setInterval(() => {
      for (let i = 0; i < 6; i++) {
        pieces.push({
          x: Math.random() * W(), y: -10, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 2, r: 3 + Math.random() * 4,
          rot: 0, vr: (Math.random() - 0.5) * 0.3, color: COLORS[(Math.random() * COLORS.length) | 0], shape: 1, life: 1,
        });
      }
    }, 80);
    const stopRain = window.setTimeout(() => window.clearInterval(rain), duration - 1500);

    let raf = 0;
    const start = performance.now();
    const loop = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W(), H());
      for (const p of pieces) {
        p.vy += 0.22;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        if (now - start > duration - 800) p.life -= 0.03;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 0) {
          ctx.beginPath();
          ctx.arc(0, 0, p.r / 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 1) {
          ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
        } else {
          ctx.beginPath();
          ctx.moveTo(0, -p.r / 2);
          ctx.lineTo(p.r / 2, p.r / 2);
          ctx.lineTo(-p.r / 2, p.r / 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (now - start < duration) raf = requestAnimationFrame(loop);
      else ctx.clearRect(0, 0, W(), H());
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t2);
      window.clearTimeout(stopRain);
      window.clearInterval(rain);
      window.removeEventListener('resize', resize);
    };
  }, [fireKey, duration]);

  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}
