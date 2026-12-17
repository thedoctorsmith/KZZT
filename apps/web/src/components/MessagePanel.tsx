import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Pin, PinOff, Search, X } from 'lucide-react';
import {
  mentionsToText,
  type ChatMessage,
  type PinnedMessage,
  type SearchResultMessage,
} from '@kzzt/shared';
import { API_BASE_URL, fetchWithAuth } from '../lib/api';
import { formatMessageTimestamp } from '../lib/formatTime';
import { useTranslation } from 'react-i18next';

export type MessagePanelMode = 'search' | 'pins';

// Same folding as the server: lowercase without accents, character by character (positions stay aligned)
const fold = (text: string) => [...text].map((c) => c.normalize('NFD')[0]!.toLowerCase()).join('');

/** Text with the search words highlighted (case and accents ignored). */
function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  const folded = fold(text);
  const marks: Array<[number, number]> = [];
  for (const term of terms.map(fold).filter(Boolean)) {
    for (let i = folded.indexOf(term); i >= 0; i = folded.indexOf(term, i + term.length))
      marks.push([i, i + term.length]);
  }
  marks.sort((a, b) => a[0] - b[0]);
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const [start, end] of marks) {
    if (start < last) continue;
    parts.push(
      text.slice(last, start),
      <mark key={start} className="bg-[#00f59b]/20 text-[#00f59b]">
        {text.slice(start, end)}
      </mark>,
    );
    last = end;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

/** Search words, without the filters (French or English) */
const searchTerms = (query: string) =>
  query.split(/\s+/).filter((w) => w && !/^(de|dans|a|à|from|in|has):/i.test(w));

function MessageRow({
  msg,
  nameOf,
  terms = [],
  meta,
  onClick,
  action,
}: {
  msg: ChatMessage;
  nameOf: (id: string) => string | undefined;
  terms?: string[];
  meta?: React.ReactNode;
  onClick: () => void;
  action?: React.ReactNode;
}) {
  const text =
    mentionsToText(msg.content, nameOf) ||
    (msg.attachments?.[0] ? `[Fichier] ${msg.attachments[0].filename}` : '');
  return (
    <div className="group/row relative border-b border-[#262a39] hover:bg-[#1a1d29] transition">
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left px-1 py-2.5 cursor-pointer"
      >
        <div className="flex items-baseline gap-2 min-w-0 pr-8">
          <span className="font-['Space_Grotesk'] font-bold text-xs text-white uppercase tracking-wide truncate">
            {msg.author.username}
          </span>
          <span className="font-mono text-[10px] text-[#717588] shrink-0">
            {formatMessageTimestamp(msg.createdAt)}
          </span>
        </div>
        {meta && <div className="font-mono text-[10px] text-[#717588] mt-0.5 truncate">{meta}</div>}
        <p className="mt-1 text-[13px] text-[#cfd2de] leading-snug break-words line-clamp-3">
          <Highlighted text={text} terms={terms} />
        </p>
      </button>
      {action && <div className="absolute top-2 right-0">{action}</div>}
    </div>
  );
}

const EMPTY = 'py-6 text-center font-mono text-[10px] uppercase text-[#717588]';

/** Right panel: search in the server, or the channel's pinned messages. */
export function MessagePanel({
  mode,
  onModeChange,
  onClose,
  serverId,
  pins,
  pinsLoading,
  nameOf,
  onJump,
  onUnpin,
  isMobileOpen,
  focusSignal,
}: {
  mode: MessagePanelMode;
  onModeChange: (mode: MessagePanelMode) => void;
  onClose: () => void;
  serverId: string;
  pins: PinnedMessage[];
  pinsLoading: boolean;
  nameOf: (id: string) => string | undefined;
  onJump: (channelId: string, messageId: string) => void;
  onUnpin: (messageId: string) => void;
  isMobileOpen: boolean;
  /** Changes on every ⌘F: puts the cursor back in the search field */
  focusSignal?: number;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultMessage[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mode === 'search') inputRef.current?.focus();
  }, [mode, focusSignal]);

  const runSearch = async (q: string, cursor?: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ q });
      if (cursor) params.set('cursor', cursor);
      const res = await fetchWithAuth(
        `${API_BASE_URL}/api/servers/${serverId}/messages/search?${params}`,
      );
      const data: { results: SearchResultMessage[]; nextCursor: string | null } = res.ok
        ? await res.json()
        : { results: [], nextCursor: null };
      setResults((prev) => (cursor && prev ? [...prev, ...data.results] : data.results));
      setNextCursor(data.nextCursor);
    } catch {
      setResults([]);
      setNextCursor(null);
    } finally {
      setLoading(false);
    }
  };

  // Search while typing, after a short pause
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      setNextCursor(null);
      return;
    }
    const timer = setTimeout(() => void runSearch(q), 300);
    return () => clearTimeout(timer);
  }, [query, serverId]);

  const tabClass = (selected: boolean) =>
    `flex-1 -mb-px border-b-2 px-1 pt-2 pb-2.5 min-h-[40px] font-mono text-[10px] uppercase flex items-center justify-center gap-1.5 cursor-pointer transition ${
      selected
        ? 'text-white border-[#00f59b]'
        : 'text-[#717588] border-transparent hover:text-[#d3d5de]'
    }`;

  return (
    <>
      {isMobileOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs lg:hidden animate-in fade-in duration-200"
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 right-0 z-50 w-80 max-w-[88vw] bg-[#13151e] border-l border-[#262a39] shadow-2xl p-4 flex flex-col h-full shrink-0 overflow-hidden transition-transform duration-300 ease-in-out
          lg:static lg:inset-auto lg:w-80 lg:translate-x-0 lg:z-auto lg:shadow-none lg:flex
          ${isMobileOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'}`}
      >
        <div role="tablist" className="flex items-stretch border-b border-[#262a39] mb-3 shrink-0">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'search'}
            onClick={() => onModeChange('search')}
            className={tabClass(mode === 'search')}
          >
            <Search className="w-3.5 h-3.5 shrink-0" /> {t('messagePanel.search')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'pins'}
            onClick={() => onModeChange('pins')}
            className={tabClass(mode === 'pins')}
          >
            <Pin className="w-3.5 h-3.5 shrink-0" /> {t('messagePanel.pinned')}{' '}
            <span className="text-[#00f59b]">[ {pins.length} ]</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-9 flex items-center justify-center text-[#717588] hover:text-[#00f59b] transition cursor-pointer touch-manipulation"
            title={t('common.close')}
            aria-label={t('messagePanel.closeThePanel')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode === 'search' ? (
          <>
            <div className="shrink-0">
              <div className="flex items-center gap-2 border border-[#2e3449] focus-within:border-[#00f59b] bg-[#11131b] px-2.5">
                <Search className="w-3.5 h-3.5 text-[#717588] shrink-0" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  maxLength={200}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Escape' && (query ? setQuery('') : onClose())}
                  placeholder={t('messagePanel.searchTheServer')}
                  aria-label={t('shortcuts.searchTheServersMessages')}
                  className="flex-1 min-w-0 bg-transparent outline-none py-2 text-sm text-white placeholder:text-[#585c6e]"
                />
                {loading && (
                  <Loader2 className="w-3.5 h-3.5 text-[#00f59b] animate-spin shrink-0" />
                )}
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    className="-mr-1 w-7 h-7 flex items-center justify-center text-[#717588] hover:text-[#00f59b] transition cursor-pointer shrink-0"
                    title={t('messagePanel.clearTheSearch')}
                    aria-label={t('messagePanel.clearTheSearch')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="mt-1.5 font-mono text-[10px] text-[#717588] leading-relaxed">
                {t('messagePanel.filters')}{' '}
                <span className="text-[#a9adbf]">{t('messagePanel.fromUsername')}</span> ·{' '}
                <span className="text-[#a9adbf]">{t('messagePanel.inChannel')}</span> ·{' '}
                <span className="text-[#a9adbf]">{t('messagePanel.hasLink')}</span>,{' '}
                <span className="text-[#a9adbf]">{t('messagePanel.hasImage')}</span>,{' '}
                <span className="text-[#a9adbf]">{t('messagePanel.hasFile')}</span>
              </p>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto chat-scrollbar mt-2 -mx-1 px-1">
              {results?.length === 0 && !loading && (
                <p className={EMPTY}>{t('messagePanel.noResults')}</p>
              )}
              {results?.map((msg) => (
                <MessageRow
                  key={msg.id}
                  msg={msg}
                  nameOf={nameOf}
                  terms={searchTerms(query)}
                  meta={`#${msg.channelName}`}
                  onClick={() => onJump(msg.channelId, msg.id)}
                />
              ))}
              {nextCursor && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void runSearch(query.trim(), nextCursor)}
                  className="w-full py-3 font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white cursor-pointer disabled:opacity-50"
                >
                  {t('messagePanel.moreResults')}
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto chat-scrollbar -mx-1 px-1">
            {pins.length === 0 &&
              (pinsLoading ? (
                <p className={EMPTY}>{t('messagePanel.loading')}</p>
              ) : (
                <p className={EMPTY}>{t('messagePanel.noPinnedMessagesInThis')}</p>
              ))}
            {pins.map((msg) => (
              <MessageRow
                key={msg.id}
                msg={msg}
                nameOf={nameOf}
                meta={
                  msg.pinnedByName
                    ? t('messagePanel.pinnedBy', { pinnedByName: msg.pinnedByName })
                    : undefined
                }
                onClick={() => onJump(msg.channelId, msg.id)}
                action={
                  <button
                    type="button"
                    onClick={() => onUnpin(msg.id)}
                    className="w-7 h-7 flex items-center justify-center text-[#717588] hover:text-rose-400 transition cursor-pointer md:opacity-0 md:group-hover/row:opacity-100 focus-visible:opacity-100"
                    title={t('messagePanel.unpin')}
                    aria-label={t('messagePanel.unpin')}
                  >
                    <PinOff className="w-3.5 h-3.5" />
                  </button>
                }
              />
            ))}
          </div>
        )}
      </aside>
    </>
  );
}
