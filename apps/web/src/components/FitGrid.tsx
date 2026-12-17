import React from 'react';
import { useElementSize } from '../hooks/useElementSize';
import { fitGrid, type GridFit } from '../lib/fitGrid';

/** Grid that fills its whole area without scrolling: blocks shrink when there are many people. */
export function FitGrid({
  count,
  gap,
  minTileWidth,
  maxTileWidth,
  className,
  children,
}: {
  count: number;
  gap: number;
  minTileWidth: number;
  maxTileWidth: number;
  className?: string;
  children: (fit: GridFit) => React.ReactNode;
}) {
  const [ref, size] = useElementSize<HTMLDivElement>();
  const fit = fitGrid(count, size.width, size.height, gap, minTileWidth, maxTileWidth);
  return (
    <div ref={ref} className={className}>
      {size.width > 0 && (
        <div
          className="grid h-full content-center justify-center"
          style={{ gap, gridTemplateColumns: `repeat(${fit.cols}, ${fit.tileWidth}px)` }}
        >
          {children(fit)}
        </div>
      )}
    </div>
  );
}
