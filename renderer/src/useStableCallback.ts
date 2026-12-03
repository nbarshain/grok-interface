import { useCallback, useLayoutEffect, useRef } from 'react';

/** Same function identity on every render, always calling the latest fn; lets memoized children skip re-rendering. */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}
