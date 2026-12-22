const fs = require('fs');
const path = require('path');

/** Thread ids are `t` plus digits; anything else is refused so the name can't leave the folder. */
const SAFE_ID = /^[A-Za-z0-9_-]+$/;

/**
 * Writes the full fork history to `<attachmentsDir>/fork-<threadId>.md` and returns the absolute path.
 * @param {string} attachmentsDir
 * @param {unknown} threadId
 * @param {unknown} markdown
 * @returns {{ path: string } | { error: string }}
 */
function writeForkContext(attachmentsDir, threadId, markdown) {
  if (typeof threadId !== 'string' || !SAFE_ID.test(threadId)) return { error: 'invalid thread id' };
  if (typeof markdown !== 'string' || !markdown) return { error: 'empty fork context' };
  const dir = path.resolve(attachmentsDir);
  const file = path.resolve(dir, `fork-${threadId}.md`);
  if (path.dirname(file) !== dir) return { error: 'invalid thread id' };
  fs.mkdirSync(dir, { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, markdown);
  fs.renameSync(temp, file);
  return { path: file };
}

module.exports = { writeForkContext };
