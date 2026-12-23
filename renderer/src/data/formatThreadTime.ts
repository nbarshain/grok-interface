const MINUTE = 60_000;

const pad = (n: number) => String(n).padStart(2, '0');

/** 24-hour local clock time, zero-padded: "09:15", "14:42", "00:00". */
export function formatClock(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Sidebar label for a thread's last message, from elapsed time only: "now", "5m", "12h", "2d". */
export function formatThreadTime(timestamp: number, now: number): string {
  const minutes = Math.floor((now - timestamp) / MINUTE);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / (24 * 60))}d`;
}

/** "Dec 2, 14:05", even today. */
export function formatDateTime(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${formatClock(date)}`;
}

/** Clock time today, otherwise "Dec 2, 14:05". */
export function formatMessageTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toDateString() === new Date().toDateString() ? formatClock(date) : formatDateTime(timestamp);
}

/** Mention time on a follow-up row: "2:01 PM" today, otherwise "Dec 21, 2:01 PM". */
export function formatMentionTime(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === new Date(now).toDateString()) return time;
  return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}

/** When a needs-attention follow-up's mention arrived. */
export function mentionTime(todo: { mentioned_at?: string; created_at: string }): number {
  const mentioned = todo.mentioned_at ? Date.parse(todo.mentioned_at) : NaN;
  return Number.isNaN(mentioned) ? Date.parse(todo.created_at) : mentioned;
}
