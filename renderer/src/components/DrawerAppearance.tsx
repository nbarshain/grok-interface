import { useEffect, useRef, useState } from 'react';
import {
  DRAWER_PRESETS, drawerColors, withDrawerColor, withDrawerPreset, type DrawerColors, type DrawerPreset, type DrawerTheme,
} from '../data/drawerColors';
import { ColorGroup, type ColorField } from './ColorGroup';

interface DrawerAppearanceProps {
  theme: DrawerTheme;
  onChange: (theme: DrawerTheme) => void;
}

const PRESETS = Object.keys(DRAWER_PRESETS) as DrawerPreset[];

export function DrawerAppearance({ theme, onChange }: DrawerAppearanceProps) {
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

  const colors = drawerColors(theme);
  const field = (key: keyof DrawerColors, label: string): ColorField => ({
    label,
    value: colors[key],
    defaultValue: DRAWER_PRESETS[theme.preset].colors[key],
    onChange: (value) => onChange(withDrawerColor(theme, key, value)),
  });

  return (
    <div className="appearance drawer-appearance" ref={ref}>
      <button type="button" className="markdown-drawer-cursor" title="Drawer colors" aria-label="Drawer colors" aria-expanded={open} onClick={() => setOpen(!open)}>
        Aa
      </button>
      {open && (
        <div className="appearance-popover drawer-appearance-popover" role="dialog" aria-label="Drawer colors">
          <div className="appearance-presets" role="group" aria-label="Theme">
            {PRESETS.map((p) => (
              <button key={p} type="button" aria-pressed={theme.preset === p} onClick={() => onChange(withDrawerPreset(p))}>
                {DRAWER_PRESETS[p].label}
              </button>
            ))}
          </div>
          <ColorGroup title="Drawer colors" text={field('text', 'Text')} surface={field('background', 'Background')} />
        </div>
      )}
    </div>
  );
}
