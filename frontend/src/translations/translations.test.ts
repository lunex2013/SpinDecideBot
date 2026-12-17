import { describe, it, expect } from 'vitest';
import { dictionaries, prompts, LANGS } from './index';
import { en } from './en';

describe('translations', () => {
  it('every language has every UI key, non-empty', () => {
    for (const l of LANGS) for (const k of Object.keys(en)) expect((dictionaries[l] as Record<string, string>)[k], `${l}:${k}`).toBeTruthy();
  });
  it('placeholders are preserved in every language', () => {
    for (const [k, v] of Object.entries(en)) {
      const ph = (v.match(/\{\w+\}/g) || []).sort().join();
      for (const l of LANGS) expect(((dictionaries[l] as Record<string, string>)[k].match(/\{\w+\}/g) || []).sort().join(), `${l}:${k}`).toBe(ph);
    }
  });
  it('100+ unique truths and dares in every language, same count', () => {
    for (const l of LANGS) {
      for (const kind of ['truth', 'dare'] as const) {
        const list = prompts[l][kind];
        expect(list.length).toBeGreaterThanOrEqual(100);
        expect(list.length).toBe(prompts.en[kind].length);
        expect(new Set(list.map((s) => s.toLowerCase())).size, `${l}:${kind} duplicates`).toBe(list.length);
        list.forEach((s) => expect(s.trim().length).toBeGreaterThan(5));
      }
    }
  });
});
