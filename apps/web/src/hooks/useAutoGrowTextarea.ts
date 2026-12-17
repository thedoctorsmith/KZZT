import React, { useEffect } from 'react';

const MAX_TEXTAREA_HEIGHT = 220;

/** Automatically adjusts the height of a message field (multi-line). */
export function useAutoGrowTextarea(
  ref: React.RefObject<HTMLTextAreaElement | null>,
  value: string,
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT);
    el.style.height = `${nextHeight}px`;
  }, [value]);
}
