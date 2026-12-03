import { useEffect, useRef, useState } from 'react';
import {
  BOT_BUBBLE_BG,
  BOT_TEXT_PRESETS,
  DEFAULT_BOT_TEXT,
  applyBotTextColor,
  contrastRatio,
  formatContrast,
  loadBotTextColor,
} from '../data/botTextColor';

export function AppearanceButton() {
  const [open, setOpen] = useState(false);
  const [color, setColor] = useState(() => loadBotTextColor() ?? DEFAULT_BOT_TEXT);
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

  const pick = (next: string | null) => {
    setColor(next ?? DEFAULT_BOT_TEXT);
    applyBotTextColor(next);
  };

  return (
    <div className="appearance" ref={ref}>
      <button className="settings-btn" onClick={() => setOpen(!open)} title="Appearance" aria-label="Appearance" aria-expanded={open}>
        Aa
      </button>
      {open && (
        <div className="appearance-popover" role="dialog" aria-label="Appearance">
          <label className="appearance-row">
            Bot text color
            <input type="color" value={color} onChange={(e) => pick(e.target.value)} />
            <span className="appearance-contrast" title="Contrast against the bot bubble (WCAG)">
              {formatContrast(contrastRatio(color, BOT_BUBBLE_BG))}
            </span>
          </label>
          <div className="appearance-swatches">
            {BOT_TEXT_PRESETS.map((preset) => (
              <button
                key={preset}
                className={`appearance-swatch ${preset === color ? 'chosen' : ''}`}
                style={{ background: preset }}
                title={preset}
                aria-label={`Use ${preset}`}
                onClick={() => pick(preset)}
              />
            ))}
          </div>
          <button className="appearance-reset" onClick={() => pick(null)} disabled={color === DEFAULT_BOT_TEXT}>
            Reset to default
          </button>
        </div>
      )}
    </div>
  );
}
