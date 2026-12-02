const DRAFTS_KEY = 'grok-drafts';

export type Drafts = Record<string, string>;

export function loadDrafts(): Drafts {
  try {
    const parsed = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveDrafts(drafts: Drafts) {
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
}

/** Returns drafts with threadId set to text, or removed when text is empty. */
export function withDraft(drafts: Drafts, threadId: string, text: string): Drafts {
  const { [threadId]: _previous, ...rest } = drafts;
  return text ? { ...rest, [threadId]: text } : rest;
}
