import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Message } from '../data/types';
import { choiceAnswer, OTHER_COMMENTS_KEY, OTHER_COMMENTS_LABEL, questionItems, showSendAll, type KeyedAnswer, type QuestionItem } from '../data/questionItems';
import { clearQuestionDrafts, questionDraft, setQuestionDraft } from '../data/questionDrafts';
import { continueList } from './continueList';

interface QuestionCardProps {
  message: Message;
  onSend: (messageId: string, answers: KeyedAnswer[]) => void;
}

const isChoice = (q: QuestionItem) => q.options.length >= 2;

export function QuestionCard({ message, onSend }: QuestionCardProps) {
  const items = useMemo(() => questionItems(message.text), [message.text]);
  const draftKey = (key: string) => `${message.id}:${key}`;
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries([...items.map((q) => [q.key, questionDraft(draftKey(q.key)).text ?? ''] as const), [OTHER_COMMENTS_KEY, questionDraft(draftKey(OTHER_COMMENTS_KEY)).text ?? '']]),
  );
  const [picks, setPicks] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(items.map((q) => [q.key, questionDraft(draftKey(q.key)).pick ?? null])),
  );
  const boxes = useRef(new Map<string, HTMLTextAreaElement>());
  const sendAllRef = useRef<HTMLButtonElement>(null);
  if (!items.length) return null;

  const answered = message.answers ?? {};
  const open = items.filter((q) => !answered[q.key]);
  const answerFor = (q: QuestionItem) => (isChoice(q) ? choiceAnswer(q, picks[q.key], values[q.key] ?? '') : (values[q.key] ?? '').trim());
  const filled = (q: QuestionItem) => !!answerFor(q);

  const setValue = (key: string, value: string) => {
    setQuestionDraft(draftKey(key), { text: value });
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  // A pick and a typed "Other" are alternatives, so choosing one clears the other.
  const setPick = (key: string, letter: string) => {
    setQuestionDraft(draftKey(key), { pick: letter });
    setPicks((prev) => ({ ...prev, [key]: letter }));
    setValues((prev) => ({ ...prev, [key]: '' }));
  };

  const setOther = (key: string, value: string) => {
    setPicks((prev) => ({ ...prev, [key]: null }));
    setValue(key, value);
  };

  const otherText = (values[OTHER_COMMENTS_KEY] ?? '').trim();
  const otherAnswer = (): KeyedAnswer => ({ key: OTHER_COMMENTS_KEY, label: OTHER_COMMENTS_LABEL, question: OTHER_COMMENTS_LABEL, answer: otherText });

  const send = (questions: QuestionItem[], includeOther = false) => {
    const answers = questions
      .filter(filled)
      .map((q) => ({ key: q.key, label: q.label, question: q.question, answer: answerFor(q), ...(isChoice(q) ? { choice: true } : {}) }));
    if (includeOther && otherText) answers.push(otherAnswer());
    if (!answers.length) return;
    clearQuestionDrafts(answers.map((a) => draftKey(a.key)));
    if (includeOther && otherText) setValues((prev) => ({ ...prev, [OTHER_COMMENTS_KEY]: '' }));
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
    (next ? boxes.current.get(next.key) : boxes.current.get(OTHER_COMMENTS_KEY) ?? sendAllRef.current)?.focus();
  };

  const boxRef = (key: string) => (el: HTMLTextAreaElement | null) => {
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
              <textarea
                rows={1}
                ref={boxRef(q.key)}
                className="question-input question-other"
                aria-label={`Other answer for ${q.label}`}
                placeholder="Other… (Shift+Enter: new line)"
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
      <div className="question-row">
        <label className="question-label" htmlFor={`${message.id}-${OTHER_COMMENTS_KEY}`}>
          {OTHER_COMMENTS_LABEL}
        </label>
        <div className="question-input-row">
          <textarea
            id={`${message.id}-${OTHER_COMMENTS_KEY}`}
            ref={boxRef(OTHER_COMMENTS_KEY)}
            className="question-input"
            rows={2}
            placeholder="Other comments… (Enter: next box, Shift+Enter: new line)"
            value={values[OTHER_COMMENTS_KEY] ?? ''}
            onChange={(e) => setValue(OTHER_COMMENTS_KEY, e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              if (e.shiftKey) {
                if (continueList(e.currentTarget)) e.preventDefault();
                return;
              }
              e.preventDefault();
              (showSendAll(items.length) ? sendAllRef.current : null)?.focus();
            }}
          />
          <button type="button" className="question-send" disabled={!otherText} onClick={() => send([], true)}>
            Send
          </button>
        </div>
      </div>
      {showSendAll(items.length) && (
        <button ref={sendAllRef} type="button" className="question-send-all" disabled={!open.some(filled) && !otherText} onClick={() => send(open, true)}>
          Send all
        </button>
      )}
    </div>
  );
}
