/** Numbered markers of the help screenshots (public/help/<lang>), in % of the image, per language.
 * Generated when the screenshots are taken. */
export const HELP_MARKERS: Record<
  'en' | 'fr',
  Record<string, { n: number; x: number; y: number }[]>
> = {
  en: {
    reperer: [
      { n: 1, x: 3.5, y: 28.6 },
      { n: 2, x: 9.9, y: 16.5 },
      { n: 3, x: 43.3, y: 80.5 },
      { n: 4, x: 53.3, y: 93.8 },
      { n: 5, x: 89.4, y: 11.4 },
      { n: 6, x: 27.3, y: 96.2 },
    ],
    amis: [
      { n: 1, x: 3.5, y: 6.1 },
      { n: 2, x: 74.5, y: 3.8 },
      { n: 3, x: 68.1, y: 24.4 },
      { n: 4, x: 68.1, y: 65.8 },
      { n: 5, x: 12.6, y: 24.9 },
    ],
    'serveur-creer': [
      { n: 1, x: 3.5, y: 61.9 },
      { n: 2, x: 50, y: 37.3 },
      { n: 3, x: 39.8, y: 65.1 },
    ],
    'serveur-menu': [
      { n: 4, x: 18.3, y: 9 },
      { n: 5, x: 43.1, y: 33.3 },
      { n: 6, x: 43.1, y: 41.7 },
    ],
    vocal: [
      { n: 1, x: 9.9, y: 65.7 },
      { n: 2, x: 14.6, y: 88.8 },
      { n: 3, x: 28.4, y: 88.8 },
      { n: 4, x: 25.3, y: 96.2 },
      { n: 5, x: 33.9, y: 82.9 },
      { n: 6, x: 73.5, y: 3.8 },
    ],
    messages: [
      { n: 1, x: 69.4, y: 14.9 },
      { n: 2, x: 75.3, y: 14.9 },
      { n: 3, x: 8.4, y: 92.3 },
      { n: 4, x: 72, y: 92.3 },
      { n: 5, x: 80.6, y: 92.3 },
    ],
    parametres: [
      { n: 2, x: 27.6, y: 10.5 },
      { n: 3, x: 27.6, y: 16.3 },
      { n: 4, x: 27.6, y: 22.1 },
      { n: 5, x: 27.6, y: 51.1 },
    ],
    raccourcis: [
      { n: 1, x: 95, y: 4.6 },
      { n: 2, x: 9.2, y: 4.6 },
      { n: 3, x: 4.3, y: 96.3 },
    ],
  },
  fr: {
    reperer: [
      { n: 1, x: 5.3, y: 14.3 },
      { n: 2, x: 16.1, y: 16.5 },
      { n: 3, x: 41.1, y: 24.3 },
      { n: 4, x: 62.4, y: 93.8 },
      { n: 5, x: 89.6, y: 26.9 },
      { n: 6, x: 33.9, y: 92.6 },
    ],
    amis: [
      { n: 1, x: 3.5, y: 11.7 },
      { n: 2, x: 77.5, y: 7.7 },
      { n: 3, x: 68.1, y: 24.4 },
      { n: 4, x: 75.7, y: 61.7 },
      { n: 5, x: 33.6, y: 24.9 },
    ],
    'serveur-creer': [
      { n: 1, x: 7, y: 25.7 },
      { n: 2, x: 67.1, y: 38.4 },
      { n: 3, x: 68.4, y: 61.7 },
    ],
    'serveur-menu': [
      { n: 4, x: 34.3, y: 9 },
      { n: 5, x: 46.5, y: 33.3 },
      { n: 6, x: 40.4, y: 41.7 },
    ],
    vocal: [
      { n: 1, x: 15.4, y: 39.3 },
      { n: 2, x: 21.1, y: 86.9 },
      { n: 3, x: 34.9, y: 86.9 },
      { n: 4, x: 25.3, y: 92.8 },
      { n: 5, x: 31.6, y: 82.9 },
      { n: 6, x: 69.1, y: 4 },
    ],
    messages: [
      { n: 1, x: 74.9, y: 8.6 },
      { n: 2, x: 80.8, y: 8.6 },
      { n: 3, x: 50.2, y: 73.5 },
      { n: 4, x: 72, y: 87.2 },
      { n: 5, x: 80.6, y: 87.2 },
    ],
    parametres: [
      { n: 2, x: 31.5, y: 13.1 },
      { n: 3, x: 31.5, y: 18.9 },
      { n: 4, x: 31.5, y: 24.7 },
      { n: 5, x: 31.5, y: 42.1 },
    ],
    raccourcis: [
      { n: 1, x: 93.9, y: 4.8 },
      { n: 2, x: 8.2, y: 13.1 },
      { n: 3, x: 4.3, y: 91.6 },
    ],
  },
};

/** Help screenshots exist in English and French; other languages get the English ones. */
export const helpLang = (language: string | undefined): 'en' | 'fr' =>
  language === 'fr' ? 'fr' : 'en';
