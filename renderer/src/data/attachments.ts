import type { Message } from './types';

/** An image on a message: a file main copied into attachments/ (or Chief of Staff put in the inbox), by absolute path. */
export interface Attachment {
  path: string;
  name: string;
  mime: string;
  width?: number;
  height?: number;
}

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/** Main serves only files inside the attachments and inbox folders on this scheme (electron/attachments.js). */
export const imageUrl = (path: string) => `grok-image://local/${encodeURIComponent(path)}`;

/** What Chief of Staff gets: paths it can read on the Mac, never the image data. */
export const payloadAttachments = (batch: Message[]) => batch.flatMap((m) => (m.attachments ?? []).map(({ path, name, mime }) => ({ path, name, mime })));

/** Hands each image to main to copy into attachments/; ones main refuses are logged and left out. */
export async function attachFiles(files: File[]): Promise<Attachment[]> {
  const saved: Attachment[] = [];
  for (const file of files.filter((f) => IMAGE_TYPES.includes(f.type))) {
    try {
      const size = await createImageBitmap(file).then(
        (b) => {
          const wh = { width: b.width, height: b.height };
          b.close();
          return wh;
        },
        () => ({}),
      );
      const result = await window.grok!.saveAttachment(file.name || 'pasted image', new Uint8Array(await file.arrayBuffer()));
      if ('error' in result) window.grok?.logError('attach', `${file.name}: ${result.error}`);
      else saved.push({ ...result, ...size });
    } catch (err) {
      window.grok?.logError('attach', err instanceof Error ? err.message : String(err));
    }
  }
  return saved;
}
