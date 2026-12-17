// Small input-validation helpers (no external deps).
export const LANGUAGES = ['ru', 'en', 'uz'];

export const DEFAULT_SETTINGS = Object.freeze({
  language: null,
  sound: true,
  animations: true,
  confetti: true,
  haptics: true,
  spinSpeed: 'normal', // 'fast' | 'normal' | 'slow'
});

export function sanitizeSettings(input, base = DEFAULT_SETTINGS) {
  const out = { ...DEFAULT_SETTINGS, ...base };
  if (!input || typeof input !== 'object') return out;
  if (input.language === null || LANGUAGES.includes(input.language)) out.language = input.language;
  for (const k of ['sound', 'animations', 'confetti', 'haptics']) {
    if (typeof input[k] === 'boolean') out[k] = input[k];
  }
  if (['fast', 'normal', 'slow'].includes(input.spinSpeed)) out.spinSpeed = input.spinSpeed;
  return out;
}

export function cleanText(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
