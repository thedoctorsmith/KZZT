import { useState, useEffect } from 'react';
import i18n from '../i18n';

export type ThemeId =
  'matrix' | 'cyber-cyan' | 'neon-violet' | 'blood-protocol' | 'solar-gold' | 'quantum-blue';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  tagline: string;
  primaryColor: string;
  rgb: string;
  hoverColor: string;
  previewBg: string;
  logo: string;
}

export const AVAILABLE_THEMES: ThemeDefinition[] = [
  {
    id: 'matrix',
    name: 'Matrix Acid',
    get tagline() {
      return i18n.t('theme.kzztsOriginalPhosphorGreen');
    },
    primaryColor: '#00f59b',
    rgb: '0, 245, 155',
    hoverColor: '#00d688',
    previewBg: 'linear-gradient(135deg, #00f59b 0%, #008751 100%)',
    logo: '/logo.png',
  },
  {
    id: 'cyber-cyan',
    name: 'Cyber Cyan',
    get tagline() {
      return i18n.t('theme.electricCyanNightCityGhost');
    },
    primaryColor: '#00e5ff',
    rgb: '0, 229, 255',
    hoverColor: '#00c4db',
    previewBg: 'linear-gradient(135deg, #00e5ff 0%, #0077b6 100%)',
    logo: '/logos/cyber-cyan.png',
  },
  {
    id: 'neon-violet',
    name: 'Neon Violet',
    get tagline() {
      return i18n.t('theme.vibrantFuchsiaVioletOutrunSynthwave');
    },
    primaryColor: '#d946ef',
    rgb: '217, 70, 239',
    hoverColor: '#c026d3',
    previewBg: 'linear-gradient(135deg, #d946ef 0%, #7c3aed 100%)',
    logo: '/logos/neon-violet.png',
  },
  {
    id: 'blood-protocol',
    name: 'Blood Protocol',
    get tagline() {
      return i18n.t('theme.bloodRedArasakaSecurityAlert');
    },
    primaryColor: '#ff1a53',
    rgb: '255, 26, 83',
    hoverColor: '#e00b41',
    previewBg: 'linear-gradient(135deg, #ff1a53 0%, #99002b 100%)',
    logo: '/logos/blood-protocol.png',
  },
  {
    id: 'solar-gold',
    name: 'Solar Amber',
    get tagline() {
      return i18n.t('theme.goldenAmberDeusExCopper');
    },
    primaryColor: '#fbbf24',
    rgb: '251, 191, 36',
    hoverColor: '#f59e0b',
    previewBg: 'linear-gradient(135deg, #fbbf24 0%, #b45309 100%)',
    logo: '/logos/solar-gold.png',
  },
  {
    id: 'quantum-blue',
    name: 'Quantum ICE',
    get tagline() {
      return i18n.t('theme.cryogenicBlueHighSecurityTerminal');
    },
    primaryColor: '#38bdf8',
    rgb: '56, 189, 248',
    hoverColor: '#0ea5e9',
    previewBg: 'linear-gradient(135deg, #38bdf8 0%, #1d4ed8 100%)',
    logo: '/logos/quantum-blue.png',
  },
];

const STORAGE_THEME_KEY = 'kzzt_theme';

export function getStoredTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY) as ThemeId | null;
    if (saved && AVAILABLE_THEMES.some((t) => t.id === saved)) {
      return saved;
    }
  } catch {}
  return 'matrix';
}

export function applyTheme(themeId: ThemeId): void {
  const theme = AVAILABLE_THEMES.find((t) => t.id === themeId) || AVAILABLE_THEMES[0];
  if (!theme) return;

  try {
    localStorage.setItem(STORAGE_THEME_KEY, theme.id);
  } catch {}

  const root = document.documentElement;
  root.setAttribute('data-theme', theme.id);
  root.style.setProperty('--theme-color', theme.primaryColor);
  root.style.setProperty('--theme-color-rgb', theme.rgb);
  root.style.setProperty('--theme-color-hover', theme.hoverColor);

  window.dispatchEvent(
    new CustomEvent('kzzt:theme_changed', { detail: { themeId: theme.id, theme } }),
  );
}

// Logo matching the displayed palette (original green until a palette is applied)
function appliedThemeLogo(): string {
  const id = document.documentElement.getAttribute('data-theme');
  return AVAILABLE_THEMES.find((t) => t.id === id)?.logo ?? '/logo.png';
}

export function useThemeLogo(): string {
  const [logo, setLogo] = useState(appliedThemeLogo);

  useEffect(() => {
    const handleThemeChange = () => setLogo(appliedThemeLogo());
    handleThemeChange();
    window.addEventListener('kzzt:theme_changed', handleThemeChange);
    return () => window.removeEventListener('kzzt:theme_changed', handleThemeChange);
  }, []);

  return logo;
}

export function useAppTheme() {
  const [currentTheme, setCurrentTheme] = useState<ThemeId>(() => getStoredTheme());

  useEffect(() => {
    applyTheme(currentTheme);

    const handleThemeChange = (e: Event) => {
      const custom = e as CustomEvent<{ themeId: ThemeId }>;
      if (custom.detail?.themeId) {
        setCurrentTheme(custom.detail.themeId);
      }
    };

    window.addEventListener('kzzt:theme_changed', handleThemeChange);
    return () => window.removeEventListener('kzzt:theme_changed', handleThemeChange);
  }, [currentTheme]);

  const setTheme = (themeId: ThemeId) => {
    setCurrentTheme(themeId);
    applyTheme(themeId);
  };

  return {
    currentTheme,
    setTheme,
    themes: AVAILABLE_THEMES,
  };
}
