export function isMarkdownFile(fileName: string): boolean {
  return fileName.toLowerCase().endsWith('.md');
}

/** The drawer keeps at least `min` px, and leaves `keepFree` px of the window for the sidebar and chat. */
export const DRAWER_WIDTH = { min: 320, keepFree: 360, defaultFraction: 0.4 };

/** Anything non-numeric gives the default, a fraction of the window. */
export function clampDrawerWidth(width: number, windowWidth: number): number {
  const max = Math.max(DRAWER_WIDTH.min, windowWidth - DRAWER_WIDTH.keepFree);
  const wanted = Number.isFinite(width) ? width : windowWidth * DRAWER_WIDTH.defaultFraction;
  return Math.round(Math.min(max, Math.max(DRAWER_WIDTH.min, wanted)));
}

/** Width after dragging the left edge from `startX` to `x`; dragging left widens the drawer. */
export function dragDrawerWidth(startWidth: number, startX: number, x: number, windowWidth: number): number {
  return clampDrawerWidth(startWidth + (startX - x), windowWidth);
}
