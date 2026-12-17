const QUESTION_DRAFTS_KEY = 'grok-question-drafts';

/** An unsent answer: the typed text and, for a choice question, the picked letter. */
export interface QuestionDraft {
  text?: string;
  pick?: string;
}

/** By `<message id>:<question key>` (a decision card's Other box uses the key "other"). */
export type QuestionDrafts = Record<string, QuestionDraft>;

type DraftStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** The draft with blank text and empty picks dropped, or null when nothing is left (or it isn't a draft). */
function cleanDraft(value: unknown): QuestionDraft | null {
  if (!value || typeof value !== 'object') return null;
  const { text, pick } = value as Record<string, unknown>;
  const draft = { ...(typeof text === 'string' && text.trim() ? { text } : {}), ...(typeof pick === 'string' && pick ? { pick } : {}) };
  return Object.keys(draft).length ? draft : null;
}

/** Saved drafts; missing, corrupt or oddly shaped storage gives {} or only its valid entries. */
export function loadQuestionDrafts(storage: DraftStorage): QuestionDrafts {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(QUESTION_DRAFTS_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).flatMap(([id, value]) => {
        const draft = cleanDraft(value);
        return draft ? [[id, draft]] : [];
      }),
    );
  } catch {
    return {};
  }
}

export function saveQuestionDrafts(storage: DraftStorage, drafts: QuestionDrafts) {
  try {
    storage.setItem(QUESTION_DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    // Storage full or unavailable: the draft still lives until the window closes.
  }
}

/** Replaces one draft; a blank one is removed. */
export function withQuestionDraft(drafts: QuestionDrafts, id: string, draft: QuestionDraft): QuestionDrafts {
  const { [id]: _previous, ...rest } = drafts;
  const clean = cleanDraft(draft);
  return clean ? { ...rest, [id]: clean } : rest;
}

export const withoutQuestionDrafts = (drafts: QuestionDrafts, ids: readonly string[]): QuestionDrafts =>
  Object.fromEntries(Object.entries(drafts).filter(([id]) => !ids.includes(id)));

/** Only drafts for messages that still exist. */
export const pruneQuestionDrafts = (drafts: QuestionDrafts, messageIds: ReadonlySet<string>): QuestionDrafts =>
  Object.fromEntries(Object.entries(drafts).filter(([id]) => messageIds.has(id.slice(0, id.lastIndexOf(':')))));

// Read once, written through on every change, so a sudden quit or reload loses nothing.
let cache: QuestionDrafts | null = null;
const update = (next: (drafts: QuestionDrafts) => QuestionDrafts) => {
  cache = next(cache ?? loadQuestionDrafts(localStorage));
  saveQuestionDrafts(localStorage, cache);
};

export const questionDraft = (id: string): QuestionDraft => (cache ??= loadQuestionDrafts(localStorage))[id] ?? {};
export const setQuestionDraft = (id: string, draft: QuestionDraft) => update((d) => withQuestionDraft(d, id, draft));
export const clearQuestionDrafts = (ids: readonly string[]) => update((d) => withoutQuestionDrafts(d, ids));
export const pruneStoredQuestionDrafts = (messageIds: ReadonlySet<string>) => update((d) => pruneQuestionDrafts(d, messageIds));
