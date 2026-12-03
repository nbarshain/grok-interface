import { useEffect, useRef, useState } from 'react';
import { DEFAULT_COLORS, applyColors, contrastRatio, formatContrast, loadColors, type ColorKey, type Colors } from '../data/colors';

const GROUPS: { title: string; text: ColorKey; bubble: ColorKey }[] = [
  { title: 'Bot messages', text: 'botText', bubble: 'botBubble' },
  { title: 'My messages', text: 'userText', bubble: 'userBubble' },
];

export function AppearanceButton() {
  const [open, setOpen] = useState(false);
  const [colors, setColors] = useState(loadColors);
  const ref = useRef<HTMLDivElement>(null);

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

  const update = (next: Colors) => {
    setColors(next);
    applyColors(next);
  };
  const isDefault = (k: ColorKey) => colors[k] === DEFAULT_COLORS[k];

  const picker = (k: ColorKey, label: string) => (
    <div className="appearance-row">
      <label>
        <input type="color" value={colors[k]} onChange={(e) => update({ ...colors, [k]: e.target.value })} />
        {label}
      </label>
      <button className="appearance-reset" onClick={() => update({ ...colors, [k]: DEFAULT_COLORS[k] })} disabled={isDefault(k)}>
        Reset
      </button>
    </div>
  );

  return (
    <div className="appearance" ref={ref}>
      <button className="settings-btn" onClick={() => setOpen(!open)} title="Appearance" aria-label="Appearance" aria-expanded={open}>
        Aa
      </button>
      {open && (
        <div className="appearance-popover" role="dialog" aria-label="Appearance">
          {GROUPS.map((g) => (
            <section key={g.title} className="appearance-group">
              <div className="appearance-group-title">
                {g.title}
                <span className="appearance-contrast" title="Text against bubble (WCAG contrast)">
                  {formatContrast(contrastRatio(colors[g.text], colors[g.bubble]))}
                </span>
              </div>
              {picker(g.text, 'Text')}
              {picker(g.bubble, 'Bubble')}
            </section>
          ))}
          <button
            className="appearance-reset appearance-reset-all"
            onClick={() => update(DEFAULT_COLORS)}
            disabled={Object.keys(DEFAULT_COLORS).every((k) => isDefault(k as ColorKey))}
          >
            Reset all
          </button>
        </div>
      )}
    </div>
  );
}
