/**
 * Drags a resize handle: widthAt turns the pointer's x into a width for each move, and onEnd gets the last one
 * (the starting width when the pointer never moved).
 */
export function dragResize(
  e: React.PointerEvent<HTMLElement>,
  start: number,
  widthAt: (clientX: number) => number,
  onMove: (width: number) => void,
  onEnd: (width: number) => void,
) {
  e.preventDefault();
  const handle = e.currentTarget;
  handle.setPointerCapture(e.pointerId);
  let width = start;
  const move = (ev: PointerEvent) => {
    width = widthAt(ev.clientX);
    onMove(width);
  };
  const up = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', up);
    onEnd(width);
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
}
