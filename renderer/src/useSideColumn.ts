import { useEffect, useState } from 'react';

/**
 * A side column's collapsed state. While `squeezed` (the file panel is docked) it shows collapsed without saving
 * that; its toggle then expands it until the squeeze ends, and the saved state comes back.
 */
export function useSideColumn(load: () => boolean, save: (collapsed: boolean) => void, squeezed: boolean): [boolean, () => void] {
  const [saved, setSaved] = useState(load);
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    if (!squeezed) setPeek(false);
  }, [squeezed]);
  if (squeezed) return [!peek, () => setPeek(!peek)];
  return [
    saved,
    () => {
      save(!saved);
      setSaved(!saved);
    },
  ];
}
