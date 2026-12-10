import type { TabDef, TabId } from '../data/tabs';

const MOD = navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl+';

export function TabRail({ tabs, active, onSelect }: { tabs: TabDef[]; active: TabId; onSelect: (id: TabId) => void }) {
  return (
    <nav className="tab-rail" role="tablist" aria-orientation="vertical">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={t.id === active}
          className={`tab-rail-tab${t.id === active ? ' active' : ''}`}
          title={`${t.label} (${MOD}${t.key})`}
          onClick={() => onSelect(t.id)}
        >
          <span className="tab-rail-label">{t.label}</span>
        </button>
      ))}
    </nav>
  );
}
