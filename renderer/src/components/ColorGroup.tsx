import { contrastRatio, formatContrast } from '../data/colors';

export interface ColorField {
  label: string;
  value: string;
  defaultValue: string;
  onChange: (value: string) => void;
}

function ColorRow({ label, value, defaultValue, onChange }: ColorField) {
  return (
    <div className="appearance-row">
      <label>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
        {label}
      </label>
      <button type="button" className="appearance-reset" onClick={() => onChange(defaultValue)} disabled={value === defaultValue}>
        Reset
      </button>
    </div>
  );
}

/** A text color and the surface behind it: a picker and its own Reset for each, and their WCAG contrast. */
export function ColorGroup({ title, text, surface }: { title: string; text: ColorField; surface: ColorField }) {
  return (
    <section className="appearance-group">
      <div className="appearance-group-title">
        {title}
        <span className="appearance-contrast" title={`${text.label} against ${surface.label.toLowerCase()} (WCAG contrast)`}>
          {formatContrast(contrastRatio(text.value, surface.value))}
        </span>
      </div>
      <ColorRow {...text} />
      <ColorRow {...surface} />
    </section>
  );
}
