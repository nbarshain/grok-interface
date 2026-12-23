const fs = require('fs');
const path = require('path');

/** Thread ids are `t` plus digits; anything else is refused so the name can't leave the folder. */
const SAFE_ID = /^[A-Za-z0-9_-]+$/;

/**
 * Writes markdown to `<attachmentsDir>/<prefix>-<id>.md` and returns the absolute path.
 * @param {string} attachmentsDir
 * @param {string} prefix
 * @param {unknown} id
 * @param {unknown} markdown
 * @param {string} emptyError
 * @returns {{ path: string } | { error: string }}
 */
function writeContextFile(attachmentsDir, prefix, id, markdown, emptyError) {
  if (typeof id !== 'string' || !SAFE_ID.test(id)) return { error: prefix === 'fork' ? 'invalid thread id' : 'invalid message id' };
  if (typeof markdown !== 'string' || !markdown) return { error: emptyError };
  const dir = path.resolve(attachmentsDir);
  const file = path.resolve(dir, `${prefix}-${id}.md`);
  if (path.dirname(file) !== dir) return { error: prefix === 'fork' ? 'invalid thread id' : 'invalid message id' };
  fs.mkdirSync(dir, { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, markdown);
  fs.renameSync(temp, file);
  return { path: file };
}

/**
 * Writes the full fork history to `<attachmentsDir>/fork-<threadId>.md` and returns the absolute path.
 * @param {string} attachmentsDir
 * @param {unknown} threadId
 * @param {unknown} markdown
 * @returns {{ path: string } | { error: string }}
 */
function writeForkContext(attachmentsDir, threadId, markdown) {
  return writeContextFile(attachmentsDir, 'fork', threadId, markdown, 'empty fork context');
}

/**
 * Writes the full replied-to message to `<attachmentsDir>/reply-<messageId>.md` and returns the absolute path.
 * @param {string} attachmentsDir
 * @param {unknown} messageId
 * @param {unknown} markdown
 * @returns {{ path: string } | { error: string }}
 */
function writeReplyContext(attachmentsDir, messageId, markdown) {
  return writeContextFile(attachmentsDir, 'reply', messageId, markdown, 'empty reply context');
}

module.exports = { writeForkContext, writeReplyContext };
