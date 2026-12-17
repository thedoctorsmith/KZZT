import { useEffect, useRef } from 'react';
import type { DrawSkin } from '../lib/skinDraw';

/** Skin drawn frame by frame: fills its parent (like object-cover, aligned right). */
export function SkinCanvas({
  draw,
  width,
  height,
  start,
}: {
  draw: DrawSkin;
  width: number;
  height: number;
  start: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const began = performance.now();
    let raf = 0;
    // Off screen (scrolling list, closed panel): no drawing, the animation resumes when it comes back
    let visible = true;
    const observer = new IntersectionObserver(([entry]) => {
      const next = Boolean(entry?.isIntersecting);
      if (next && !visible) raf = requestAnimationFrame(loop);
      visible = next;
    });
    observer.observe(canvas);
    const loop = (now: number) => {
      if (!visible) return;
      raf = requestAnimationFrame(loop);
      const dpr = Math.min(window.devicePixelRatio, 2);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
      const scale = Math.max(w / width, h / height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.setTransform(scale, 0, 0, scale, w - width * scale, (h - height * scale) / 2);
      // `start`: picks up where the still image stops
      draw(ctx, start + Math.max(0, now - began) / 1000);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [draw, width, height, start]);
  return <canvas ref={ref} className="block w-full h-full" />;
}
