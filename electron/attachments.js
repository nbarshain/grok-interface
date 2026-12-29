const path = require('path');

/** Files Noah can attach and the app will show, by file extension. */
const IMAGE_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const ATTACH_MIME = {
  ...IMAGE_MIME,
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
};
const IMAGE_SCHEME = 'grok-image';
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_PDF_BYTES = 50 * 1024 * 1024;
const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

/** @param {string} file */
const extOf = (file) => path.extname(file).slice(1).toLowerCase();

/** @param {string} ext */
function maxBytesFor(ext) {
  if (ext === 'pdf') return MAX_PDF_BYTES;
  if (ext === 'mp4' || ext === 'm4v' || ext === 'mov' || ext === 'webm') return MAX_VIDEO_BYTES;
  return MAX_IMAGE_BYTES;
}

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
 * Image, PDF, or video type from the first bytes.
 * @param {Uint8Array} bytes
 * @returns {'png' | 'jpg' | 'gif' | 'webp' | 'pdf' | 'mp4' | 'm4v' | 'mov' | 'webm' | null}
 */
function sniffAttachment(bytes) {
  const image = sniffImage(bytes);
  if (image) return image;
  const ascii = (/** @type {number} */ from, /** @type {number} */ to) => String.fromCharCode(...bytes.subarray(from, to));
  if (ascii(0, 4) === '%PDF') return 'pdf';
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'webm';
  if (bytes.length >= 12 && ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (brand === 'qt  ') return 'mov';
    if (brand === 'M4V ' || brand === 'M4VH' || brand === 'M4VP') return 'm4v';
    return 'mp4';
  }
  return null;
}

/**
 * Inclusive byte range for a Range header. Null means the range cannot be served.
 * @param {string | null} header @param {number} size
 * @returns {{ start: number, end: number, partial: boolean } | null}
 */
function byteRange(header, size) {
  if (!header) return { start: 0, end: Math.max(0, size - 1), partial: false };
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || size <= 0) return null;
  let start;
  let end;
  if (!m[1] && m[2]) {
    const suffix = Number(m[2]);
    if (!suffix) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = m[1] ? Number(m[1]) : 0;
    end = m[2] ? Number(m[2]) : size - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return null;
  return { start, end: Math.min(end, size - 1), partial: true };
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
 * The attachments worth keeping from a message: allowed files inside the folders, as
 * { path, name, mime, width?, height? }. Anything else is dropped and counted.
 * @param {unknown} list @param {string[]} dirs
 */
function cleanAttachments(list, dirs) {
  if (!Array.isArray(list)) return { attachments: [], ignored: 0 };
  const attachments = [];
  for (const a of list) {
    const file = a && typeof a.path === 'string' && path.isAbsolute(a.path) ? path.resolve(a.path) : null;
    const mime = file ? ATTACH_MIME[/** @type {keyof ATTACH_MIME} */ (extOf(file))] : undefined;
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

module.exports = {
  ATTACH_MIME,
  byteRange,
  cleanAttachments,
  extOf,
  IMAGE_MIME,
  IMAGE_SCHEME,
  imagePathFromUrl,
  isInside,
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  MAX_VIDEO_BYTES,
  maxBytesFor,
  sniffAttachment,
  sniffImage,
};
