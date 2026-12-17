import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

// Scrambling glyph palette inspired by radar / camera interference effects
const GLITCH_GLYPHS = [
  '█',
  '▓',
  '▒',
  '░',
  'Ж',
  'Ψ',
  'λ',
  'Σ',
  'Ω',
  '§',
  'Ø',
  'Δ',
  'Ξ',
  '0',
  '1',
  'X',
  'Z',
  '7',
  '#',
  '%',
  '&',
  '/',
  '<',
  '>',
  '~',
  '*',
  '+',
  '?',
  '!',
];

function getRandomGlyph(): string {
  const glyph = GLITCH_GLYPHS[Math.floor(Math.random() * GLITCH_GLYPHS.length)];
  return glyph || '█';
}

function hashString(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

// Builds an unpredictable scrambled layout (1 to 4 lines with varied sizes and words) to hide the real length
function generateJammedTemplate(str: string, singleLine = false): string[] {
  if (!str || str.length === 0) return [];
  const seed = hashString(str);

  if (singleLine) {
    const wordCount = 3 + (seed % 4); // 3 to 6 words
    const words: string[] = [];
    for (let w = 0; w < wordCount; w++) {
      const wordLen = 3 + ((seed * (w + 1) * 7) % 8); // 3 to 10 characters
      let word = '';
      for (let c = 0; c < wordLen; c++) {
        word += getRandomGlyph();
      }
      words.push(word);
    }
    return words.join(' ').split('');
  }

  // Between 1 and 4 lines (of different sizes to throw readers off)
  const lineCount = 1 + (seed % 4);
  const lines: string[] = [];

  for (let l = 0; l < lineCount; l++) {
    // Words per line (between 3 and 8)
    const wordsPerLine = 3 + ((seed + l * 13) % 6);
    const words: string[] = [];
    for (let w = 0; w < wordsPerLine; w++) {
      const wordLen = 2 + ((seed + l * 17 + w * 11) % 9); // 2 to 10 characters
      let word = '';
      for (let c = 0; c < wordLen; c++) {
        word += getRandomGlyph();
      }
      words.push(word);
    }
    lines.push(words.join(' '));
  }

  return lines.join('\n').split('');
}

// A single shared clock for every JammedText component (one 60 FPS loop instead of one per instance)
let glitchListeners: Array<() => void> = [];
let sharedGlitchInterval: ReturnType<typeof setInterval> | null = null;

function subscribeToGlitchClock(callback: () => void): () => void {
  glitchListeners.push(callback);
  if (!sharedGlitchInterval) {
    sharedGlitchInterval = setInterval(() => {
      for (let i = 0; i < glitchListeners.length; i++) {
        const listener = glitchListeners[i];
        if (listener) listener();
      }
    }, 110);
  }
  return () => {
    glitchListeners = glitchListeners.filter((cb) => cb !== callback);
    if (glitchListeners.length === 0 && sharedGlitchInterval) {
      clearInterval(sharedGlitchInterval);
      sharedGlitchInterval = null;
    }
  };
}

export interface JammedTextProps {
  text: string;
  className?: string;
  glow?: boolean;
  singleLine?: boolean;
}

export const JammedText: React.FC<JammedTextProps> = ({
  text,
  className = '',
  singleLine = false,
}) => {
  const { t } = useTranslation();
  const [scrambled, setScrambled] = useState<string[]>(() =>
    generateJammedTemplate(text || '', singleLine),
  );

  useEffect(() => {
    setScrambled(generateJammedTemplate(text || '', singleLine));
  }, [text, singleLine]);

  useEffect(() => {
    if (!text || text.length === 0) return;

    // Subscribes to the shared scrambling pulse
    const unsubscribe = subscribeToGlitchClock(() => {
      setScrambled((prev) => {
        const next = [...prev];
        const len = next.length;
        if (len === 0) return next;

        // Gentle mutation of ~15% of the characters (lively but easy on the eyes)
        const mutateCount = Math.max(1, Math.min(10, Math.floor(len * 0.15)));
        for (let i = 0; i < mutateCount; i++) {
          const randIdx = Math.floor(Math.random() * len);
          if (next[randIdx] !== ' ' && next[randIdx] !== '\n' && next[randIdx] !== '\t') {
            next[randIdx] = getRandomGlyph();
          }
        }
        return next;
      });
    });

    return unsubscribe;
  }, [text]);

  return (
    <span
      className={`font-mono inline-block tracking-normal select-none text-[11px] sm:text-xs leading-snug break-words whitespace-pre-wrap text-[#00f59b]/90 shadow-none drop-shadow-none filter-none ${className}`}
      aria-label={t('jammedText.signalScrambled')}
    >
      {scrambled.join('')}
    </span>
  );
};
