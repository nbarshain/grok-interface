import { useEffect, useMemo, useReducer, useState } from 'react';
import type { Message, Thread, TicketFileStatus } from '../data/types';
import type { MarkdownDoc } from '../data/markdownDrawer';
import { threadFiles, ticketStatus, TICKET_STATUSES, type ThreadFiles } from '../data/threadFiles';
import { fileExistence } from '../useFileExists';
import { FileLink, openFileLink, type DiffFallback } from './MessageText';

const MENU_WIDTH = 124;

/** The thread's files, re-read when a bare plan name's existence check comes back. */
export function useThreadFiles(thread: Thread | null, messages: Message[]): ThreadFiles {
  const [checks, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => fileExistence.subscribe(bump), []);
  const fork = thread?.forkedFrom?.messages;
  const files = useMemo(
    () => threadFiles([...(fork ?? []), ...messages].map((m) => m.text), thread?.fileStatuses, fileExistence.exists),
    [fork, messages, thread?.fileStatuses, checks],
  );
  useEffect(() => files.unchecked.forEach((f) => fileExistence.request(f)), [files.unchecked]);
  return files;
}

const statusLabel = (status: TicketFileStatus) => TICKET_STATUSES.find((s) => s.status === status)?.label ?? status;

interface ThreadFilesPanelProps {
  thread: Thread;
  files: ThreadFiles;
  onSetStatus: (fileName: string, status: TicketFileStatus) => void;
  onDiffFallback: DiffFallback;
  onOpenMarkdown: (doc: MarkdownDoc) => void;
}

/** The header's "See all files" list: Plans, then Tickets with a status pill each. */
export function ThreadFilesPanel({ thread, files, onSetStatus, onDiffFallback, onOpenMarkdown }: ThreadFilesPanelProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ fileName: string; top: number; left: number } | null>(null);
  const open = (fileName: string, startInDiff?: boolean) =>
    void openFileLink(fileName, thread.id, !!startInDiff, { onOpenMarkdown, onDiffFallback, setNotice });
  const link = (fileName: string) => (
    <span className="thread-file-name">
      <FileLink fileName={fileName} ifExists={false} onOpen={open}>
        {fileName.replace(/^feature-plans\//, '')}
      </FileLink>
    </span>
  );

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
              <div key={f} className="thread-file-row">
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
