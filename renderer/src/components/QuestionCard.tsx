import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Message } from '../data/types';
import { questionItems, type KeyedAnswer, type QuestionItem } from '../data/questionItems';
import { continueList } from './continueList';

/** Box drafts by message and question; they outlive the card across thread switches, not a reload. */
const drafts = new Map<string, string>();

interface QuestionCardProps {
  message: Message;
  onSend: (messageId: string, answers: KeyedAnswer[]) => void;
}

export function QuestionCard({ message, onSend }: QuestionCardProps) {
  const items = useMemo(() => questionItems(message.text), [message.text]);
  const draftKey = (key: string) => `${message.id}:${key}`;
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.map((q) => [q.key, drafts.get(draftKey(q.key)) ?? ''])),
  );
  const boxes = useRef(new Map<string, HTMLTextAreaElement>());
  const sendAllRef = useRef<HTMLButtonElement>(null);
  if (!items.length) return null;

  const answered = message.answers ?? {};
  const open = items.filter((q) => !answered[q.key]);
  const filled = (q: QuestionItem) => !!values[q.key]?.trim();

  const setValue = (key: string, value: string) => {
    drafts.set(draftKey(key), value);
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const send = (questions: QuestionItem[]) => {
    const answers = questions.filter(filled).map((q) => ({ key: q.key, label: q.label, question: q.question, answer: values[q.key].trim() }));
    if (!answers.length) return;
    for (const a of answers) drafts.delete(draftKey(a.key));
    onSend(message.id, answers);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>, index: number) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    if (e.shiftKey) {
      if (continueList(e.currentTarget)) e.preventDefault();
      return;
    }
    e.preventDefault();
    const next = open[index + 1];
    (next ? boxes.current.get(next.key) : sendAllRef.current)?.focus();
  };

  return (
    <div className="question-card" onContextMenu={(e) => e.stopPropagation()}>
      <div className="question-card-title">
        {open.length} open question{open.length === 1 ? '' : 's'}
      </div>
      {items.map((q) =>
        answered[q.key] ? (
          <div key={q.key} className="question-row answered">
            <div className="question-label">
              <span className="question-check" aria-label="Answered">
                ✓
              </span>
              <span className="question-num">{q.label}.</span>
              <span className="question-text" title={q.heading === q.question ? undefined : q.question}>
                {q.heading}
              </span>
            </div>
            <div className="question-answer">{answered[q.key]}</div>
          </div>
        ) : (
          <div key={q.key} className="question-row">
            <label className="question-label" htmlFor={`${message.id}-${q.key}`}>
              <span className="question-num">{q.label}.</span>
              <span className="question-text" title={q.heading === q.question ? undefined : q.question}>
                {q.heading}
              </span>
            </label>
            <div className="question-input-row">
              <textarea
                id={`${message.id}-${q.key}`}
                ref={(el) => {
                  if (el) boxes.current.set(q.key, el);
                  else boxes.current.delete(q.key);
                }}
                className="question-input"
                rows={2}
                placeholder="Answer… (Enter: next box, Shift+Enter: new line)"
                value={values[q.key] ?? ''}
                onChange={(e) => setValue(q.key, e.target.value)}
                onKeyDown={(e) => handleKeyDown(e, open.indexOf(q))}
              />
              <button type="button" className="question-send" disabled={!filled(q)} onClick={() => send([q])}>
                Send
              </button>
            </div>
          </div>
        ),
      )}
      <button ref={sendAllRef} type="button" className="question-send-all" disabled={!open.some(filled)} onClick={() => send(open)}>
        Send all
      </button>
    </div>
  );
}
