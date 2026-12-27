import { useEffect, useRef, useState } from 'react';
import { draftWhere, shareCommentAction, type DraftAction, type DraftEdit, type MessageDraft } from '../data/messageDrafts';
import { SlackMrkdwn } from './SlackMrkdwn';

const AUTOSAVE_MS = 400;

interface DraftCardProps {
  draft: MessageDraft;
  done?: DraftAction;
  /** The saved edit; its text is what the card shows and sends. */
  edit?: DraftEdit;
  onAct: (action: DraftAction) => void;
  /** Saves the edited text with the message (debounced, and on blur or unmount). */
  onEdit: (text: string) => void;
  /** Shows Chief of Staff the edited text without sending it. */
  onShare: (text: string, comment: string) => void;
  /** Resolved Slack thread URL; the header timestamp is a link only when this is set. */
  threadUrl?: string | null;
}

export function DraftCard({ draft, done, edit, onAct, onEdit, onShare, threadUrl }: DraftCardProps) {
  const [text, setText] = useState(edit?.text ?? draft.body);
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [comment, setComment] = useState('');
  const shown = done?.action === 'send' ? done.text : text;
  const state = done && (done.action === 'send' ? 'Send requested' : 'Discarded');
  const unsent = done?.action !== 'send' && text !== draft.body;
  const shared = edit?.shared && edit.text === text;

  const save = useRef(onEdit);
  save.current = onEdit;
  const pending = useRef<string | null>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const flush = () => {
    if (pending.current === null) return;
    save.current(pending.current);
    pending.current = null;
  };
  useEffect(() => {
    if (pending.current === null) return;
    const timer = setTimeout(flush, AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => flush, []);
  useEffect(() => {
    if (sharing) commentRef.current?.focus();
  }, [sharing]);

  const closeShare = () => {
    setSharing(false);
    setComment('');
  };
  const submitShare = () => {
    pending.current = null;
    onShare(text, comment);
    closeShare();
  };

  return (
    <div className={`draft-card${done ? ` ${done.action}` : ''}`} onContextMenu={(e) => e.stopPropagation()}>
      <div className="draft-card-head">
        <span className="draft-card-title">{draft.via} draft</span>
        <span className="draft-card-dest">
          to {draftWhere(draft)}
          {draft.thread &&
            (threadUrl ? (
              <>
                , in{' '}
                <a href={threadUrl} target="_blank" rel="noreferrer" className="draft-card-thread-link" title="Open thread in Slack">
                  thread {draft.thread}
                </a>
              </>
            ) : (
              <>, in thread {draft.thread}</>
            ))}
        </span>
        {unsent ? (
          <span className="draft-card-edited">Edited, not sent</span>
        ) : (
          shown !== draft.body && <span className="draft-card-edited">Edited</span>
        )}
        {state && <span className="draft-card-state">{state}</span>}
      </div>
      {editing && !done ? (
        <textarea
          rows={1}
          className="question-input draft-card-input"
          aria-label="Draft text"
          placeholder="Shift+Enter for a new line, Enter when done"
          autoFocus
          value={text}
          onChange={(e) => {
            pending.current = e.target.value;
            setText(e.target.value);
          }}
          onBlur={flush}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              setEditing(false);
            }
          }}
        />
      ) : (
        <div className="draft-card-body">
          <SlackMrkdwn text={shown} />
        </div>
      )}
      <div className="draft-card-actions">
        <button
          type="button"
          className="question-send"
          disabled={!!done || !text.trim()}
          onClick={() => {
            pending.current = null;
            onAct({ action: 'send', text });
          }}
        >
          Send
        </button>
        <button type="button" className="draft-card-btn" disabled={!!done} onClick={() => setEditing((e) => !e)}>
          {editing && !done ? 'Done' : 'Edit'}
        </button>
        <button type="button" className="draft-card-btn" disabled={!!done} onClick={() => onAct({ action: 'discard' })}>
          Discard
        </button>
        {unsent && !shared && text.trim() && (
          <button
            type="button"
            className="draft-card-btn"
            title="Show Chief of Staff this version; it isn't sent"
            onClick={() => {
              flush();
              setSharing(true);
            }}
          >
            Share edit
          </button>
        )}
      </div>
      {sharing && unsent && !shared && !done && (
        <div className="draft-card-share">
          <textarea
            ref={commentRef}
            rows={2}
            className="question-input"
            aria-label="Share edit feedback"
            placeholder="Explain what you want to change..."
            autoFocus
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              const action = shareCommentAction(e.key, e.metaKey, e.ctrlKey);
              if (!action || e.nativeEvent.isComposing) return;
              e.preventDefault();
              e.stopPropagation();
              if (action === 'cancel') closeShare();
              else submitShare();
            }}
          />
          <div className="draft-card-actions">
            <button type="button" className="question-send" onClick={submitShare}>
              Send and Share Edit
            </button>
            <button type="button" className="draft-card-btn" onClick={closeShare}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
