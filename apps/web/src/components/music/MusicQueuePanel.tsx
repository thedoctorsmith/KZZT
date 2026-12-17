import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { GripVertical, Loader2, Play, Plus, SkipForward, X } from 'lucide-react';
import type { MusicState, MusicTrack } from '@kzzt/shared';
import { expectedPositionMs, music } from '../../lib/music/musicStore';
import { useToast } from '../../context/ToastContext';
import { MusicEq, fmtTime, logText, thumbUrl, useTicker } from './musicUi';
import { Tooltip } from '../Tooltip';
import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';

const ITEM =
  'relative flex items-center gap-2 py-2 pr-1.5 pl-1 border border-[#2c3144] bg-[#1a1d29] rounded-sm transition-colors hover:border-[#00f59b]/50 group';
const ITEM_BTN =
  'w-6 h-6 max-lg:w-9 max-lg:h-9 flex items-center justify-center rounded text-[#7a7d8d] hover:bg-[#252938] transition cursor-pointer touch-manipulation';
const LABEL = 'font-mono text-[10px] uppercase text-[#717588]';

const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });

/** "File" tab of the right panel: adding links, reorderable queue, log. */
export function MusicQueuePanel({ state }: { state: MusicState }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const channelId = state.channelId;
  const [url, setUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Order shown during and right after a drag and drop, while waiting for the server's answer
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef(new Map<string, HTMLDivElement>());
  const ghostRef = useRef<HTMLDivElement>(null);
  useTicker(state.playing, 1000);

  useEffect(() => setOrder(null), [state.version]);
  useEffect(() => {
    if (!msg) return;
    const timer = setTimeout(() => setMsg(null), 6000);
    return () => clearTimeout(timer);
  }, [msg]);

  const run = async (p: Promise<{ ok: boolean; error?: string }>) => {
    const res = await p;
    if (!res.ok && res.error) toast.error(res.error);
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const value = url.trim();
    if (!value || adding) return;
    setAdding(true);
    const res = await music.add(channelId, value);
    setAdding(false);
    if (res.ok) {
      setUrl('');
      setMsg({ ok: true, text: t('musicQueuePanel.added') });
    } else {
      setMsg({ ok: false, text: `// ${res.error}` });
    }
  };

  const byId = new Map(state.queue.map((track) => [track.id, track]));
  const queue: MusicTrack[] = order
    ? order.map((id) => byId.get(id)).filter((track): track is MusicTrack => !!track)
    : state.queue;

  // ---------- Drag and drop (mouse and finger) ----------
  // The held block follows the pointer, the others move aside smoothly and a dashed frame shows where it
  // will land. Everything goes through styles set directly (no React render on every move).
  const startDrag = (e: ReactPointerEvent, id: string) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const list = listRef.current;
    const ghost = ghostRef.current;
    const ids = queue.map((track) => track.id);
    const from = ids.indexOf(id);
    const els = ids.map((x) => itemRefs.current.get(x));
    if (!list || !ghost || from < 0 || els.some((el) => !el)) return;
    e.preventDefault();
    const items = els as HTMLDivElement[];
    const dragged = items[from]!;
    const n = items.length;
    const tops = items.map((el) => el.offsetTop);
    const heights = items.map((el) => el.offsetHeight);
    // The swap happens as soon as the held block's edge enters its neighbor by 30 %
    const SWAP_AT = 0.3;
    const gap = n > 1 ? tops[1]! - tops[0]! - heights[0]! : 8;
    const step = heights[from]! + gap;
    const contentY = (clientY: number) =>
      clientY - list.getBoundingClientRect().top + list.scrollTop;
    const startY = contentY(e.clientY);
    const ghostTop = (i: number) => (i > from ? tops[i]! + heights[i]! - heights[from]! : tops[i]!);
    let to = from;
    let lastClientY = e.clientY;
    let raf = 0;

    setDragId(id);
    document.body.style.cursor = 'grabbing';
    dragged.style.transition = 'box-shadow 150ms ease';
    dragged.style.zIndex = '5';
    items.forEach((el, i) => {
      if (i !== from) el.style.transition = 'transform 180ms cubic-bezier(0.2, 0, 0, 1)';
    });
    Object.assign(ghost.style, {
      display: 'block',
      top: `${tops[from]}px`,
      height: `${heights[from]}px`,
    });

    const update = () => {
      raf = 0;
      const minDy = tops[0]! - tops[from]!;
      const maxDy = tops[n - 1]! + heights[n - 1]! - (tops[from]! + heights[from]!);
      const dy = Math.max(minDy, Math.min(maxDy, contentY(lastClientY) - startY));
      dragged.style.transform = `translateY(${dy}px) scale(1.02)`;
      const draggedTop = tops[from]! + dy;
      const draggedBottom = draggedTop + heights[from]!;
      let item = from;
      for (let i = from + 1; i < n; i++)
        if (draggedBottom > tops[i]! + heights[i]! * SWAP_AT) item++;
      for (let i = from - 1; i >= 0; i--)
        if (draggedTop < tops[i]! + heights[i]! * (1 - SWAP_AT)) item--;
      if (item === to) return;
      to = item;
      items.forEach((el, i) => {
        if (i === from) return;
        const shift =
          from < to && i > from && i <= to ? -step : to < from && i >= to && i < from ? step : 0;
        el.style.transform = shift ? `translateY(${shift}px)` : '';
      });
      ghost.style.top = `${ghostTop(to)}px`;
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    const move = (ev: PointerEvent) => {
      lastClientY = ev.clientY;
      schedule();
    };
    // Automatic scrolling near the edges of the list
    const scroller = setInterval(() => {
      const r = list.getBoundingClientRect();
      const speed = lastClientY < r.top + 40 ? -8 : lastClientY > r.bottom - 40 ? 8 : 0;
      if (!speed) return;
      list.scrollTop += speed;
      schedule();
    }, 16);

    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      clearInterval(scroller);
      if (raf) cancelAnimationFrame(raf);
      document.body.style.cursor = '';
      // The block slides into place, then the displayed order changes without a visible jump
      dragged.style.transition = 'transform 160ms cubic-bezier(0.2, 0, 0, 1)';
      dragged.style.transform = `translateY(${ghostTop(to) - tops[from]!}px)`;
      setTimeout(() => {
        items.forEach((el) => {
          el.style.transition = '';
          el.style.transform = '';
          el.style.zIndex = '';
        });
        ghost.style.display = 'none';
        setDragId(null);
        if (to === from) return;
        const next = [...ids];
        next.splice(from, 1);
        next.splice(to, 0, id);
        setOrder(next);
        void music.move(channelId, id, to).then((res) => {
          if (!res.ok) {
            setOrder(null);
            toast.error(res.error);
          }
        });
      }, 170);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  const c = state.current;
  const known = state.queue
    .filter((item) => item.durationSec)
    .reduce((s, item) => s + (item.durationSec ?? 0), 0);
  const unknown = state.queue.some((item) => !item.durationSec);

  return (
    <div className="flex flex-col gap-3 flex-1 min-h-0">
      <form
        onSubmit={add}
        className="flex gap-1.5 border border-[#2e3449] bg-[#1b1e2a] p-1 transition focus-within:border-[#00f59b] focus-within:shadow-[0_0_16px_rgba(var(--theme-color-rgb,0,245,155),0.15)] shrink-0"
      >
        <input
          type="text"
          inputMode="url"
          autoComplete="off"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t('musicQueuePanel.pasteAYoutubeLink')}
          aria-label={t('musicQueuePanel.youtubeLinkToAdd')}
          className="flex-1 min-w-0 bg-transparent outline-none text-white font-mono text-base sm:text-[11px] px-1.5 placeholder:text-[#5a5d70] placeholder:uppercase placeholder:text-[11px]"
        />
        <Tooltip content={t('musicQueuePanel.addToTheQueue')}>
          <button
            type="submit"
            disabled={adding || !url.trim()}
            aria-label={t('musicQueuePanel.addToTheQueue')}
            className="clip-chamfer-xs w-9 h-9 flex items-center justify-center shrink-0 bg-[#00f59b] hover:bg-white text-black transition neon-glow cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
          >
            {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          </button>
        </Tooltip>
      </form>
      {msg && (
        <p
          role="status"
          className={`font-mono text-[10px] -mt-1.5 ${msg.ok ? 'text-[#00f59b]' : 'text-rose-400'}`}
        >
          {msg.text}
        </p>
      )}

      {c && (
        <div className="flex flex-col gap-2 shrink-0">
          <span className={LABEL}>{t('musicQueuePanel.nowPlaying')}</span>
          <div
            className={`${ITEM} pl-2.5 border-[#00f59b]/50 bg-[#00f59b]/10 shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.1)]`}
          >
            <MusicEq paused={!state.playing} />
            <div className="flex-1 min-w-0 flex flex-col gap-0.5">
              <p className="text-xs font-semibold leading-snug text-white truncate">{c.title}</p>
              {c.author && (
                <p className="text-[11px] leading-snug text-[#8e92a4] truncate">{c.author}</p>
              )}
              <p className="font-mono text-[9px] uppercase text-[#717486] truncate">
                {c.addedBy?.username ?? t('musicQueuePanel.deletedUser')} ·{' '}
                {fmtTime(expectedPositionMs(state) / 1000)} / {fmtTime(c.durationSec)}
              </p>
            </div>
            <Tooltip content={t('musicQueuePanel.skipToTheNext')}>
              <button
                type="button"
                onClick={() => run(music.skip(channelId, c.id))}
                aria-label={t('musicQueuePanel.skipToTheNext')}
                className={`${ITEM_BTN} hover:text-[#00f59b]`}
              >
                <SkipForward className="w-3.5 h-3.5 fill-current" />
              </button>
            </Tooltip>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between shrink-0">
        <span className={LABEL}>
          {t('musicQueuePanel.upNext')}{' '}
          <span className="text-[#00f59b]">[ {state.queue.length} ]</span>
        </span>
        {known > 0 && (
          <span className={LABEL}>
            {fmtTime(known)}
            {unknown ? '+' : ''}
          </span>
        )}
      </div>

      <div
        ref={listRef}
        className={`relative flex flex-col gap-2 flex-1 min-h-0 overflow-y-auto chat-scrollbar pr-0.5 ${dragId ? 'select-none' : ''}`}
      >
        {/* Landing slot during a drag and drop */}
        <div
          ref={ghostRef}
          aria-hidden="true"
          className="absolute left-0 right-0.5 hidden border border-dashed border-[#00f59b]/60 bg-[#00f59b]/5 rounded-sm pointer-events-none transition-[top] duration-150 ease-out"
        />
        {queue.length === 0 ? (
          <div className="border border-dashed border-[#2c3144] p-4 font-mono text-[10px] uppercase text-[#717588] text-center leading-relaxed">
            {t('musicQueuePanel.nothingUpNext')}
            <br />
            {t('musicQueuePanel.pasteAYoutubeLinkAbove')}
          </div>
        ) : (
          queue.map((item, i) => (
            <div
              key={item.id}
              ref={(el) => {
                if (el) itemRefs.current.set(item.id, el);
                else itemRefs.current.delete(item.id);
              }}
              className={`${ITEM} ${dragId === item.id ? 'border-[#00f59b] bg-[#20243a] shadow-[0_8px_24px_rgba(0,0,0,0.5),0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.25)] z-[1]' : ''}`}
            >
              {/* No Tooltip component here: the row moves under the pointer and the bubble would stay on screen */}
              <span
                onPointerDown={(e) => startDrag(e, item.id)}
                aria-label={t('musicQueuePanel.move')}
                title={dragId ? undefined : t('musicQueuePanel.dragToMove')}
                className="w-5 self-stretch flex items-center justify-center text-[#484a58] hover:text-[#00f59b] cursor-grab active:cursor-grabbing touch-none shrink-0"
              >
                <GripVertical className="w-3.5 h-3.5" />
              </span>
              <span className="relative w-8 h-8 shrink-0 border border-white/10 bg-[#11131a] overflow-hidden">
                <img
                  src={thumbUrl(item.videoId)}
                  alt=""
                  loading="lazy"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <span className="absolute left-0 bottom-0 px-0.5 bg-black/80 font-mono text-[8px] leading-tight text-white">
                  {String(i + 2).padStart(2, '0')}
                </span>
              </span>
              <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                <p className="text-xs font-semibold leading-snug text-white truncate">
                  {item.title}
                </p>
                {item.author && (
                  <p className="text-[11px] leading-snug text-[#8e92a4] truncate">{item.author}</p>
                )}
                <p className="font-mono text-[9px] uppercase text-[#717486] truncate">
                  {item.addedBy?.username ?? t('musicQueuePanel.deletedUser')} ·{' '}
                  {fmtTime(item.durationSec)}
                </p>
              </div>
              <div className="flex flex-col max-lg:flex-row gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 max-lg:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
                <Tooltip content={t('musicQueuePanel.playNow')}>
                  <button
                    type="button"
                    onClick={() => run(music.playNow(channelId, item.id))}
                    aria-label={t('musicQueuePanel.playNow')}
                    className={`${ITEM_BTN} hover:text-[#00f59b]`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>
                </Tooltip>
                <Tooltip content={t('musicQueuePanel.removeFromTheQueue')}>
                  <button
                    type="button"
                    onClick={() => run(music.remove(channelId, item.id))}
                    aria-label={t('musicQueuePanel.removeFromTheQueue')}
                    className={`${ITEM_BTN} hover:text-rose-400`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </Tooltip>
              </div>
            </div>
          ))
        )}
      </div>

      {state.log.length > 0 && (
        <div className="border-t border-[#262a39] pt-2.5 flex flex-col gap-1 shrink-0">
          <span className={`${LABEL} mb-0.5`}>{t('musicQueuePanel.log')}</span>
          {state.log.slice(0, 3).map((l) => (
            <p key={l.id} className="font-mono text-[9px] uppercase text-[#5e6175] truncate">
              {hhmm(l.at)}{' '}
              {l.actor ? (
                <b className="text-[#8e92a4] font-medium">{l.actor.username}</b>
              ) : (
                <b className="text-[#8e92a4] font-medium">KZZT</b>
              )}{' '}
              {logText(l)}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
