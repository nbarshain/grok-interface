const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('grok', {
  /** @param {number} count */
  setBadge: (count) => ipcRenderer.send('set-badge', count),

  loadState: () => ipcRenderer.invoke('load-state'),

  /** @param {object} data */
  saveState: (data) => ipcRenderer.invoke('save-state', data),

  /** @param {string} threadId */
  deleteThread: (threadId) => ipcRenderer.invoke('delete-thread', threadId),

  getConfig: () => ipcRenderer.invoke('get-config'),

  /** @param {{ webhookUrl: string, webhookKey?: string }} config */
  saveConfig: (config) => ipcRenderer.invoke('save-config', config),

  /** @param {object} payload */
  sendToBot: (payload) => ipcRenderer.invoke('send-to-bot', payload),

  /** @param {(update: object) => void} callback */
  onInboxUpdate: (callback) => {
    /** @param {unknown} _event @param {object} update */
    const listener = (_event, update) => callback(update);
    ipcRenderer.on('inbox-update', listener);
    return () => ipcRenderer.removeListener('inbox-update', listener);
  },
});
