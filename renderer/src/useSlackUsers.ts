import { useSyncExternalStore } from 'react';

let users: Record<string, string> = {};
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function setSlackUsers(next: Record<string, string>) {
  users = next;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Load the saved names and keep them current when main writes slack-users.json. */
export function startSlackUsers(): () => void {
  void window.grok?.loadSlackUsers?.().then((saved) => {
    if (saved && typeof saved === 'object') setSlackUsers(saved);
  });
  return window.grok?.onSlackUsers?.(setSlackUsers) ?? (() => {});
}

export function useSlackUsers(): Record<string, string> {
  return useSyncExternalStore(subscribe, () => users);
}

export async function saveSlackUserName(id: string, name: string) {
  const saved = await window.grok?.saveSlackUser?.(id, name);
  if (saved) setSlackUsers(saved);
}
