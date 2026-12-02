const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('grok', {
  /**
   * @param {number} count
   */
  setBadge: (count) => {
    ipcRenderer.send('set-badge', count);
  },
});
