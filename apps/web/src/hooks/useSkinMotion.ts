import { useEffect, useState, type RefObject } from 'react';

/** True when a skin should move: always if `always`, otherwise on hover of its row ("group" ancestor). */
export function useSkinMotion(ref: RefObject<HTMLElement | null>, always: boolean): boolean {
  const [hovered, setHovered] = useState(false);
  useEffect(() => {
    const host = ref.current?.parentElement?.closest('.group') ?? ref.current?.parentElement;
    if (always || !host || !window.matchMedia('(hover: hover)').matches) return;
    const enter = () => setHovered(true);
    const leave = () => setHovered(false);
    host.addEventListener('mouseenter', enter);
    host.addEventListener('mouseleave', leave);
    return () => {
      host.removeEventListener('mouseenter', enter);
      host.removeEventListener('mouseleave', leave);
    };
  }, [ref, always]);
  return (always || hovered) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
