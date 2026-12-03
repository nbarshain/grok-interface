const fs = require('fs');
const { diffTarget, OPEN_RESULT } = require('./diffTargets');

/**
 * Reads go through the same strict name check as openDiff, and only the file
 * opened last can be written, so the renderer never supplies a path.
 * @param {string} home
 */
function createMarkdownFiles(home) {
  /** @type {{ fileName: string, path: string } | null} */
  let opened = null;

  return {
    /**
     * @param {unknown} fileName
     * @returns {{ code: number, missing?: 'proposed', path?: string, content?: string }}
     */
    read(fileName) {
      const target = diffTarget(fileName, home);
      if (!target || typeof fileName !== 'string') return { code: OPEN_RESULT.INVALID };
      let content;
      try {
        content = fs.readFileSync(target.proposed, 'utf8');
      } catch {
        return { code: OPEN_RESULT.MISSING, missing: 'proposed' };
      }
      opened = { fileName, path: target.proposed };
      return { code: OPEN_RESULT.OK, path: target.proposed, content };
    },

    /**
     * @param {unknown} fileName
     * @param {unknown} content
     * @returns {{ ok: boolean, error?: string }}
     */
    write(fileName, content) {
      if (!opened || opened.fileName !== fileName) return { ok: false, error: 'Not the open file' };
      if (typeof content !== 'string') return { ok: false, error: 'Invalid content' };
      try {
        fs.writeFileSync(opened.path, content, 'utf8');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
  };
}

module.exports = { createMarkdownFiles };
