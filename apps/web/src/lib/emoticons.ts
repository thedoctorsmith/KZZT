/** Text smileys offered as emoji while typing ("<3" → ❤️). */
const EMOTICONS: Record<string, string> = {
  ':)': '🙂',
  ':-)': '🙂',
  ':(': '🙁',
  ':-(': '🙁',
  ':D': '😃',
  ':-D': '😃',
  xD: '😆',
  XD: '😆',
  ';)': '😉',
  ';-)': '😉',
  ':P': '😛',
  ':p': '😛',
  ':-P': '😛',
  ':O': '😮',
  ':o': '😮',
  ":'(": '😢',
  ':/': '😕',
  ':|': '😐',
  ':*': '😘',
  'B)': '😎',
  '^^': '😊',
  '>:(': '😠',
  '<3': '❤️',
  '</3': '💔',
};

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Longest first: ">:(" must win over ":("
const EMOTICON_RE = new RegExp(
  `(?:^|\\s)(${Object.keys(EMOTICONS)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|')})$`,
);

export interface EmoticonMatch {
  start: number;
  end: number;
  emoji: string;
}

/** Standalone smiley (surrounded by spaces or at the text's edge) that ends right at the cursor. */
export function emoticonAt(text: string, caret: number): EmoticonMatch | null {
  if (caret < text.length && !/\s/.test(text[caret]!)) return null;
  const match = EMOTICON_RE.exec(text.slice(0, caret));
  if (!match) return null;
  const code = match[1]!;
  return { start: caret - code.length, end: caret, emoji: EMOTICONS[code]! };
}
