/** @typedef {{ x: number, y: number, width: number, height: number }} Rect */
/** @typedef {Rect & { maximized: boolean, fullScreen: boolean }} WindowState */

const DEFAULT_SIZE = { width: 1280, height: 860 };

/** @param {unknown} n @returns {n is number} */
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

/**
 * Where the window opens: the saved bounds when their center is on a display that's still connected (shrunk to fit
 * it), otherwise the default size centered on the primary display.
 * @param {unknown} saved
 * @param {Rect[]} workAreas work areas of the connected displays
 * @param {Rect} primary work area of the primary display
 * @returns {WindowState}
 */
function restoreWindowState(saved, workAreas, primary) {
  const s = /** @type {Partial<WindowState> | null} */ (saved && typeof saved === 'object' ? saved : null);
  if (s && isNum(s.x) && isNum(s.y) && isNum(s.width) && isNum(s.height) && s.width > 0 && s.height > 0) {
    const cx = s.x + s.width / 2;
    const cy = s.y + s.height / 2;
    const area = workAreas.find((a) => cx >= a.x && cx < a.x + a.width && cy >= a.y && cy < a.y + a.height);
    if (area) {
      const width = Math.round(Math.min(s.width, area.width));
      const height = Math.round(Math.min(s.height, area.height));
      return {
        x: Math.round(Math.min(Math.max(s.x, area.x), area.x + area.width - width)),
        y: Math.round(Math.min(Math.max(s.y, area.y), area.y + area.height - height)),
        width,
        height,
        maximized: s.maximized === true,
        fullScreen: s.fullScreen === true,
      };
    }
  }
  const width = Math.min(DEFAULT_SIZE.width, primary.width);
  const height = Math.min(DEFAULT_SIZE.height, primary.height);
  return {
    x: Math.round(primary.x + (primary.width - width) / 2),
    y: Math.round(primary.y + (primary.height - height) / 2),
    width,
    height,
    maximized: false,
    fullScreen: false,
  };
}

module.exports = { DEFAULT_SIZE, restoreWindowState };
