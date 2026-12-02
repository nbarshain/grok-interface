const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('grok', {
  /**
   * @param {number} count
   */
  setBadge: (count) => {
    ipcRenderer.send('set-badge', count);
  },

  /**
   * @returns {Promise<object|null>}
   */
  loadState: () => {
    return ipcRenderer.invoke('load-state');
  },

  /**
   * @param {object} data
   * @returns {Promise<void>}
   */
  saveState: (data) => {
    return ipcRenderer.invoke('save-state', data);
  },
});
