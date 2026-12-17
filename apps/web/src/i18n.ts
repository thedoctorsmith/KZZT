import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import fr from './locales/fr.json';

export const resources = { en: { translation: en }, fr: { translation: fr } } as const;
export type Locale = keyof typeof resources;
export const LOCALES: { value: Locale; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'Français' },
];

const STORAGE_KEY = 'kzzt_locale';
const isLocale = (v: unknown): v is Locale => typeof v === 'string' && v in resources;

/** User choice, then browser language, then the instance default (VITE_DEFAULT_LOCALE). */
function initialLocale(): Locale {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (isLocale(stored)) return stored;
  const browser = navigator.language.slice(0, 2);
  if (isLocale(browser)) return browser;
  const instance = import.meta.env.VITE_DEFAULT_LOCALE;
  return isLocale(instance) ? instance : 'en';
}

export function setLocale(locale: Locale) {
  localStorage.setItem(STORAGE_KEY, locale);
  void i18n.changeLanguage(locale);
}

i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng;
});

// Every request says which language the interface uses: the API answers in it (errors, e-mails)
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined),
  );
  if (!headers.has('Accept-Language')) headers.set('Accept-Language', i18n.language);
  return nativeFetch(input, { ...init, headers });
};

void i18n.use(initReactI18next).init({
  resources,
  lng: initialLocale(),
  fallbackLng: 'en',
  // React already escapes rendered text
  interpolation: { escapeValue: false },
});

/** Label of a value (report reason, log action, arena item…) from the locales' "labels" tables.
 * Read straight from the resources: t() would parse the ":" in keys like "head:cap" as a namespace. */
export function label(group: keyof (typeof en)['labels'], key: string): string {
  const lookup = (lng: string) =>
    (i18n.getResourceBundle(lng, 'translation') as typeof en | undefined)?.labels[group] as
      Record<string, string> | undefined;
  return lookup(i18n.resolvedLanguage ?? 'en')?.[key] ?? lookup('en')?.[key] ?? key;
}

export default i18n;
