import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { imageUrl, type Attachment } from '../data/attachments';

/** Thumbnails that open full size; with onRemove (the composer's pending images) each gets a ×. */
export function MessageImages({ images, onRemove }: { images: Attachment[]; onRemove?: (index: number) => void }) {
  const [open, setOpen] = useState<Attachment | null>(null);
  return (
    <div className="message-images">
      {images.map((image, i) => (
        <ImageThumb key={`${image.path}-${i}`} image={image} onOpen={() => setOpen(image)} onRemove={onRemove && (() => onRemove(i))} />
      ))}
      {open && <ImageOverlay image={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ImageThumb({ image, onOpen, onRemove }: { image: Attachment; onOpen: () => void; onRemove?: () => void }) {
  const [missing, setMissing] = useState(false);
  return (
    <span className="image-thumb">
      {missing ? (
        <span className="image-missing" title={image.path}>
          image missing
        </span>
      ) : (
        <button type="button" className="image-thumb-open" title={image.name} onClick={onOpen}>
          <img src={imageUrl(image.path)} alt={image.name} draggable={false} onError={() => setMissing(true)} />
        </button>
      )}
      {onRemove && (
        <button type="button" className="image-thumb-remove" aria-label={`Remove ${image.name}`} title="Remove" onClick={onRemove}>
          ×
        </button>
      )}
    </span>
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
