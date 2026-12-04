import { useEffect, useRef, useState } from 'react';
import { DEFAULT_DRAWER_COLORS, isDefaultDrawerColors, type DrawerColors } from '../data/drawerColors';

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

  const picker = (key: keyof DrawerColors, label: string) => (
    <div className="appearance-row">
      <label>
        <input type="color" aria-label={label} value={colors[key]} onChange={(e) => onChange({ ...colors, [key]: e.target.value })} />
        {label}
      </label>
    </div>
  );

  return (
    <div className="appearance drawer-appearance" ref={ref}>
      <button type="button" className="markdown-drawer-cursor" title="Drawer colors" aria-label="Drawer colors" aria-expanded={open} onClick={() => setOpen(!open)}>
        Aa
      </button>
      {open && (
        <div className="appearance-popover drawer-appearance-popover" role="dialog" aria-label="Drawer colors">
          <section className="appearance-group">
            <div className="appearance-group-title">Drawer colors</div>
            {picker('background', 'Background')}
            {picker('text', 'Text')}
            <button type="button" className="appearance-reset" disabled={isDefaultDrawerColors(colors)} onClick={() => onChange(DEFAULT_DRAWER_COLORS)}>
              Reset to default
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
