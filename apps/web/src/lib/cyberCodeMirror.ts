import { HighlightStyle, StreamLanguage } from '@codemirror/language';
import { tags as t, highlightCode } from '@lezer/highlight';
import { javascriptLanguage, typescriptLanguage } from '@codemirror/lang-javascript';
import { pythonLanguage } from '@codemirror/lang-python';
import { rustLanguage } from '@codemirror/lang-rust';
import { goLanguage } from '@codemirror/lang-go';
import { phpLanguage } from '@codemirror/lang-php';
import { cppLanguage } from '@codemirror/lang-cpp';
import { StandardSQL } from '@codemirror/lang-sql';
import { htmlLanguage } from '@codemirror/lang-html';
import { cssLanguage } from '@codemirror/lang-css';
import { jsonLanguage } from '@codemirror/lang-json';
import { markdownLanguage } from '@codemirror/lang-markdown';
import { yamlLanguage } from '@codemirror/lang-yaml';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { csharp } from '@codemirror/legacy-modes/mode/clike';

/** Syntax highlighting for message code blocks (read-only rendering, no editor). */
export const cyberHighlightStyle = HighlightStyle.define([
  { tag: t.keyword, color: '#66ccff', fontWeight: '600', class: 'text-[#66ccff] font-semibold' },
  {
    tag: [t.name, t.deleted, t.character, t.propertyName, t.macroName],
    color: '#e0e0ff',
    class: 'text-[#e0e0ff]',
  },
  {
    tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName],
    color: '#00ffff',
    fontWeight: '600',
    class: 'text-[#00ffff] font-semibold',
  },
  {
    tag: [t.color, t.constant(t.name), t.standard(t.name)],
    color: '#ffcc33',
    class: 'text-[#ffcc33]',
  },
  { tag: [t.definition(t.name), t.separator], color: '#e0e0ff', class: 'text-[#e0e0ff]' },
  {
    tag: [t.typeName, t.className, t.changed, t.annotation, t.modifier, t.self, t.namespace],
    color: '#9966ff',
    fontWeight: '600',
    class: 'text-[#9966ff] font-semibold',
  },
  { tag: [t.number], color: '#ffcc33', class: 'text-[#ffcc33]' },
  {
    tag: [t.bool, t.null],
    color: '#66ff99',
    fontWeight: '600',
    class: 'text-[#66ff99] font-semibold',
  },
  {
    tag: [t.operator, t.operatorKeyword, t.url, t.escape, t.regexp, t.link, t.special(t.string)],
    color: '#ffcc33',
    class: 'text-[#ffcc33]',
  },
  {
    tag: [t.meta, t.comment],
    color: '#6272a4',
    fontStyle: 'italic',
    class: 'text-[#6272a4] italic',
  },
  { tag: [t.string, t.special(t.string)], color: '#cc99ff', class: 'text-[#cc99ff]' },
  { tag: t.variableName, color: '#ff66ff', class: 'text-[#ff66ff]' },
  { tag: t.invalid, color: '#ff3366', class: 'text-[#ff3366]' },
]);

export function getLanguageParser(lang: string): any {
  const clean = (lang || '').toLowerCase().trim();
  switch (clean) {
    case 'typescript':
    case 'ts':
    case 'tsx':
      return typescriptLanguage.parser;
    case 'javascript':
    case 'js':
    case 'jsx':
      return javascriptLanguage.parser;
    case 'python':
    case 'py':
      return pythonLanguage.parser;
    case 'rust':
    case 'rs':
      return rustLanguage.parser;
    case 'go':
    case 'golang':
      return goLanguage.parser;
    case 'php':
      return phpLanguage.parser;
    case 'cpp':
    case 'c++':
    case 'c':
      return cppLanguage.parser;
    case 'sql':
      return StandardSQL.language.parser;
    case 'html':
    case 'htm':
      return htmlLanguage.parser;
    case 'css':
      return cssLanguage.parser;
    case 'json':
      return jsonLanguage.parser;
    case 'markdown':
    case 'md':
      return markdownLanguage.parser;
    case 'yaml':
    case 'yml':
      return yamlLanguage.parser;
    case 'bash':
    case 'sh':
    case 'shell':
    case 'zsh':
      return StreamLanguage.define(shell).parser;
    case 'csharp':
    case 'cs':
      return StreamLanguage.define(csharp).parser;
    default:
      return null;
  }
}

// Languages tried when a block does not specify one, in order of preference. SQL, HTML, PHP and
// JSON read almost any text without errors: they are only tried on a clear hint.
const DETECTION_ORDER: Array<[string, (code: string) => boolean]> = [
  ['json', (c) => /^[[{]/.test(c)],
  ['html', (c) => c.startsWith('<') && !c.startsWith('<?php')],
  ['php', (c) => c.startsWith('<?php')],
  ['sql', (c) => /^(select|insert|update|delete|create|alter|drop|with)\b/i.test(c)],
  ['typescript', () => true],
  ['python', () => true],
  ['rust', () => true],
  ['go', () => true],
  ['cpp', () => true],
  ['css', () => true],
];

/** Guesses a code block's language: the first one that reads it without any error, otherwise '' (no colors). */
export function detectCodeLanguage(code: string): string {
  const text = code.trim();
  if (!text) return '';
  for (const [lang, applies] of DETECTION_ORDER) {
    if (!applies(text)) continue;
    let hasError = false;
    getLanguageParser(lang)
      .parse(text)
      .iterate({
        enter: (node: { type: { isError: boolean } }) => {
          if (node.type.isError) hasError = true;
          return !hasError;
        },
      });
    if (!hasError) return lang;
  }
  return '';
}

// ====================================================
// Full tokenizer for safe rendering (CyberCodeBlock)
// ====================================================
export interface HighlightedToken {
  text: string;
  classes: string;
}

export function tokenizeCodeToLines(code: string, lang: string): HighlightedToken[][] {
  if (!code) return [[]];
  const normalized = code.replace(/\r\n/g, '\n');
  const parser = getLanguageParser(lang);

  if (!parser) {
    return normalized.split('\n').map((line) => [{ text: line, classes: 'text-[#e0e0ff]' }]);
  }

  try {
    const tree = parser.parse(normalized);
    const lines: HighlightedToken[][] = [[]];

    highlightCode(
      normalized,
      tree,
      cyberHighlightStyle,
      (text, classes) => {
        const currentLine = lines[lines.length - 1];
        if (currentLine) {
          currentLine.push({ text, classes });
        }
      },
      () => {
        lines.push([]);
      },
    );

    return lines;
  } catch (err) {
    console.warn('Erreur highlightCode:', err);
    return normalized.split('\n').map((line) => [{ text: line, classes: 'text-[#e0e0ff]' }]);
  }
}
