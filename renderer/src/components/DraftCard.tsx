import { useEffect, useRef, useState } from 'react';
import { draftDestination, type DraftAction, type DraftEdit, type MessageDraft } from '../data/messageDrafts';
import { parseSlack, type SlackInline } from '../data/slackMrkdwn';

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
  onShare: (text: string) => void;
}

export function DraftCard({ draft, done, edit, onAct, onEdit, onShare }: DraftCardProps) {
  const [text, setText] = useState(edit?.text ?? draft.body);
  const [editing, setEditing] = useState(false);
  const shown = done?.action === 'send' ? done.text : text;
  const state = done && (done.action === 'send' ? 'Send requested' : 'Discarded');
  const unsent = done?.action !== 'send' && text !== draft.body;
  const shared = edit?.shared && edit.text === text;

  const save = useRef(onEdit);
  save.current = onEdit;
  const pending = useRef<string | null>(null);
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

  return (
    <div className={`draft-card${done ? ` ${done.action}` : ''}`} onContextMenu={(e) => e.stopPropagation()}>
      <div className="draft-card-head">
        <span className="draft-card-title">{draft.via} draft</span>
        <span className="draft-card-dest">to {draftDestination(draft)}</span>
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
          <SlackText text={shown} />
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
              pending.current = null;
              onShare(text);
            }}
          >
            Share edit
          </button>
        )}
      </div>
    </div>
  );
}

/** The draft as Slack shows it; the card still edits and sends the raw text. */
function SlackText({ text }: { text: string }) {
  return parseSlack(text).map((b, i) =>
    b.type === 'code' ? (
      <pre key={i}>
        <code>{b.text}</code>
      </pre>
    ) : (
      <div key={i} className={`slack-line${b.quote ? ' quote' : ''}${b.bullet ? ' bullet' : ''}`}>
        {b.children.length ? (
          <span>
            <Inline nodes={b.children} />
          </span>
        ) : (
          <br />
        )}
      </div>
    ),
  );
}

function Inline({ nodes }: { nodes: SlackInline[] }) {
  return nodes.map((n, i) => {
    if (n.type === 'text') return n.text;
    if (n.type === 'code') return <code key={i}>{n.text}</code>;
    if (n.type === 'link') {
      return (
        <a key={i} href={n.url} target="_blank" rel="noreferrer" title={n.url}>
          {n.label}
        </a>
      );
    }
    const Tag = n.type === 'bold' ? 'strong' : n.type === 'italic' ? 'em' : 's';
    return (
      <Tag key={i}>
        <Inline nodes={n.children} />
      </Tag>
    );
  });
}
