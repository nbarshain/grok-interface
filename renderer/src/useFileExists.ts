import { useEffect, useSyncExternalStore } from 'react';
import { createFileExistence } from './data/fileExistence';

export const fileExistence = createFileExistence((fileNames) =>
  window.grok?.filesExist ? window.grok.filesExist(fileNames) : Promise.resolve({}),
);

window.addEventListener('focus', () => fileExistence.onFocus());

/** true or false once checked; undefined while unknown, so a link never flashes red before the answer. */
export function useFileExists(fileName: string): boolean | undefined {
  const exists = useSyncExternalStore(fileExistence.subscribe, () => fileExistence.exists(fileName));
  useEffect(() => fileExistence.mount(fileName), [fileName]);
  useEffect(() => fileExistence.request(fileName));
  return exists;
}
