import { useEffect, useRef, useState } from 'react';
import { DEFAULT_DRAWER_COLORS, type DrawerColors } from '../data/drawerColors';
import { ColorGroup, type ColorField } from './ColorGroup';

interface DrawerAppearanceProps {
  colors: DrawerColors;
  onChange: (colors: DrawerColors) => void;
}

export function DrawerAppearance({ colors, onChange }: DrawerAppearanceProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // The drawer leaves Escape and outside clicks to this popover while it's open (see OPEN_POPUP).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const field = (key: keyof DrawerColors, label: string): ColorField => ({
    label,
    value: colors[key],
    defaultValue: DEFAULT_DRAWER_COLORS[key],
    onChange: (value) => onChange({ ...colors, [key]: value }),
  });

  return (
    <div className="appearance drawer-appearance" ref={ref}>
      <button type="button" className="markdown-drawer-cursor" title="Drawer colors" aria-label="Drawer colors" aria-expanded={open} onClick={() => setOpen(!open)}>
        Aa
      </button>
      {open && (
        <div className="appearance-popover drawer-appearance-popover" role="dialog" aria-label="Drawer colors">
          <ColorGroup title="Drawer colors" text={field('text', 'Text')} surface={field('background', 'Background')} />
        </div>
      )}
    </div>
  );
}
