import type { ApprovalState } from './types';

export type ApprovalLookup = (fileNames: string[]) => Promise<Record<string, ApprovalState> | { error: string }>;

const same = (a: ApprovalState | undefined, b: ApprovalState | undefined) =>
  a?.state === b?.state && (a && 'approvedAt' in a ? a.approvedAt : 0) === (b && 'approvedAt' in b ? b.approvedAt : 0);

const isState = (s: unknown): s is ApprovalState =>
  !!s && typeof s === 'object' && ['none', 'approved', 'changed'].includes((s as ApprovalState).state);

/**
 * Approval states of the files on screen (the drawer's file and the "See files" list). Main compares hashes, so
 * every refresh asks it again; `refresh()` with no names re-checks everything on screen.
 */
export function createApprovalStore(lookup: ApprovalLookup) {
  const states = new Map<string, ApprovalState>();
  const mounted = new Map<string, number>();
  const listeners = new Set<() => void>();

  const set = (fileName: string, state: ApprovalState) => {
    if (same(states.get(fileName), state)) return;
    states.set(fileName, state);
    for (const listener of listeners) listener();
  };

  return {
    get: (fileName: string): ApprovalState | undefined => states.get(fileName),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    mount(fileNames: string[]) {
      for (const f of fileNames) mounted.set(f, (mounted.get(f) ?? 0) + 1);
      return () => {
        for (const f of fileNames) {
          const count = (mounted.get(f) ?? 1) - 1;
          if (count > 0) mounted.set(f, count);
          else mounted.delete(f);
        }
      };
    },
    async refresh(fileNames: string[] = [...mounted.keys()]) {
      if (fileNames.length === 0) return;
      const result = await lookup(fileNames).catch(() => null);
      if (!result || 'error' in result) return;
      for (const f of fileNames) if (isState(result[f])) set(f, result[f]);
    },
    /** An approve or unapprove's answer, without another lookup. */
    set(fileName: string, state: unknown) {
      if (isState(state)) set(fileName, state);
    },
  };
}

export type ApprovalStore = ReturnType<typeof createApprovalStore>;

/** "Dec 18, 2:25 PM": when Noah approved, for tooltips. */
export const approvedAtLabel = (approvedAt: number) =>
  new Date(approvedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Approving a ticket moves Draft or Waiting to Ready; Filed and Dropped (and Ready) stay. */
export const statusAfterApprove = <S extends string>(status: S): S | 'ready' => (status === 'draft' || status === 'waiting' ? 'ready' : status);
