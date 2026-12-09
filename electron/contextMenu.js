/**
 * The native right-click menu, for every part of the page without its own menu: Copy link on links, Copy for a
 * selection, and Cut/Copy/Paste in text fields. An empty template means no menu.
 * @param {Pick<Electron.ContextMenuParams, 'linkURL' | 'selectionText' | 'isEditable' | 'editFlags'>} params
 * @param {(text: string) => void} writeText
 * @returns {Electron.MenuItemConstructorOptions[]}
 */
function contextMenuTemplate(params, writeText) {
  /** @type {Electron.MenuItemConstructorOptions[]} */
  const items = [];
  if (params.linkURL) items.push({ label: 'Copy link', click: () => writeText(params.linkURL) });
  if (params.isEditable) {
    items.push(
      { role: 'cut', enabled: params.editFlags.canCut },
      { role: 'copy', enabled: params.editFlags.canCopy },
      { role: 'paste', enabled: params.editFlags.canPaste },
    );
  } else if (params.selectionText.trim()) {
    items.push({ role: 'copy' });
  }
  return items;
}

module.exports = { contextMenuTemplate };
