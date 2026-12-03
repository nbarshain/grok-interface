export function isMarkdownFile(fileName: string): boolean {
  return fileName.toLowerCase().endsWith('.md');
}

/** The drawer keeps at least `min` px, and leaves `keepFree` px of the window for the sidebar and chat. */
export const DRAWER_WIDTH = { min: 320, default: 560, keepFree: 360 };

export function clampDrawerWidth(width: number, windowWidth: number): number {
  const max = Math.max(DRAWER_WIDTH.min, windowWidth - DRAWER_WIDTH.keepFree);
  if (!Number.isFinite(width)) return Math.min(DRAWER_WIDTH.default, max);
  return Math.round(Math.min(max, Math.max(DRAWER_WIDTH.min, width)));
}

/** Width after dragging the left edge from `startX` to `x`; dragging left widens the drawer. */
export function dragDrawerWidth(startWidth: number, startX: number, x: number, windowWidth: number): number {
  return clampDrawerWidth(startWidth + (startX - x), windowWidth);
}
