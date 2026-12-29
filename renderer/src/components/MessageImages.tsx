import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { imageUrl, isImageAttachment, isPdfAttachment, isVideoAttachment, type Attachment } from '../data/attachments';

/** Images, PDF chips, and video players; with onRemove (the composer's pending files) each gets a ×. */
export function MessageImages({ images, onRemove }: { images: Attachment[]; onRemove?: (index: number) => void }) {
  const [open, setOpen] = useState<Attachment | null>(null);
  return (
    <div className="message-images">
      {images.map((item, i) => (
        <AttachmentView key={`${item.path}-${i}`} item={item} onOpenImage={() => setOpen(item)} onRemove={onRemove && (() => onRemove(i))} />
      ))}
      {open && isImageAttachment(open) && <ImageOverlay image={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function AttachmentView({ item, onOpenImage, onRemove }: { item: Attachment; onOpenImage: () => void; onRemove?: () => void }) {
  return (
    <span className={`image-thumb${isVideoAttachment(item) ? ' video-thumb' : ''}${isPdfAttachment(item) ? ' file-thumb' : ''}`}>
      {isPdfAttachment(item) ? (
        <PdfChip item={item} />
      ) : isVideoAttachment(item) ? (
        <VideoPreview item={item} />
      ) : (
        <ImageThumb image={item} onOpen={onOpenImage} />
      )}
      {onRemove && (
        <button type="button" className="image-thumb-remove" aria-label={`Remove ${item.name}`} title="Remove" onClick={onRemove}>
          ×
        </button>
      )}
    </span>
  );
}

function ImageThumb({ image, onOpen }: { image: Attachment; onOpen: () => void }) {
  const [missing, setMissing] = useState(false);
  return missing ? (
    <span className="image-missing" title={image.path}>
      image missing
    </span>
  ) : (
    <button type="button" className="image-thumb-open" title={image.name} onClick={onOpen}>
      <img src={imageUrl(image.path)} alt={image.name} draggable={false} onError={() => setMissing(true)} />
    </button>
  );
}

function PdfChip({ item }: { item: Attachment }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <button
      type="button"
      className="file-chip"
      title={error || `Open ${item.name}`}
      onClick={() => {
        void window.grok?.openAttachment(item.path).then((result) => {
          if (result && 'error' in result) setError(result.error === 'file missing' ? 'file missing' : "Couldn't open the PDF");
          else setError(null);
        });
      }}
    >
      <span className="file-chip-kind">PDF</span>
      <span className="file-chip-name">{error || item.name}</span>
    </button>
  );
}

function VideoPreview({ item }: { item: Attachment }) {
  const [missing, setMissing] = useState(false);
  return missing ? (
    <span className="image-missing" title={item.path}>
      video missing
    </span>
  ) : (
    <video className="message-video" src={imageUrl(item.path)} controls preload="metadata" title={item.name} onError={() => setMissing(true)} />
  );
}

function ImageOverlay({ image, onClose }: { image: Attachment; onClose: () => void }) {
  // Capture phase, so Escape closes only the overlay, not a reply or the drawer under it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return createPortal(
    <div className="image-overlay" role="dialog" aria-label={image.name} title="Click or press Esc to close" onClick={onClose}>
      <img src={imageUrl(image.path)} alt={image.name} />
    </div>,
    document.body,
  );
}
