import { useEffect, useMemo, useReducer, useState } from 'react';
import type { Message, Thread, TicketFileStatus } from '../data/types';
import type { MarkdownDoc } from '../data/markdownDrawer';
import { threadFiles, ticketStatus, unfinishedTicketCount, TICKET_STATUSES, type ThreadFiles } from '../data/threadFiles';
import { fileExistence } from '../useFileExists';
import { FileLink, openFileLink, type DiffFallback } from './MessageText';
import { useFileApprovals } from '../useFileApprovals';
import { approvedAtLabel } from '../data/fileApprovals';

const MENU_WIDTH = 124;

/** The thread's files, re-read when a bare plan name's existence check comes back. */
export function useThreadFiles(thread: Thread | null, messages: Message[]): ThreadFiles {
  const [checks, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => fileExistence.subscribe(bump), []);
  const fileStatuses = thread?.fileStatuses;
  const files = useMemo(() => threadFiles({ fileStatuses }, messages, fileExistence.exists), [fileStatuses, messages, checks]);
  useEffect(() => files.unchecked.forEach((f) => fileExistence.request(f)), [files.unchecked]);
  return files;
}

const statusLabel = (status: TicketFileStatus) => TICKET_STATUSES.find((s) => s.status === status)?.label ?? status;

/** The header's "See files" toggle. A pink count shows while any ticket in the thread is still unfinished. */
export function SeeFilesButton({ thread, messages, open, onToggle }: { thread: Thread; messages: Message[]; open: boolean; onToggle: () => void }) {
  const unfinished = unfinishedTicketCount(thread, messages);
  const title = unfinished === 0 ? undefined : unfinished === 1 ? '1 ticket needs attention' : `${unfinished} tickets need attention`;
  return (
    <button type="button" className="see-all-files" aria-expanded={open} title={title} onClick={onToggle}>
      See files
      {unfinished > 0 && <span className="see-files-count">{unfinished}</span>}
      {open ? '▴' : '▾'}
    </button>
  );
}

interface ThreadFilesPanelProps {
  thread: Thread;
  files: ThreadFiles;
  onSetStatus: (fileName: string, status: TicketFileStatus) => void;
  onDiffFallback: DiffFallback;
  onOpenMarkdown: (doc: MarkdownDoc) => void;
}

/** The header's "See files" list: Plans, then Tickets with a status pill each. */
export function ThreadFilesPanel({ thread, files, onSetStatus, onDiffFallback, onOpenMarkdown }: ThreadFilesPanelProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ fileName: string; top: number; left: number } | null>(null);
  const open = (fileName: string, startIn: 'diff' | 'approval-diff' | null) =>
    void openFileLink(fileName, thread.id, startIn, { onOpenMarkdown, onDiffFallback, setNotice });
  // Re-checked against the files on disk each time the list opens or its files change.
  const approval = useFileApprovals(useMemo(() => [...files.plans, ...files.tickets], [files]));
  const link = (fileName: string) => {
    const a = approval(fileName);
    return (
      <>
        <span className="thread-file-name">
          <FileLink fileName={fileName} ifExists={false} onOpen={(f, startInDiff) => open(f, startInDiff ? 'diff' : null)}>
            {fileName.replace(/^feature-plans\//, '')}
          </FileLink>
        </span>
        {a?.state === 'approved' && (
          <span className="approval-badge approved" title={`Approved ${approvedAtLabel(a.approvedAt)}; unchanged since`}>
            ✓ Approved
          </span>
        )}
        {a?.state === 'changed' && (
          <button
            type="button"
            className="approval-badge changed"
            title={`Changed since you approved it ${approvedAtLabel(a.approvedAt)}. Click for the diff since approved.`}
            onClick={() => open(fileName, 'approval-diff')}
          >
            Changed
          </button>
        )}
      </>
    );
  };

  return (
    <div className="thread-files" role="region" aria-label="Files in this thread">
      {files.plans.length > 0 && (
        <section>
          <h3 className="thread-files-heading">Plans</h3>
          {files.plans.map((f) => (
            <div key={f} className="thread-file-row">
              {link(f)}
            </div>
          ))}
        </section>
      )}
      {files.tickets.length > 0 && (
        <section>
          <h3 className="thread-files-heading">Tickets</h3>
          {files.tickets.map((f) => {
            const status = ticketStatus(thread.fileStatuses, f);
            const linearKey = thread.fileStatuses?.[f]?.linearKey;
            return (
              <div key={f} className={`thread-file-row${status === 'dropped' ? ' dropped' : ''}`}>
                {link(f)}
                {linearKey && <span className="thread-file-key">{linearKey}</span>}
                <button
                  type="button"
                  className={`status-pill status-${status}`}
                  title="Change status"
                  aria-haspopup="menu"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setMenu({ fileName: f, top: r.bottom + 4, left: Math.max(4, r.right - MENU_WIDTH) });
                  }}
                >
                  {statusLabel(status)}
                </button>
              </div>
            );
          })}
        </section>
      )}
      {notice && (
        <div className="inline-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="inline-notice-close" aria-label="Dismiss" onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      )}
      {menu && (
        <div className="context-menu-backdrop" onMouseDown={() => setMenu(null)}>
          <div
            className="context-menu status-menu"
            role="menu"
            style={{ top: menu.top, left: menu.left, width: MENU_WIDTH }}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === 'Escape' && setMenu(null)}
          >
            {TICKET_STATUSES.map(({ status, label }) => {
              const current = ticketStatus(thread.fileStatuses, menu.fileName) === status;
              return (
                <button
                  key={status}
                  type="button"
                  role="menuitemradio"
                  aria-checked={current}
                  className="context-menu-item"
                  autoFocus={current}
                  onClick={() => {
                    if (!current) onSetStatus(menu.fileName, status);
                    setMenu(null);
                  }}
                >
                  <span className={`status-pill status-${status}`}>{label}</span>
                  {current && <span className="status-menu-check">✓</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
