import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { createApprovalStore } from './data/fileApprovals';
import type { ApprovalState } from './data/types';

export const fileApprovals = createApprovalStore((fileNames) =>
  window.grok?.approvalStates ? window.grok.approvalStates(fileNames) : Promise.resolve({}),
);

// Chief of Staff (or Noah, outside the app) may have edited an approved file meanwhile.
window.addEventListener('focus', () => void fileApprovals.refresh());

/**
 * Live approval states for these files, re-checked on mount and whenever the list changes. `key` is the list's
 * identity (the names joined), so a new array with the same names doesn't re-check.
 */
export function useFileApprovals(fileNames: string[]): (fileName: string) => ApprovalState | undefined {
  const key = fileNames.join('\n');
  useEffect(() => {
    const names = key ? key.split('\n') : [];
    const unmount = fileApprovals.mount(names);
    void fileApprovals.refresh(names);
    return unmount;
  }, [key]);
  // Re-render on any change; the getter reads the latest state.
  useSyncExternalStore(fileApprovals.subscribe, () => key.split('\n').map((f) => JSON.stringify(fileApprovals.get(f) ?? null)).join());
  return useCallback((fileName: string) => fileApprovals.get(fileName), []);
}
