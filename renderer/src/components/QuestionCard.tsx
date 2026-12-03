import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Message } from '../data/types';
import { choiceAnswer, questionItems, type KeyedAnswer, type QuestionItem } from '../data/questionItems';
import { continueList } from './continueList';

/** Box drafts and picks by message and question; they outlive the card across thread switches, not a reload. */
const drafts = new Map<string, string>();
const pickDrafts = new Map<string, string>();

interface QuestionCardProps {
  message: Message;
  onSend: (messageId: string, answers: KeyedAnswer[]) => void;
}

const isChoice = (q: QuestionItem) => q.options.length >= 2;

export function QuestionCard({ message, onSend }: QuestionCardProps) {
  const items = useMemo(() => questionItems(message.text), [message.text]);
  const draftKey = (key: string) => `${message.id}:${key}`;
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.map((q) => [q.key, drafts.get(draftKey(q.key)) ?? ''])),
  );
  const [picks, setPicks] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(items.map((q) => [q.key, pickDrafts.get(draftKey(q.key)) ?? null])),
  );
  const boxes = useRef(new Map<string, HTMLTextAreaElement | HTMLInputElement>());
  const sendAllRef = useRef<HTMLButtonElement>(null);
  if (!items.length) return null;

  const answered = message.answers ?? {};
  const open = items.filter((q) => !answered[q.key]);
  const answerFor = (q: QuestionItem) => (isChoice(q) ? choiceAnswer(q, picks[q.key], values[q.key] ?? '') : (values[q.key] ?? '').trim());
  const filled = (q: QuestionItem) => !!answerFor(q);

  const setValue = (key: string, value: string) => {
    drafts.set(draftKey(key), value);
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  // A pick and a typed "Other" are alternatives, so choosing one clears the other.
  const setPick = (key: string, letter: string) => {
    pickDrafts.set(draftKey(key), letter);
    setPicks((prev) => ({ ...prev, [key]: letter }));
    setValue(key, '');
  };

  const setOther = (key: string, value: string) => {
    pickDrafts.delete(draftKey(key));
    setPicks((prev) => ({ ...prev, [key]: null }));
    setValue(key, value);
  };

  const send = (questions: QuestionItem[]) => {
    const answers = questions
      .filter(filled)
      .map((q) => ({ key: q.key, label: q.label, question: q.question, answer: answerFor(q), ...(isChoice(q) ? { choice: true } : {}) }));
    if (!answers.length) return;
    for (const a of answers) {
      drafts.delete(draftKey(a.key));
      pickDrafts.delete(draftKey(a.key));
    }
    onSend(message.id, answers);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>, index: number) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    if (e.shiftKey) {
      if (e.currentTarget instanceof HTMLTextAreaElement && continueList(e.currentTarget)) e.preventDefault();
      return;
    }
    e.preventDefault();
    const next = open[index + 1];
    (next ? boxes.current.get(next.key) : sendAllRef.current)?.focus();
  };

  const boxRef = (key: string) => (el: HTMLTextAreaElement | HTMLInputElement | null) => {
    if (el) boxes.current.set(key, el);
    else boxes.current.delete(key);
  };

  const heading = (q: QuestionItem) => (
    <span className="question-text" title={q.heading === q.question ? undefined : q.question}>
      {q.heading}
    </span>
  );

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
              {heading(q)}
            </div>
            <div className="question-answer">{answered[q.key]}</div>
          </div>
        ) : isChoice(q) ? (
          <div key={q.key} className="question-row choice" role="group" aria-labelledby={`${message.id}-${q.key}-label`}>
            <div className="question-label" id={`${message.id}-${q.key}-label`}>
              <span className="question-num">{q.label}.</span>
              {heading(q)}
            </div>
            <div className="question-options">
              {q.options.map((o) => {
                const chosen = picks[q.key] === o.letter;
                return (
                  <button
                    key={o.letter}
                    type="button"
                    className={`option-btn${chosen ? ' option-chosen' : ''}`}
                    aria-pressed={chosen}
                    onClick={() => setPick(q.key, o.letter)}
                  >
                    <span className="option-letter" aria-hidden="true">
                      {o.letter}
                    </span>
                    <span>{o.text}</span>
                  </button>
                );
              })}
            </div>
            <div className="question-input-row">
              <input
                ref={boxRef(q.key)}
                className="question-input question-other"
                aria-label={`Other answer for ${q.label}`}
                placeholder="Other…"
                value={values[q.key] ?? ''}
                onChange={(e) => setOther(q.key, e.target.value)}
                onKeyDown={(e) => handleKeyDown(e, open.indexOf(q))}
              />
              <button type="button" className="question-send" disabled={!filled(q)} onClick={() => send([q])}>
                Send
              </button>
            </div>
          </div>
        ) : (
          <div key={q.key} className="question-row">
            <label className="question-label" htmlFor={`${message.id}-${q.key}`}>
              <span className="question-num">{q.label}.</span>
              {heading(q)}
            </label>
            <div className="question-input-row">
              <textarea
                id={`${message.id}-${q.key}`}
                ref={boxRef(q.key)}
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
