/**
 * Push-to-talk: key, display and conversion for the desktop app's global shortcut.
 *
 * The global shortcut (Tauri global-shortcut plugin) blocks the key in other apps: a
 * single key would make that letter impossible to type elsewhere. So ⌥, ⌃ or ⌘ (or an F key) is required.
 */
import { isMac } from './shortcuts';
import type { PttKey } from './audioSettings';
import i18n from '../i18n';

const MODIFIER_CODES = /^(Alt|Control|Shift|Meta|OS)(Left|Right)?$/;
const FUNCTION_KEY = /^F([1-9]|1\d|2[0-4])$/;

export const isDesktopApp = () =>
  typeof window !== 'undefined' &&
  Boolean((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI__);

/** Key entered in the settings, or null for a lone modifier key (waiting for the rest). */
export function pttKeyFromEvent(e: KeyboardEvent): PttKey | null {
  if (MODIFIER_CODES.test(e.code) || !e.code) return null;
  return { code: e.code, alt: e.altKey, ctrl: e.ctrlKey, shift: e.shiftKey, meta: e.metaKey };
}

/** Error message if the key would block typing elsewhere, otherwise null. */
export function pttKeyProblem(key: PttKey): string | null {
  if (key.alt || key.ctrl || key.meta || FUNCTION_KEY.test(key.code)) return null;
  return i18n.t('pushToTalk.addOrPickAnF', {
    v1: isMac ? i18n.t('pushToTalk.or') : i18n.t('pushToTalk.altOrCtrl'),
  });
}

function keyName(code: string): string {
  if (code === 'Space') return 'Espace';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return i18n.t('pushToTalk.numpad', { v1: code.slice(6) });
  const names: Record<string, string> = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Backquote: '`',
    Enter: '↵',
    Tab: 'Tab',
    Backspace: '⌫',
  };
  return names[code] ?? code;
}

/** Keys to display, e.g. ['⌥', 'Espace'] on Mac, ['Alt', 'Espace'] elsewhere. */
export function pttKeyLabels(key: PttKey): string[] {
  const keys: string[] = [];
  if (key.ctrl) keys.push(isMac ? '⌃' : 'Ctrl');
  if (key.alt) keys.push(isMac ? '⌥' : 'Alt');
  if (key.shift) keys.push(isMac ? '⇧' : i18n.t('keys.shift'));
  if (key.meta) keys.push(isMac ? '⌘' : 'Win');
  keys.push(keyName(key.code));
  return keys;
}

/** Shortcut in the Tauri plugin's format, e.g. "Alt+Space". */
export function pttAccelerator(key: PttKey): string {
  const parts: string[] = [];
  if (key.ctrl) parts.push('Control');
  if (key.alt) parts.push('Alt');
  if (key.shift) parts.push('Shift');
  if (key.meta) parts.push('Super');
  parts.push(key.code);
  return parts.join('+');
}

/** The key matches exactly (modifiers included). */
export function matchesPttKey(e: KeyboardEvent, key: PttKey): boolean {
  return (
    e.code === key.code &&
    e.altKey === !!key.alt &&
    e.ctrlKey === !!key.ctrl &&
    e.shiftKey === !!key.shift &&
    e.metaKey === !!key.meta
  );
}

/** Release of one of the shortcut's keys (the main key or a modifier). */
export function releasesPttKey(e: KeyboardEvent, key: PttKey): boolean {
  if (e.code === key.code) return true;
  return (
    (!!key.alt && e.key === 'Alt') ||
    (!!key.ctrl && e.key === 'Control') ||
    (!!key.shift && e.key === 'Shift') ||
    (!!key.meta && e.key === 'Meta')
  );
}

/**
 * Press / release broadcast to the whole app (detail: true = speaking). Useful for the mic test: in a voice channel,
 * the desktop app captures the key at the system level and the window no longer sees it.
 */
export const PTT_TALKING_EVENT = 'kzzt:ptt_talking';

/** While picking the key in the settings, the shortcut is suspended (otherwise it intercepts it). */
export const PTT_RECORDING_EVENT = 'kzzt:ptt_recording';
export function setPttRecording(recording: boolean) {
  window.dispatchEvent(new CustomEvent(PTT_RECORDING_EVENT, { detail: recording }));
}
