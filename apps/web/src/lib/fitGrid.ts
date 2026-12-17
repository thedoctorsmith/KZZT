// Layout of a grid of 16/9 blocks that fits an area without scrolling (like Discord or Meet calls).

const ASPECT = 16 / 9;

export interface GridFit {
  cols: number;
  tileWidth: number;
  tileHeight: number;
  /** Blocks shown; if some are missing, a "+N" cell is added (hidden > 0) */
  visible: number;
  hidden: number;
}

/** Column count giving the largest blocks for `n` cells. */
function bestColumns(n: number, width: number, height: number, gap: number) {
  let best = { cols: 1, tileWidth: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const byWidth = (width - gap * (cols - 1)) / cols;
    const byHeight = ((height - gap * (rows - 1)) / rows) * ASPECT;
    const tileWidth = Math.min(byWidth, byHeight);
    if (tileWidth > best.tileWidth) best = { cols, tileWidth };
  }
  return best;
}

/**
 * Largest possible blocks for `count` participants. If the blocks drop below `minTileWidth`,
 * fewer are shown and the last cell becomes "+N".
 */
export function fitGrid(
  count: number,
  width: number,
  height: number,
  gap: number,
  minTileWidth: number,
  maxTileWidth: number,
): GridFit {
  let slots = Math.max(count, 1);
  let best = bestColumns(slots, width, height, gap);
  while (slots > 2 && best.tileWidth < minTileWidth) {
    slots--;
    best = bestColumns(slots, width, height, gap);
  }
  const tileWidth = Math.max(0, Math.floor(Math.min(best.tileWidth, maxTileWidth)));
  const visible = slots < count ? slots - 1 : count;
  return {
    cols: best.cols,
    tileWidth,
    tileHeight: Math.floor(tileWidth / ASPECT),
    visible,
    hidden: count - visible,
  };
}

/** Tiles of a fixed-width horizontal bar: how many to show before the "+N" cell. */
export function fitStrip(
  count: number,
  width: number,
  tileWidth: number,
  gap: number,
): { visible: number; hidden: number } {
  const capacity = Math.max(1, Math.floor((width + gap) / (tileWidth + gap)));
  const visible = count > capacity ? capacity - 1 : count;
  return { visible, hidden: count - visible };
}
