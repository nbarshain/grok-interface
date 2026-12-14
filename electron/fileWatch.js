const fs = require('node:fs');

const WATCH_DEBOUNCE_MS = 150;
const MISSING_POLL_MS = 500;

/**
 * Calls onChange(text) when the file's text changes on disk, or onChange(null) when it's removed, debounced.
 * Editors and bots often save by writing a temp file and renaming it over this one, which leaves fs.watch on the old
 * file, so every change re-attaches to the path. While the file is missing it's polled with fs.watchFile, and its
 * reappearance counts as a change.
 * @param {string} file
 * @param {(text: string | null) => void} onChange
 * @param {number} [debounceMs]
 * @returns {() => void} stops watching
 */
function watchTextFile(file, onChange, debounceMs = WATCH_DEBOUNCE_MS) {
  const read = () => {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch {
      return null;
    }
  };
  let last = read();
  /** @type {fs.FSWatcher | null} */
  let watcher = null;
  let polling = false;
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  let closed = false;

  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(check, debounceMs);
  };
  const detach = () => {
    watcher?.close();
    watcher = null;
    if (polling) fs.unwatchFile(file, changed);
    polling = false;
  };
  const attach = () => {
    detach();
    try {
      watcher = fs.watch(file, changed);
      watcher.on('error', () => !closed && changed());
    } catch {
      fs.watchFile(file, { interval: MISSING_POLL_MS }, changed);
      polling = true;
    }
  };
  function check() {
    if (closed) return;
    attach();
    const text = read();
    if (text === last) return;
    last = text;
    onChange(text);
  }

  attach();
  return () => {
    closed = true;
    clearTimeout(timer);
    detach();
  };
}

module.exports = { watchTextFile, WATCH_DEBOUNCE_MS };
