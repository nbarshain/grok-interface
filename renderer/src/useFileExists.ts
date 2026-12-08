import { useEffect, useSyncExternalStore } from 'react';
import { createFileExistence, type FileState } from './data/fileExistence';

export const fileExistence = createFileExistence((fileNames) =>
  window.grok?.filesExist ? window.grok.filesExist(fileNames) : Promise.resolve({}),
);

window.addEventListener('focus', () => fileExistence.onFocus());

/** Known once checked; undefined while unknown, so a link never flashes red (or shows a chip) before the answer. */
export function useFileState(fileName: string): FileState | undefined {
  const exists = useSyncExternalStore(fileExistence.subscribe, () => fileExistence.exists(fileName));
  useEffect(() => fileExistence.mount(fileName), [fileName]);
  useEffect(() => fileExistence.request(fileName));
  return exists;
}
