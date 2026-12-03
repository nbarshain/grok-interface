import { listContinuation } from '../data/listContinuation';

/** Shift+Enter on a list line: continues or ends the list. Returns false when it's a plain newline. */
export function continueList(el: HTMLTextAreaElement): boolean {
  if (el.selectionStart !== el.selectionEnd) return false;
  const edit = listContinuation(el.value, el.selectionStart);
  if (edit.kind === 'plain') return false;
  el.setSelectionRange(edit.start, edit.end);
  // execCommand keeps the edit on the native undo stack; setRangeText is the fallback.
  const applied = edit.insert ? document.execCommand('insertText', false, edit.insert) : document.execCommand('delete');
  if (!applied) {
    el.setRangeText(edit.insert, edit.start, edit.end, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.setSelectionRange(edit.cursor, edit.cursor);
  return true;
}
