import type { Message } from './types';

/** A file on a message: copied into attachments/ by main, or put in the inbox by Chief of Staff. */
export interface Attachment {
  path: string;
  name: string;
  mime: string;
  width?: number;
  height?: number;
}

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
export const ATTACH_TYPES = [...IMAGE_TYPES, 'application/pdf', 'video/mp4', 'video/quicktime', 'video/x-m4v', 'video/webm'];
const ATTACH_EXT = /\.(png|jpe?g|gif|webp|pdf|mp4|mov|m4v|webm)$/i;

/** Main serves only files inside the attachments and inbox folders on this scheme (electron/attachments.js). */
export const imageUrl = (path: string) => `grok-image://local/${encodeURIComponent(path)}`;

export const isImageAttachment = (attachment: Pick<Attachment, 'mime'>) => attachment.mime.startsWith('image/');
export const isVideoAttachment = (attachment: Pick<Attachment, 'mime'>) => attachment.mime.startsWith('video/');
export const isPdfAttachment = (attachment: Pick<Attachment, 'mime'>) => attachment.mime === 'application/pdf';

/** Picker, drop, and paste: MIME when the OS gives one, otherwise the file name. Main still sniffs the bytes. */
export function looksAttachable(file: Pick<File, 'type' | 'name'>): boolean {
  return ATTACH_TYPES.includes(file.type) || ATTACH_EXT.test(file.name);
}

/** What Chief of Staff gets: paths it can read on the Mac, never the file data. */
export const payloadAttachments = (batch: Message[]) => batch.flatMap((m) => (m.attachments ?? []).map(({ path, name, mime }) => ({ path, name, mime })));

/** Hands each file to main to copy into attachments/; refused files are returned as messages. */
export async function attachFiles(files: File[]): Promise<{ saved: Attachment[]; errors: string[] }> {
  const saved: Attachment[] = [];
  const errors: string[] = [];
  for (const file of files) {
    const label = file.name || 'file';
    if (!looksAttachable(file)) {
      errors.push(`${label}: not a supported image, PDF, or video`);
      continue;
    }
    try {
      const source = window.grok?.pathForFile?.(file) || '';
      const result = source
        ? await window.grok!.saveAttachmentPath(file.name || 'attachment', source)
        : await window.grok!.saveAttachment(file.name || 'pasted file', new Uint8Array(await file.arrayBuffer()));
      if ('error' in result) {
        errors.push(`${label}: ${result.error}`);
        window.grok?.logError('attach', `${label}: ${result.error}`);
        continue;
      }
      const size = IMAGE_TYPES.includes(result.mime)
        ? await createImageBitmap(file).then(
            (b) => {
              const wh = { width: b.width, height: b.height };
              b.close();
              return wh;
            },
            () => ({}),
          )
        : {};
      saved.push({ ...result, ...size });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`${label}: ${message}`);
      window.grok?.logError('attach', message);
    }
  }
  return { saved, errors };
}
