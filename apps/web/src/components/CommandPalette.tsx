import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

export type CommandKind = 'channel' | 'voice' | 'server' | 'person' | 'action';

export interface CommandItem {
  id: string;
  kind: CommandKind;
  label: string;
  /** Detail to the right of the name (channel's server, shortcut…) */
  hint?: string;
  /** Unread messages dot */
  badge?: number;
  icon: ReactNode;
  /** Shown when the field is empty */
  suggested?: boolean;
  run: () => void;
}

const KIND_LABELS: Record<CommandKind, string> = {
  get channel() {
    return i18n.t('commandPalette.channel');
  },
  get voice() {
    return i18n.t('commandPalette.kind_voice');
  },
  get server() {
    return i18n.t('commandPalette.server');
  },
  get person() {
    return i18n.t('commandPalette.kind_person');
  },
  get action() {
    return i18n.t('commandPalette.kind_action');
  },
};

/** Filter prefixes: # channels, @ people, > actions */
const PREFIXES: Record<string, CommandKind[]> = {
  '#': ['channel', 'voice'],
  '@': ['person'],
  '>': ['action'],
};

const MAX_RESULTS = 50;
const KBD =
  'px-1 py-px bg-[#171c28] border border-[#2f3b54] text-[#00f59b] rounded-xs font-mono text-[10px] font-bold';

/** Lowercase, without accents: "Général" is found by typing "gene". */
const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** 0 = start of the name, 1 = start of a word, 2 = elsewhere in the name, 3 = in the detail; null = absent */
function score(item: CommandItem, q: string): number | null {
  const label = normalize(item.label);
  if (label.startsWith(q)) return 0;
  const at = label.indexOf(q);
  if (at > 0) return /[\s\-_/·]/.test(label[at - 1]!) ? 1 : 2;
  return item.hint && normalize(item.hint).includes(q) ? 3 : null;
}

function filterItems(items: CommandItem[], query: string): CommandItem[] {
  const raw = query.trimStart();
  const kinds = PREFIXES[raw[0] ?? ''];
  const q = normalize((kinds ? raw.slice(1) : raw).trim());
  const pool = kinds ? items.filter((i) => kinds.includes(i.kind)) : items;
  if (!q) return (kinds ? pool : pool.filter((i) => i.suggested)).slice(0, MAX_RESULTS);
  return pool
    .map((item, index) => ({ item, index, s: score(item, q) }))
    .filter((r): r is { item: CommandItem; index: number; s: number } => r.s !== null)
    .sort((a, b) => a.s - b.s || a.index - b.index)
    .slice(0, MAX_RESULTS)
    .map((r) => r.item);
}

/** ⌘K command bar: go to a channel, a server, a DM, or run an action. */
export function CommandPalette({ items, onClose }: { items: CommandItem[]; onClose: () => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const results = useMemo(() => filterItems(items, query), [items, query]);

  useEffect(() => setSelected(0), [query]);
  // Escape also closes when the field has lost focus (after a click in the list)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${selected}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const runItem = (item: CommandItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!results.length) return;
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      setSelected((i) => (i + dir + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runItem(results[selected]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-start justify-center bg-black/80 backdrop-blur-sm p-4 pt-[12vh] animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={t('commandPalette.commandBar')}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl flex flex-col max-h-[70dvh] bg-[#111622] border border-[#00f59b]/50 shadow-[0_0_40px_rgba(var(--theme-color-rgb,0,245,155),0.2)] clip-chamfer animate-modal-content"
      >
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />

        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#262a39]">
          <Search className="w-4 h-4 text-[#00f59b] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('commandPalette.goToAChannelA')}
            aria-label={t('commandPalette.search')}
            spellCheck={false}
            autoComplete="off"
            className="flex-1 min-w-0 bg-transparent font-mono text-sm text-white placeholder:text-[#555869] outline-none"
          />
        </div>

        <div ref={listRef} className="flex-1 overflow-y-auto p-1.5 space-y-1">
          {results.length === 0 ? (
            <p className="px-3 py-6 text-center font-mono text-xs text-[#717588]">
              {t('commandPalette.noResults')}
            </p>
          ) : (
            results.map((item, idx) => {
              const isSelected = idx === selected;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-index={idx}
                  onMouseMove={() => setSelected(idx)}
                  onClick={() => runItem(item)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-left transition-all cursor-pointer rounded-xs ${
                    isSelected
                      ? 'bg-[#00f59b]/15 border-l-2 border-[#00f59b] text-white shadow-[inset_0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.1)]'
                      : 'text-[#a0a3b2] border-l-2 border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-7 h-7 flex items-center justify-center rounded-xs shrink-0 ${
                        isSelected
                          ? 'bg-[#00f59b] text-black shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.45)]'
                          : 'bg-[#222533] text-[#00f59b]'
                      }`}
                    >
                      {item.icon}
                    </div>
                    <span className="font-mono text-xs font-bold text-white truncate">
                      {item.label}
                    </span>
                    {item.hint && (
                      <span className="font-mono text-[11px] text-[#717588] truncate">
                        {item.hint}
                      </span>
                    )}
                    {!!item.badge && (
                      <span className="shrink-0 min-w-[18px] h-[18px] px-1 flex items-center justify-center bg-[#00f59b] text-black font-mono text-[10px] font-bold rounded-xs">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-[#555869]">
                    {KIND_LABELS[item.kind]}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-2 border-t border-[#262a39] bg-[#0d1119] font-mono text-[10px] text-[#717588]">
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <kbd className={KBD}>#</kbd> {t('commandPalette.channels')} <kbd className={KBD}>@</kbd>{' '}
            {t('commandPalette.people')} <kbd className={KBD}>&gt;</kbd>{' '}
            {t('commandPalette.actions')}
          </span>
          <span className="hidden sm:flex items-center gap-1.5 shrink-0">
            <kbd className={KBD}>↑↓</kbd> {t('commandPalette.select')} <kbd className={KBD}>↵</kbd>{' '}
            {t('commandPalette.open')} <kbd className={KBD}>{t('shortcuts.esc')}</kbd>{' '}
            {t('commandPalette.close')}
          </span>
        </div>
      </div>
    </div>
  );
}
