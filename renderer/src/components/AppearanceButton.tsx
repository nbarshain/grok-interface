import { useEffect, useRef, useState } from 'react';
import { DEFAULT_COLORS, applyColors, loadColors, type ColorKey, type Colors } from '../data/colors';
import { CHAT_WIDTH, applyChatWidth, clampChatWidth, loadChatWidth } from '../data/chatWidth';
import { ColorGroup, type ColorField } from './ColorGroup';

const GROUPS: { title: string; text: ColorKey; bubble: ColorKey }[] = [
  { title: 'Bot messages', text: 'botText', bubble: 'botBubble' },
  { title: 'My messages', text: 'userText', bubble: 'userBubble' },
  { title: 'Not addressed', text: 'flagText', bubble: 'flagBubble' },
];

export function AppearanceButton() {
  const [open, setOpen] = useState(false);
  const [colors, setColors] = useState(loadColors);
  const [chatWidth, setChatWidth] = useState(loadChatWidth);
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
  const updateWidth = (width: number) => {
    setChatWidth(width);
    applyChatWidth(width);
  };
  const field = (k: ColorKey, label: string): ColorField => ({
    label,
    value: colors[k],
    defaultValue: DEFAULT_COLORS[k],
    onChange: (value) => update({ ...colors, [k]: value }),
  });

  return (
    <div className="appearance" ref={ref}>
      <button className="settings-btn" onClick={() => setOpen(!open)} title="Appearance" aria-label="Appearance" aria-expanded={open}>
        Aa
      </button>
      {open && (
        <div className="appearance-popover" role="dialog" aria-label="Appearance">
          {GROUPS.map((g) => (
            <ColorGroup key={g.title} title={g.title} text={field(g.text, 'Text')} surface={field(g.bubble, 'Bubble')} />
          ))}
          <section className="appearance-group">
            <div className="appearance-group-title">
              Chat width
              <span className="appearance-contrast">{chatWidth}%</span>
            </div>
            <div className="appearance-row">
              <input
                type="range"
                className="appearance-range"
                aria-label="Chat width"
                min={CHAT_WIDTH.min}
                max={CHAT_WIDTH.max}
                step={CHAT_WIDTH.step}
                value={chatWidth}
                onChange={(e) => updateWidth(clampChatWidth(Number(e.target.value)))}
              />
              <button className="appearance-reset" onClick={() => updateWidth(CHAT_WIDTH.default)} disabled={chatWidth === CHAT_WIDTH.default}>
                Reset
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
