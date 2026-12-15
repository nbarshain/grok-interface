const path = require('path');

/** Images Noah can attach and the app will show, by file extension. */
const IMAGE_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const IMAGE_SCHEME = 'grok-image';
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

/** @param {string} file */
const extOf = (file) => path.extname(file).slice(1).toLowerCase();

/**
 * The image type from the file's first bytes, so a file is stored by what it is, not what it's called.
 * @param {Uint8Array} bytes
 * @returns {'png' | 'jpg' | 'gif' | 'webp' | null}
 */
function sniffImage(bytes) {
  const ascii = (/** @type {number} */ from, /** @type {number} */ to) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  return null;
}

/**
 * True for a path strictly inside one of the folders (after resolving `..`).
 * @param {string} file @param {string[]} dirs
 */
function isInside(file, dirs) {
  const resolved = path.resolve(file);
  return dirs.some((dir) => {
    const rel = path.relative(path.resolve(dir), resolved);
    return rel !== '' && rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel);
  });
}

/**
 * The attachments worth keeping from a message: image files inside the allowed folders, as
 * { path, name, mime, width?, height? }. Anything else is dropped and counted.
 * @param {unknown} list @param {string[]} dirs
 */
function cleanAttachments(list, dirs) {
  if (!Array.isArray(list)) return { attachments: [], ignored: 0 };
  const attachments = [];
  for (const a of list) {
    const file = a && typeof a.path === 'string' && path.isAbsolute(a.path) ? path.resolve(a.path) : null;
    const mime = file ? IMAGE_MIME[/** @type {keyof IMAGE_MIME} */ (extOf(file))] : undefined;
    if (!file || !mime || !isInside(file, dirs)) continue;
    const size = (/** @type {unknown} */ n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : undefined);
    const width = size(a.width);
    const height = size(a.height);
    attachments.push({
      path: file,
      name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : path.basename(file),
      mime,
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
    });
  }
  return { attachments, ignored: list.length - attachments.length };
}

/** `grok-image://local/<encoded absolute path>` → the path. @param {string} url */
function imagePathFromUrl(url) {
  const u = new URL(url);
  return decodeURIComponent(u.pathname.slice(1));
}

module.exports = { cleanAttachments, extOf, IMAGE_MIME, IMAGE_SCHEME, imagePathFromUrl, isInside, MAX_IMAGE_BYTES, sniffImage };
