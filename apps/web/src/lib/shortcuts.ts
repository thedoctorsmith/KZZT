/**
 * App keyboard shortcuts: the list below is the single source, used both to
 * recognize keys and to show the help ("?" window and the Shortcuts tab in the settings).
 */
import i18n from '../i18n';

export type ShortcutId =
  | 'prevChannel'
  | 'nextChannel'
  | 'nextUnreadDm'
  | 'prevServer'
  | 'nextServer'
  | 'toggleMute'
  | 'toggleDeafen'
  | 'commandPalette'
  | 'searchMessages'
  | 'openSettings'
  | 'openHelp'
  | 'stealthJam'
  | 'stealthTerminal'
  | 'closeWindow';

interface Combo {
  /** ⌘ on Mac, Ctrl elsewhere */
  mod?: boolean;
  alt?: boolean;
  shift?: boolean;
  /** KeyboardEvent.key value (lowercase for letters) */
  key: string;
  /** The key already needs Shift on some keyboards ("?", "/"): Shift does not matter */
  anyShift?: boolean;
  /** Works while typing even if the shortcut does not (⌘+/ for help, but not "?") */
  inInput?: boolean;
}

export interface ShortcutDef {
  id: ShortcutId;
  group: 'Navigation' | 'Vocal' | 'Général' | 'Mode furtif';
  label: string;
  combos: Combo[];
  /** Also works while typing a message */
  inInput: boolean;
  /** Handled elsewhere (by another component): only shown in the help */
  displayOnly?: boolean;
}

export const SHORTCUTS: ShortcutDef[] = [
  {
    id: 'prevChannel',
    group: 'Navigation',
    get label() {
      return i18n.t('shortcuts.previousChannelOrPrivateMessage');
    },
    combos: [{ alt: true, key: 'ArrowUp' }],
    inInput: true,
  },
  {
    id: 'nextChannel',
    group: 'Navigation',
    get label() {
      return i18n.t('shortcuts.nextChannelOrPrivateMessage');
    },
    combos: [{ alt: true, key: 'ArrowDown' }],
    inInput: true,
  },
  {
    id: 'nextUnreadDm',
    group: 'Navigation',
    get label() {
      return i18n.t('shortcuts.nextUnreadPrivateMessage');
    },
    combos: [{ alt: true, shift: true, key: 'ArrowDown' }],
    inInput: true,
  },
  {
    id: 'prevServer',
    group: 'Navigation',
    get label() {
      return i18n.t('shortcuts.previousServer');
    },
    combos: [{ mod: true, alt: true, key: 'ArrowUp' }],
    inInput: true,
  },
  {
    id: 'nextServer',
    group: 'Navigation',
    get label() {
      return i18n.t('shortcuts.nextServer');
    },
    combos: [{ mod: true, alt: true, key: 'ArrowDown' }],
    inInput: true,
  },
  {
    id: 'toggleMute',
    group: 'Vocal',
    get label() {
      return i18n.t('shortcuts.muteOrUnmuteTheMicrophone');
    },
    combos: [{ mod: true, shift: true, key: 'm' }],
    inInput: true,
  },
  {
    id: 'toggleDeafen',
    group: 'Vocal',
    get label() {
      return i18n.t('shortcuts.deafenMicrophoneAndSoundOff');
    },
    combos: [{ mod: true, shift: true, key: 'd' }],
    inInput: true,
  },
  {
    id: 'commandPalette',
    group: 'Général',
    get label() {
      return i18n.t('shortcuts.commandBarGoToA');
    },
    combos: [{ mod: true, key: 'k' }],
    inInput: true,
  },
  {
    id: 'searchMessages',
    group: 'Général',
    get label() {
      return i18n.t('shortcuts.searchTheServersMessages');
    },
    combos: [{ mod: true, key: 'f' }],
    inInput: true,
  },
  {
    id: 'openSettings',
    group: 'Général',
    get label() {
      return i18n.t('shortcuts.userSettings');
    },
    combos: [{ mod: true, key: ',' }],
    inInput: true,
  },
  {
    id: 'openHelp',
    group: 'Général',
    get label() {
      return i18n.t('shortcuts.helpAndKeyboardShortcuts');
    },
    combos: [
      { key: '?', anyShift: true },
      { mod: true, key: '/', anyShift: true, inInput: true },
      // Mac AZERTY keyboards: "/" is on the ":" key (⌘ : without Shift)
      { mod: true, key: ':', anyShift: true, inInput: true },
    ],
    inInput: false,
  },
  {
    id: 'closeWindow',
    group: 'Général',
    get label() {
      return i18n.t('shortcuts.closeTheOpenWindow');
    },
    combos: [{ key: 'Escape' }],
    inInput: true,
    displayOnly: true,
  },
  {
    id: 'stealthJam',
    group: 'Mode furtif',
    get label() {
      return i18n.t('shortcuts.scrambleTheConversationStealthKey');
    },
    combos: [{ mod: true, shift: true, key: 'h' }],
    inInput: true,
    displayOnly: true,
  },
  {
    id: 'stealthTerminal',
    group: 'Mode furtif',
    get label() {
      return i18n.t('shortcuts.camouflageConsoleFakeTerminal');
    },
    combos: [{ mod: true, shift: true, key: 's' }],
    inInput: true,
    displayOnly: true,
  },
];

export const isMac =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

/** Keys to display: ⌘ ⌥ ⇧ on Mac, Ctrl Alt Maj elsewhere. */
export function comboLabels(combo: Combo): string[] {
  const keyNames: Record<string, string> = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    Escape: i18n.t('shortcuts.esc'),
    ',': ',',
    '/': '/',
    '?': '?',
    ':': ':',
  };
  const keys: string[] = [];
  if (combo.mod) keys.push(isMac ? '⌘' : 'Ctrl');
  if (combo.alt) keys.push(isMac ? '⌥' : 'Alt');
  if (combo.shift) keys.push(isMac ? '⇧' : i18n.t('keys.shift'));
  keys.push(keyNames[combo.key] ?? combo.key.toUpperCase());
  return keys;
}

function matches(e: KeyboardEvent, c: Combo): boolean {
  const mod = isMac ? e.metaKey : e.ctrlKey;
  const otherMod = isMac ? e.ctrlKey : e.metaKey;
  if (mod !== !!c.mod || otherMod || e.altKey !== !!c.alt) return false;
  if (!c.anyShift && e.shiftKey !== !!c.shift) return false;
  // With ⌥ on Mac, e.key gives a special character: also compare the physical key
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (key === c.key) return true;
  return /^[a-z]$/.test(c.key) && e.code === `Key${c.key.toUpperCase()}`;
}

/** Active input area (message, form field, editor) */
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

/** Shortcut matching the key, or null. */
export function matchShortcut(e: KeyboardEvent): ShortcutDef | null {
  if (e.repeat && !e.key.startsWith('Arrow')) return null;
  const typing = isTyping(e.target);
  for (const def of SHORTCUTS) {
    if (def.displayOnly) continue;
    if (def.combos.some((c) => (!typing || def.inInput || c.inInput) && matches(e, c))) return def;
  }
  return null;
}

/** A window (settings, challenge, help…) is open: navigation waits until it closes. */
export function isAnyModalOpen(): boolean {
  return Boolean(document.querySelector('.animate-modal-content, [role="dialog"]'));
}

/** Main shortcut to show in a tooltip, e.g. "⌘ ⇧ M". */
export function shortcutHint(id: ShortcutId): string {
  const def = SHORTCUTS.find((s) => s.id === id);
  return def ? comboLabels(def.combos[0]!).join(isMac ? '' : '+') : '';
}
