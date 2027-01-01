/**
 * Opening a thread renders only its newest messages, so the click paints at once; the older ones are added above a
 * chunk per frame after that. Each message is a full markdown parse, and a long thread has hundreds.
 */
export const FIRST_RENDER = 30;
export const RENDER_CHUNK = 25;

/** Index of the first message rendered when a thread with this many messages opens. */
export function firstRenderStart(count: number): number {
  return Math.max(0, count - FIRST_RENDER);
}

/** The next start after one more chunk of older messages; 0 once they're all in. */
export function nextRenderStart(start: number): number {
  return Math.max(0, start - RENDER_CHUNK);
}
