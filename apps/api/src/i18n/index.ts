import { AsyncLocalStorage } from 'node:async_hooks';
import { env } from '../config/env.js';
import { EN } from './en.js';

export type Locale = 'en' | 'fr';

/** Language of the request being handled (HTTP request or socket event). */
const store = new AsyncLocalStorage<Locale>();

/** First supported language of an Accept-Language value (or a bare "en"/"fr"), else the instance's. */
export function pickLocale(value: unknown): Locale {
  for (const part of String(value ?? '').split(',')) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (code === 'en' || code === 'fr') return code;
  }
  return env.DEFAULT_LOCALE;
}

export const runWithLocale = <T>(locale: Locale, fn: () => T): T => store.run(locale, fn);
export const enterLocale = (locale: Locale) => store.enterWith(locale);
export const currentLocale = (): Locale => store.getStore() ?? env.DEFAULT_LOCALE;

// Messages with inserted values: their French text becomes a pattern capturing those values
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = Object.entries(EN)
  .filter(([fr]) => fr.includes('{{'))
  .map(([fr, en]) => {
    const names = [...fr.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]!);
    const source = escapeRe(fr).replace(/\\\{\\\{\w+\\\}\\\}/g, '([\\s\\S]*?)');
    return { re: new RegExp(`^${source}$`), names, en };
  });

/** A French message from the API in the given language (unknown messages stay as they are). */
export function translate(text: string, locale: Locale = currentLocale()): string {
  if (locale !== 'en' || !text) return text;
  const exact = EN[text];
  if (exact !== undefined) return exact;
  for (const { re, names, en } of PATTERNS) {
    const m = re.exec(text);
    if (m)
      return en.replace(/\{\{(\w+)\}\}/g, (_, name) =>
        translate(m[names.indexOf(name) + 1] ?? '', locale),
      );
  }
  return text;
}

/** Same object with its `error` and `message` texts translated. */
export function translatePayload<T>(payload: T, locale: Locale = currentLocale()): T {
  if (locale !== 'en' || !payload || typeof payload !== 'object' || Array.isArray(payload))
    return payload;
  const p = payload as Record<string, unknown>;
  if (typeof p.error !== 'string' && typeof p.message !== 'string') return payload;
  return {
    ...p,
    ...(typeof p.error === 'string' ? { error: translate(p.error, locale) } : {}),
    ...(typeof p.message === 'string' ? { message: translate(p.message, locale) } : {}),
  } as T;
}
