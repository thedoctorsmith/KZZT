import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Search, Loader2, Sparkles, X, Clock, Film } from 'lucide-react';
import type { GifSearchResult } from '@kzzt/shared';
import { EMOJI_CATEGORIES, EmojiItem } from '../data/emojis';
import { API_BASE_URL, fetchWithAuth } from '../lib/api';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

interface EmojiGifPickerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectEmoji: (emoji: string) => void;
  onSelectGif?: (gifUrl: string) => void;
  hideGifs?: boolean;
  anchorRect?: { top: number; right: number; bottom: number; left: number } | null;
  title?: string;
  /** Tab shown on every open (GIF button: straight to GIFs) */
  initialTab?: 'emoji' | 'gif';
}

type GifItem = GifSearchResult;

const GIF_SEARCH_MIN_LENGTH = 3;

const STORAGE_RECENT_KEY = 'dk_recent_emojis';

export function EmojiGifPicker({
  isOpen,
  onClose,
  onSelectEmoji,
  onSelectGif,
  hideGifs = false,
  anchorRect,
  title,
  initialTab,
}: EmojiGifPickerProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'emoji' | 'gif'>(initialTab ?? 'emoji');
  useEffect(() => {
    if (isOpen && initialTab && !hideGifs) setActiveTab(initialTab);
  }, [isOpen, initialTab, hideGifs]);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredEmoji, setHoveredEmoji] = useState<EmojiItem | null>(null);
  const [recentEmojis, setRecentEmojis] = useState<string[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string>('smileys');

  // GIF state
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [isLoadingGifs, setIsLoadingGifs] = useState(false);
  const [gifError, setGifError] = useState<string | null>(null);
  // Search actually sent: empty while there are fewer than 3 letters (no request on every keystroke)
  const gifQuery =
    searchQuery.trim().length >= GIF_SEARCH_MIN_LENGTH
      ? searchQuery.trim().toLowerCase().replace(/\s+/g, ' ')
      : '';

  const containerRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  // Dynamic popover positioning when opened from an anchor (e.g. reacting to a message)
  const popoverStyle = useMemo<React.CSSProperties>(() => {
    if (!anchorRect || typeof window === 'undefined') return {};
    if (window.innerWidth < 640) return {};

    const pickerWidth = 425;
    const pickerHeight = 440;
    const margin = 12;

    // Horizontal position:
    // If the anchor is in the right half of the screen (e.g. a message's hover bar), align the popover's right edge
    // If the anchor is in the left half (e.g. the "+" reaction button under a message), align the left edge
    const anchorCenterX = (anchorRect.left + anchorRect.right) / 2;
    let left: number | undefined;
    let right: number | undefined;

    if (anchorCenterX > window.innerWidth / 2) {
      let r = window.innerWidth - anchorRect.right;
      if (r < margin) r = margin;
      if (r + pickerWidth > window.innerWidth - margin) {
        r = Math.max(margin, window.innerWidth - pickerWidth - margin);
      }
      right = r;
    } else {
      let l = anchorRect.left;
      if (l < margin) l = margin;
      if (l + pickerWidth > window.innerWidth - margin) {
        l = Math.max(margin, window.innerWidth - pickerWidth - margin);
      }
      left = l;
    }

    // Vertical position:
    // Prefer opening below the button, unless there is not enough room at the bottom
    const spaceBelow = window.innerHeight - anchorRect.bottom;
    const spaceAbove = anchorRect.top;

    let top: number | undefined;
    let bottom: number | undefined;

    if (spaceBelow >= pickerHeight + margin) {
      // Enough room below
      top = anchorRect.bottom + 6;
    } else if (spaceAbove >= pickerHeight + margin) {
      // Not enough room below -> open upward
      bottom = window.innerHeight - anchorRect.top + 6;
    } else {
      // Tight vertical space: fit the popover in the viewport as well as possible
      top = Math.max(margin, window.innerHeight - pickerHeight - margin);
    }

    return {
      position: 'fixed',
      ...(top !== undefined ? { top: `${top}px`, bottom: 'auto' } : {}),
      ...(bottom !== undefined ? { bottom: `${bottom}px`, top: 'auto' } : {}),
      ...(left !== undefined ? { left: `${left}px`, right: 'auto' } : {}),
      ...(right !== undefined ? { right: `${right}px`, left: 'auto' } : {}),
      width: `${pickerWidth}px`,
      height: `${pickerHeight}px`,
      maxHeight: `${pickerHeight}px`,
      zIndex: 60,
    };
  }, [anchorRect]);

  // Temporarily disable page scrolling while the popover picker is open
  useEffect(() => {
    if (!isOpen || !anchorRect) return;

    const preventScrollOutside = (e: WheelEvent | TouchEvent) => {
      if (containerRef.current && containerRef.current.contains(e.target as Node)) {
        return; // Scrolling inside the emoji list keeps working
      }
      e.preventDefault();
    };

    window.addEventListener('wheel', preventScrollOutside, { passive: false });
    window.addEventListener('touchmove', preventScrollOutside, { passive: false });

    return () => {
      window.removeEventListener('wheel', preventScrollOutside);
      window.removeEventListener('touchmove', preventScrollOutside);
    };
  }, [isOpen, anchorRect]);

  // Load recent emojis from local storage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_RECENT_KEY);
      if (saved) {
        setRecentEmojis(JSON.parse(saved));
      }
    } catch {
      // Ignorer
    }
  }, []);

  // Close on outside click and Escape
  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }

    function handleClickOutside(e: MouseEvent) {
      // GIF / emoji buttons of the composer: they close the picker or switch tabs themselves
      if ((e.target as Element | null)?.closest?.('[data-picker-toggle]')) return;
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  // Load GIFs (trending, or debounced search)
  useEffect(() => {
    if (!isOpen || activeTab !== 'gif') return;

    const timer = setTimeout(
      async () => {
        setIsLoadingGifs(true);
        setGifError(null);
        try {
          // The GIPHY key stays on the server: the KZZT API queries GIPHY for the app.
          // Limited free quota: only search from 3 letters on (otherwise, the trending GIFs).
          const query = gifQuery.slice(0, 100);
          const endpoint = query
            ? `${API_BASE_URL}/api/gifs/search?q=${encodeURIComponent(query)}`
            : `${API_BASE_URL}/api/gifs/trending`;

          const res = await fetchWithAuth(endpoint);
          if (res.ok) {
            setGifs((await res.json()) as GifItem[]);
          } else {
            setGifs([]);
            setGifError(
              res.status === 429
                ? i18n.t('emojiGifPicker.gifQuotaReachedTryAgain')
                : i18n.t('emojiGifPicker.gifsUnavailableRightNow'),
            );
          }
        } catch (err) {
          console.warn('Erreur chargement GIFs Giphy:', err);
          setGifs([]);
          setGifError(i18n.t('emojiGifPicker.gifsUnavailableRightNow'));
        } finally {
          setIsLoadingGifs(false);
        }
      },
      gifQuery ? 700 : 0,
    );

    return () => clearTimeout(timer);
  }, [isOpen, activeTab, gifQuery]);

  // Filter emojis by the search
  const searchResults = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return null;

    const results: EmojiItem[] = [];
    for (const cat of EMOJI_CATEGORIES) {
      for (const item of cat.emojis) {
        if (
          item.name.toLowerCase().includes(q) ||
          item.keywords.some((k) => k.toLowerCase().includes(q))
        ) {
          results.push(item);
        }
      }
    }
    return results;
  }, [searchQuery]);

  // Pick an emoji
  const handleEmojiClick = (item: EmojiItem) => {
    onSelectEmoji(item.emoji);

    // Update the recent ones
    setRecentEmojis((prev) => {
      const updated = [item.emoji, ...prev.filter((e) => e !== item.emoji)].slice(0, 18);
      try {
        localStorage.setItem(STORAGE_RECENT_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // Smooth scroll to a category
  const scrollToCategory = (categoryId: string) => {
    setActiveCategoryId(categoryId);
    const container = scrollAreaRef.current;
    if (!container) return;

    if (categoryId === 'recent') {
      container.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const target = document.getElementById(`emoji-cat-${categoryId}`);
    if (target) {
      const offsetTop = target.offsetTop - container.offsetTop;
      container.scrollTo({ top: Math.max(0, offsetTop - 6), behavior: 'smooth' });
    }
  };

  // Scroll spy: detect the visible category
  const handleScroll = () => {
    if (!scrollAreaRef.current || searchQuery) return;
    const container = scrollAreaRef.current;
    const containerTop = container.scrollTop;

    // At the very top, with recent emojis
    if (containerTop < 40 && recentEmojis.length > 0) {
      setActiveCategoryId('recent');
      return;
    }

    // Reached the very bottom
    if (container.scrollHeight - container.scrollTop - container.clientHeight < 25) {
      const last = EMOJI_CATEGORIES[EMOJI_CATEGORIES.length - 1];
      if (last) setActiveCategoryId(last.id);
      return;
    }

    // Walk through the categories
    let currentId = EMOJI_CATEGORIES[0]?.id || 'smileys';
    for (const cat of EMOJI_CATEGORIES) {
      const el = document.getElementById(`emoji-cat-${cat.id}`);
      if (el) {
        const offsetTop = el.offsetTop - container.offsetTop;
        if (offsetTop <= containerTop + 60) {
          currentId = cat.id;
        }
      }
    }
    setActiveCategoryId(currentId);
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Dark backdrop on mobile only */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-xs z-40 sm:hidden animate-in fade-in duration-150"
        aria-hidden="true"
      />

      <div
        ref={containerRef}
        style={popoverStyle}
        className={
          anchorRect
            ? 'fixed inset-x-0 bottom-0 z-50 h-[480px] max-h-[75dvh] bg-[#161822] border-t border-[#2c3144] shadow-[0_-12px_40px_rgba(0,0,0,0.85)] flex flex-col pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] sm:pb-0 rounded-t-2xl animate-in slide-in-from-bottom duration-200 select-none sm:rounded-none sm:border sm:shadow-[0_25px_60px_rgba(0,0,0,0.7)] sm:inset-auto sm:left-auto sm:right-auto sm:top-auto sm:bottom-auto'
            : 'fixed inset-x-0 bottom-0 z-50 h-[480px] max-h-[75dvh] bg-[#161822] border-t border-[#2c3144] shadow-[0_-12px_40px_rgba(0,0,0,0.85)] flex flex-col pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] sm:pb-0 rounded-t-2xl animate-in slide-in-from-bottom duration-200 select-none sm:fixed-none sm:absolute sm:inset-auto sm:bottom-full sm:mb-2 sm:-right-8 md:right-0 sm:w-[425px] sm:max-w-[425px] sm:h-[480px] sm:max-h-[70vh] sm:rounded-none sm:border sm:shadow-[0_25px_60px_rgba(0,0,0,0.7)]'
        }
      >
        {/* Green neon top accent */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent rounded-t-2xl sm:rounded-none pointer-events-none" />

        {/* Top tab bar / title when hideGifs */}
        <div className="flex items-center justify-between border-b border-[#262a39] bg-[#141620] px-3.5 py-2 sm:pt-2.5 sm:pb-2 shrink-0">
          {hideGifs ? (
            <div className="flex items-center gap-2">
              <span className="font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider text-[#00f59b]">
                {title || t('emojiGifPicker.reactionsEmojis')}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('emoji');
                  setSearchQuery('');
                }}
                className={`h-9 px-4 font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider transition cursor-pointer clip-chamfer flex items-center justify-center touch-manipulation ${
                  activeTab === 'emoji'
                    ? 'bg-[#00f59b] text-black shadow-[0_0_8px_#00f59b]'
                    : 'text-[#7e8295] hover:text-white hover:bg-[#1e2230]'
                }`}
              >
                {t('emojiGifPicker.emojis')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('gif');
                  setSearchQuery('');
                }}
                className={`h-9 px-4 font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider transition cursor-pointer clip-chamfer flex items-center justify-center touch-manipulation ${
                  activeTab === 'gif'
                    ? 'bg-[#00f59b] text-black shadow-[0_0_8px_#00f59b]'
                    : 'text-[#7e8295] hover:text-white hover:bg-[#1e2230]'
                }`}
              >
                {t('emojiGifPicker.gifs')}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center text-[#8e92a4] hover:text-[#00f59b] active:text-[#00f59b] transition cursor-pointer rounded-sm touch-manipulation"
            title={t('common.close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search field */}
        <div className="p-2.5 border-b border-[#262a39] bg-[#171924] shrink-0">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#5f6377] absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                hideGifs || activeTab === 'emoji'
                  ? t('emojiGifPicker.searchAnEmojiEG')
                  : t('emojiGifPicker.searchAGifOnGiphy')
              }
              className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] pl-8 pr-3 py-2 sm:py-1.5 text-base sm:text-xs text-white placeholder-[#525568] outline-none font-mono transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 text-[#636677] hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Contenu principal */}
        {activeTab === 'emoji' ? (
          <div className="flex-1 flex min-h-0">
            {/* Category sidebar on the left */}
            {!searchQuery && (
              <aside className="w-10 bg-[#141620] border-r border-[#262a39] flex flex-col items-center py-1.5 sm:py-2 gap-1 sm:gap-1.5 shrink-0 overflow-y-auto">
                {recentEmojis.length > 0 && (
                  <button
                    type="button"
                    onClick={() => scrollToCategory('recent')}
                    title={t('emojiGifPicker.frequentlyUsed')}
                    className={`w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center transition cursor-pointer text-sm sm:text-xs rounded touch-manipulation ${
                      activeCategoryId === 'recent'
                        ? 'text-[#00f59b] bg-[#00f59b]/15 border border-[#00f59b]/40'
                        : 'text-[#636677] hover:text-white hover:bg-[#141620]'
                    }`}
                  >
                    <Clock className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                )}

                {EMOJI_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => scrollToCategory(cat.id)}
                    title={cat.name}
                    className={`w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center transition-all duration-150 cursor-pointer rounded touch-manipulation ${
                      activeCategoryId === cat.id
                        ? 'border border-[#00f59b]/60 bg-[#00f59b]/20 scale-105 shadow-[0_0_10px_rgba(var(--theme-color-rgb,0,245,155),0.25)] grayscale-0 opacity-100'
                        : 'grayscale opacity-40 hover:grayscale-0 hover:opacity-100 hover:bg-[#141620]'
                    }`}
                  >
                    <span className="text-base sm:text-xs select-none">{cat.icon}</span>
                  </button>
                ))}
              </aside>
            )}

            {/* Scrollable emoji grid */}
            <div
              ref={scrollAreaRef}
              onScroll={handleScroll}
              className="flex-1 overflow-y-auto px-3 pb-3 pt-0"
            >
              {/* Search results */}
              {searchResults ? (
                <div className="pt-2">
                  <div className="sticky top-0 z-10 bg-[#161822] -mx-3 px-3 py-1.5 border-b border-[#262a39]/70 shadow-[0_2px_6px_rgba(0,0,0,0.3)] mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] text-[#00f59b] uppercase tracking-wider font-semibold">
                      {t('emojiGifPicker.searchResults')}
                      {searchResults.length})
                    </span>
                  </div>
                  {searchResults.length === 0 ? (
                    <div className="py-8 text-center font-mono text-xs text-[#5f6377]">
                      {t('emojiGifPicker.noEmojiFoundFor')}
                      {searchQuery}"
                    </div>
                  ) : (
                    <div className="grid grid-cols-6 sm:grid-cols-8 gap-1 sm:gap-1 justify-items-center">
                      {searchResults.map((item) => (
                        <button
                          key={`${item.name}-${item.emoji}`}
                          type="button"
                          onClick={() => handleEmojiClick(item)}
                          onMouseEnter={() => setHoveredEmoji(item)}
                          onMouseLeave={() => setHoveredEmoji(null)}
                          className="w-10 h-10 sm:w-10 sm:h-10 flex items-center justify-center text-2xl sm:text-[28px] leading-none hover:bg-[#23273a] hover:scale-115 active:bg-[#00f59b]/25 active:scale-125 transition-all duration-100 cursor-pointer rounded-md touch-manipulation select-none"
                        >
                          {item.emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Frequently used section */}
                  {recentEmojis.length > 0 && (
                    <div id="emoji-cat-recent" className="mb-3">
                      <div className="sticky top-0 z-10 bg-[#161822] -mx-3 px-3 py-1.5 border-b border-[#262a39]/70 shadow-[0_2px_6px_rgba(0,0,0,0.3)] mb-2 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#00f59b]" />
                        <span className="font-mono text-[10px] text-[#717588] uppercase tracking-wider font-semibold">
                          {t('emojiGifPicker.frequentlyUsed2')}
                        </span>
                      </div>
                      <div className="grid grid-cols-6 sm:grid-cols-8 gap-1 sm:gap-1 justify-items-center">
                        {recentEmojis.map((emojiChar, idx) => (
                          <button
                            key={`recent-${idx}`}
                            type="button"
                            onClick={() =>
                              handleEmojiClick({ emoji: emojiChar, name: 'recent', keywords: [] })
                            }
                            onMouseEnter={() =>
                              setHoveredEmoji({ emoji: emojiChar, name: 'recent', keywords: [] })
                            }
                            onMouseLeave={() => setHoveredEmoji(null)}
                            className="w-10 h-10 sm:w-10 sm:h-10 flex items-center justify-center text-2xl sm:text-[28px] leading-none hover:bg-[#23273a] hover:scale-115 active:bg-[#00f59b]/25 active:scale-125 transition-all duration-100 cursor-pointer rounded-md touch-manipulation select-none"
                          >
                            {emojiChar}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Regular categories */}
                  {EMOJI_CATEGORIES.map((cat) => (
                    <div key={cat.id} id={`emoji-cat-${cat.id}`} className="mb-3">
                      <div className="sticky top-0 z-10 bg-[#161822] -mx-3 px-3 py-1.5 border-b border-[#262a39]/70 shadow-[0_2px_6px_rgba(0,0,0,0.3)] mb-2 flex items-center gap-1.5">
                        <span className="text-xs">{cat.icon}</span>
                        <span className="font-mono text-[10px] text-[#717588] uppercase tracking-wider font-semibold">
                          {cat.name}
                        </span>
                      </div>
                      <div className="grid grid-cols-6 sm:grid-cols-8 gap-1 sm:gap-1 justify-items-center">
                        {cat.emojis.map((item) => (
                          <button
                            key={item.name}
                            type="button"
                            onClick={() => handleEmojiClick(item)}
                            onMouseEnter={() => setHoveredEmoji(item)}
                            onMouseLeave={() => setHoveredEmoji(null)}
                            className="w-10 h-10 sm:w-10 sm:h-10 flex items-center justify-center text-2xl sm:text-[28px] leading-none hover:bg-[#23273a] hover:scale-115 active:bg-[#00f59b]/25 active:scale-125 transition-all duration-100 cursor-pointer rounded-md touch-manipulation select-none"
                          >
                            {item.emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        ) : (
          /* Onglet GIF */
          <div className="flex-1 overflow-y-auto p-3">
            {searchQuery.trim().length > 0 && !gifQuery && (
              <p className="mb-2 font-mono text-[10px] text-[#5c6074]">
                {t('emojiGifPicker.n3LettersMinimumToSearch')}
              </p>
            )}
            {isLoadingGifs ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 font-mono text-xs text-[#636677]">
                <Loader2 className="w-6 h-6 animate-spin text-[#00f59b]" />
                <span>{t('emojiGifPicker.loadingGifsFromGiphy')}</span>
              </div>
            ) : gifs.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 font-mono text-xs text-[#5c6074]">
                <Film className="w-8 h-8 text-[#2c3042]" />
                <span>{gifError || t('emojiGifPicker.noGifFound')}</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {gifs.map((gif) => (
                  <div
                    key={gif.id}
                    onClick={() => onSelectGif?.(gif.originalUrl)}
                    className="group relative h-28 bg-[#1f2331] border border-[#2c3144] hover:border-[#00f59b] overflow-hidden cursor-pointer transition-all duration-200"
                  >
                    <img
                      src={gif.previewUrl}
                      alt={gif.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center font-['Space_Grotesk'] font-bold text-[10px] text-[#00f59b] tracking-wider uppercase backdrop-blur-[1px]">
                      {t('emojiGifPicker.send')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Preview bar at the bottom */}
        {/* Phone: no hover, the emoji detail row is hidden */}
        <footer
          className={`h-10 border-t border-[#262a39] bg-[#141620] px-3 items-center justify-between font-mono text-xs shrink-0 ${activeTab === 'emoji' ? 'hidden sm:flex' : 'flex'}`}
        >
          {activeTab === 'emoji' ? (
            hoveredEmoji ? (
              <div className="flex items-center gap-2">
                <span className="text-2xl leading-none">{hoveredEmoji.emoji}</span>
                <span className="text-white font-bold">:{hoveredEmoji.name}:</span>
              </div>
            ) : (
              <span className="text-[#56596b] text-[11px]">
                {t('emojiGifPicker.hoverAnEmojiForDetails')}
              </span>
            )
          ) : (
            <div className="flex items-center gap-2 text-[#56596b] text-[11px]">
              <Sparkles className="w-3 h-3 text-[#00f59b]" />
              <span>{t('emojiGifPicker.poweredByGiphyApi')}</span>
            </div>
          )}
        </footer>
      </div>
    </>
  );
}
