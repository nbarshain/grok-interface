const MINUTE = 60_000;

/** Sidebar label for a thread's last message: "now", "5m", "3:42 PM" (today), or "2d" (calendar days ago). */
export function formatThreadTime(timestamp: number, now: number): string {
  const elapsed = now - timestamp;
  if (elapsed < MINUTE) return 'now';
  if (elapsed < 60 * MINUTE) return `${Math.floor(elapsed / MINUTE)}m`;

  const then = new Date(timestamp);
  const today = new Date(now);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  // Rounding absorbs the 23h/25h days around DST changes.
  const days = Math.round((startOfDay(today) - startOfDay(then)) / (24 * 60 * MINUTE));
  if (days === 0) return then.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${days}d`;
}
