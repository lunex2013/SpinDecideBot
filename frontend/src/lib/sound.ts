// Tiny WebAudio synthesizer: no audio files needed, works offline.
let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(v: boolean) {
  enabled = v;
}

function ac(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.15, slideTo?: number) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  /** Unlock audio on the first user gesture (iOS). */
  unlock() {
    ac();
  },
  click() {
    tone(660, 0, 0.06, 'triangle', 0.08);
  },
  tick() {
    tone(1400, 0, 0.03, 'square', 0.035);
  },
  spinStart() {
    tone(220, 0, 0.35, 'sawtooth', 0.05, 660);
  },
  select() {
    tone(523, 0, 0.12, 'triangle', 0.12);
    tone(784, 0.1, 0.2, 'triangle', 0.12);
  },
  eliminate() {
    tone(440, 0, 0.18, 'sawtooth', 0.08, 300);
    tone(300, 0.18, 0.3, 'sawtooth', 0.08, 120);
  },
  win() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.25, 'triangle', 0.13));
  },
  pop() {
    tone(880, 0, 0.08, 'sine', 0.1, 1320);
  },
  error() {
    tone(200, 0, 0.15, 'square', 0.05);
  },
};
