import { useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { slackMentionLabel } from '../data/slackMentions';
import { saveSlackUserName, useSlackUsers } from '../useSlackUsers';
import { ContextMenu, menuPosition, type MenuPosition } from './ContextMenu';

/** An @Name pill. Unknown ids are muted and open a name field; a known pill can be renamed from its menu. */
export function SlackMention({ id, label }: { id: string; label?: string }) {
  const users = useSlackUsers();
  const shown = slackMentionLabel(id, label, users);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [menu, setMenu] = useState<MenuPosition | null>(null);
  const skipSave = useRef(false);

  const startEdit = () => {
    setDraft(users[id] ?? label ?? '');
    setEditing(true);
    setMenu(null);
  };

  const save = (event?: FormEvent) => {
    event?.preventDefault();
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    const name = draft.trim();
    setEditing(false);
    if (name) void saveSlackUserName(id, name);
  };

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      skipSave.current = true;
      setEditing(false);
    }
  };

  if (editing) {
    return (
      <form className="slack-mention-edit" onSubmit={save}>
        <input
          className="slack-mention-input"
          aria-label={`Name for ${id}`}
          value={draft}
          maxLength={80}
          autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => save()}
          onKeyDown={onKey}
        />
      </form>
    );
  }

  const openMenu = (event: MouseEvent) => {
    if (!shown.known) return;
    event.preventDefault();
    event.stopPropagation();
    setMenu(menuPosition(event, 1));
  };

  return (
    <>
      <button
        type="button"
        className={`slack-mention${shown.known ? '' : ' unknown'}`}
        title={shown.known ? id : `Name this Slack user (${id})`}
        onClick={shown.known ? undefined : startEdit}
        onContextMenu={openMenu}
      >
        {shown.text}
      </button>
      {menu && (
        <ContextMenu at={menu} onClose={() => setMenu(null)} items={[{ label: 'Rename…', onSelect: startEdit }]} />
      )}
    </>
  );
}
