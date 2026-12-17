import { en, type TKey, type Dict } from './en';
import { ru } from './ru';
import { uz } from './uz';
import * as enPrompts from './prompts/en';
import * as ruPrompts from './prompts/ru';
import * as uzPrompts from './prompts/uz';

export type Lang = 'ru' | 'en' | 'uz';
export const LANGS: Lang[] = ['ru', 'en', 'uz'];
export const LANG_META: Record<Lang, { flag: string; label: string; short: string }> = {
  ru: { flag: '🇷🇺', label: 'Русский', short: 'RU' },
  en: { flag: '🇬🇧', label: 'English', short: 'EN' },
  uz: { flag: '🇺🇿', label: "O'zbekcha", short: 'UZ' },
};

export const dictionaries: Record<Lang, Dict> = { en, ru, uz };

export const prompts: Record<Lang, { truth: string[]; dare: string[] }> = {
  en: { truth: enPrompts.truths, dare: enPrompts.dares },
  ru: { truth: ruPrompts.truths, dare: ruPrompts.dares },
  uz: { truth: uzPrompts.truths, dare: uzPrompts.dares },
};

export const BUILTIN_COUNT = { truth: enPrompts.truths.length, dare: enPrompts.dares.length };

export type Translate = (key: TKey, params?: Record<string, string | number>) => string;

export function makeT(lang: Lang): Translate {
  const dict = dictionaries[lang] ?? en;
  return (key, params) => {
    let s: string = dict[key] ?? en[key] ?? key;
    if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
}

export function isLang(v: unknown): v is Lang {
  return v === 'ru' || v === 'en' || v === 'uz';
}

export function detectLang(code?: string | null): Lang | null {
  const c = (code || '').toLowerCase();
  if (!c) return null;
  if (c.startsWith('uz')) return 'uz';
  if (['ru', 'uk', 'be', 'kk', 'ky', 'tg'].some((p) => c.startsWith(p))) return 'ru';
  return 'en';
}

export type { TKey, Dict };
