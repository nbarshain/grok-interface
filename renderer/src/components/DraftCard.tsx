import { useState } from 'react';
import { AutoGrowTextarea } from './AutoGrowTextarea';
import { draftDestination, type DraftAction, type MessageDraft } from '../data/messageDrafts';

interface DraftCardProps {
  draft: MessageDraft;
  done?: DraftAction;
  onAct: (action: DraftAction) => void;
}

export function DraftCard({ draft, done, onAct }: DraftCardProps) {
  const [text, setText] = useState(draft.body);
  const [editing, setEditing] = useState(false);
  const shown = done?.action === 'send' ? done.text : text;
  const state = done && (done.action === 'send' ? 'Send requested' : 'Discarded');

  return (
    <div className={`draft-card${done ? ` ${done.action}` : ''}`} onContextMenu={(e) => e.stopPropagation()}>
      <div className="draft-card-head">
        <span className="draft-card-title">{draft.via} draft</span>
        <span className="draft-card-dest">to {draftDestination(draft)}</span>
        {shown !== draft.body && <span className="draft-card-edited">Edited</span>}
        {state && <span className="draft-card-state">{state}</span>}
      </div>
      {editing && !done ? (
        <AutoGrowTextarea
          className="question-input draft-card-input"
          aria-label="Draft text"
          placeholder="Shift+Enter for a new line, Enter when done"
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              setEditing(false);
            }
          }}
        />
      ) : (
        <div className="draft-card-body">{shown}</div>
      )}
      <div className="draft-card-actions">
        <button type="button" className="question-send" disabled={!!done || !text.trim()} onClick={() => onAct({ action: 'send', text })}>
          Send
        </button>
        <button type="button" className="draft-card-btn" disabled={!!done} onClick={() => setEditing((e) => !e)}>
          {editing && !done ? 'Done' : 'Edit'}
        </button>
        <button type="button" className="draft-card-btn" disabled={!!done} onClick={() => onAct({ action: 'discard' })}>
          Discard
        </button>
      </div>
    </div>
  );
}
