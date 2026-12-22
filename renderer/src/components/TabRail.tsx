import type { TabDef, TabId } from '../data/tabs';

const MOD = navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl+';

export function TabRail({
  tabs,
  active,
  onSelect,
  badges = {},
}: {
  tabs: TabDef[];
  active: TabId;
  onSelect: (id: TabId) => void;
  badges?: Partial<Record<TabId, number>>;
}) {
  return (
    <nav className="tab-rail" role="tablist" aria-orientation="vertical">
      {tabs.map((t) => {
        const count = badges[t.id] ?? 0;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={t.id === active}
            className={`tab-rail-tab${t.id === active ? ' active' : ''}`}
            title={`${t.label} (${MOD}${t.key})`}
            onClick={() => onSelect(t.id)}
          >
            {count > 0 && (
              <span className="tab-rail-badge" aria-label={`${count} need attention`}>
                {count}
              </span>
            )}
            <span className="tab-rail-label">{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
