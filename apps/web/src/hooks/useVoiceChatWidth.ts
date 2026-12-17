import type React from 'react';
import { useCallback, useRef, useState } from 'react';

const STORAGE_KEY = 'kzzt_voice_chat_width';
const MIN_WIDTH = 360;
const MAX_WIDTH = 640;
const DEFAULT_WIDTH = 420;

/**
 * Width of the voice channel chat (panel laid over the stage, on the right): mouse handle,
 * double-click to go back to the default width, remembered on the device.
 * While dragging, only the `--voice-chat-width` CSS variable of `containerRef` changes (no render).
 */
export function useVoiceChatWidth() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(() => {
    try {
      const saved = parseInt(localStorage.getItem(STORAGE_KEY) ?? '', 10);
      if (saved >= MIN_WIDTH && saved <= MAX_WIDTH) return saved;
    } catch {}
    return DEFAULT_WIDTH;
  });
  const [isResizing, setIsResizing] = useState(false);
  const widthRef = useRef(width);
  widthRef.current = width;

  const save = (w: number) => {
    setWidth(w);
    containerRef.current?.style.setProperty('--voice-chat-width', `${w}px`);
    try {
      localStorage.setItem(STORAGE_KEY, String(w));
    } catch {}
  };

  const startResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = widthRef.current;
    let current = startWidth;
    setIsResizing(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: MouseEvent) => {
      // Panel anchored to the right: dragging left widens it
      current = Math.min(
        MAX_WIDTH,
        Math.max(MIN_WIDTH, Math.round(startWidth - (ev.clientX - startX))),
      );
      containerRef.current?.style.setProperty('--voice-chat-width', `${current}px`);
    };
    const onUp = () => {
      setIsResizing(false);
      save(current);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, []);

  const resetWidth = useCallback(() => save(DEFAULT_WIDTH), []);

  return {
    voiceChatWidth: width,
    isResizingVoiceChat: isResizing,
    voiceChatContainerRef: containerRef,
    startResizeVoiceChat: startResize,
    resetVoiceChatWidth: resetWidth,
  };
}
