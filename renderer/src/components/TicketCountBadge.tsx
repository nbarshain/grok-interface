/** Darker-blue pill: a document icon, then the unfinished-ticket count. */
export function TicketCountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  const title = count === 1 ? '1 unfinished ticket' : `${count} unfinished tickets`;
  return (
    <span className="ticket-count-badge" title={title} aria-label={title}>
      <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true">
        <path d="M1.6 1.1h4.3L8.4 3.6v7.3H1.6V1.1z" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinejoin="round" />
        <path d="M5.8 1.1v2.5h2.6" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinejoin="round" />
      </svg>
      {count}
    </span>
  );
}
