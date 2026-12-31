const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('grok', {
  /** @param {number} count */
  setBadge: (count) => ipcRenderer.send('set-badge', count),

  loadState: () => ipcRenderer.invoke('load-state'),

  loadSlackUsers: () => ipcRenderer.invoke('load-slack-users'),

  /** @param {string} id @param {string} name */
  saveSlackUser: (id, name) => ipcRenderer.invoke('save-slack-user', id, name),

  /** @param {(users: Record<string, string>) => void} callback */
  onSlackUsers: (callback) => {
    /** @param {unknown} _event @param {Record<string, string>} users */
    const listener = (_event, users) => callback(users);
    ipcRenderer.on('slack-users-update', listener);
    return () => ipcRenderer.removeListener('slack-users-update', listener);
  },

  /** @param {object} data */
  saveState: (data) => ipcRenderer.invoke('save-state', data),

  loadTodos: () => ipcRenderer.invoke('load-todos'),

  /** @param {object[]} items */
  saveTodos: (items) => ipcRenderer.invoke('save-todos', items),

  loadFollowups: () => ipcRenderer.invoke('load-followups'),

  /** @param {string | null} date YYYY-MM-DD: open that week; null: this week */
  openCalendarWeek: (date) => ipcRenderer.invoke('open-calendar-week', date),

  /** @param {object[]} items */
  saveFollowups: (items) => ipcRenderer.invoke('save-followups', items),

  /** @param {string} threadId */
  deleteThread: (threadId) => ipcRenderer.invoke('delete-thread', threadId),

  /** @param {string[]} ids */
  unsendMessages: (ids) => ipcRenderer.invoke('unsend-messages', ids),

  getConfig: () => ipcRenderer.invoke('get-config'),

  /** @param {{ webhookUrl: string, webhookKey?: string, slackAppToken?: string }} config */
  saveConfig: (config) => ipcRenderer.invoke('save-config', config),

  resetSlackUser: () => ipcRenderer.invoke('reset-slack-user'),

  /** @param {(status: object) => void} callback */
  onSlackStatus: (callback) => {
    /** @param {unknown} _event @param {object} status */
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('slack-status', listener);
    return () => ipcRenderer.removeListener('slack-status', listener);
  },

  /** @param {(user: object) => void} callback the Slack user the first shortcut click just claimed */
  onSlackUser: (callback) => {
    /** @param {unknown} _event @param {object} user */
    const listener = (_event, user) => callback(user);
    ipcRenderer.on('slack-user', listener);
    return () => ipcRenderer.removeListener('slack-user', listener);
  },

  /**
   * The callback gets each Slack shortcut link; registering tells main this page can open them, so queued ones arrive.
   * @param {(link: string) => void} callback
   */
  onSlackShortcut: (callback) => {
    /** @param {unknown} _event @param {string} link */
    const listener = (_event, link) => callback(link);
    ipcRenderer.on('slack-shortcut', listener);
    void ipcRenderer.invoke('slack-shortcut-ready');
    return () => ipcRenderer.removeListener('slack-shortcut', listener);
  },

  /** @param {object} payload */
  sendToBot: (payload) => ipcRenderer.invoke('send-to-bot', payload),

  /** @param {string} threadId @param {string} markdown writes attachments/fork-<threadId>.md and resolves to { path } or { error } */
  saveForkContext: (threadId, markdown) => ipcRenderer.invoke('save-fork-context', threadId, markdown),

  /** @param {string} messageId @param {string} markdown writes attachments/reply-<messageId>.md and resolves to { path } or { error } */
  saveReplyContext: (messageId, markdown) => ipcRenderer.invoke('save-reply-context', messageId, markdown),

  /** @param {string} fileName bare ticket or PR file name; main re-validates it */
  openDiff: (fileName) => ipcRenderer.invoke('open-diff', fileName),

  /** @param {string} fileName same names as openDiff; reads the proposed file */
  readMarkdown: (fileName) => ipcRenderer.invoke('read-markdown', fileName),

  /**
   * Watches a file open in the drawer; the callback gets its new text, or null once it's removed. Returns the stop.
   * @param {string} fileName @param {(text: string | null) => void} callback
   */
  watchMarkdown: (fileName, callback) => {
    /** @param {unknown} _event @param {{ fileName: string, text: string | null }} change */
    const listener = (_event, change) => change.fileName === fileName && callback(change.text);
    ipcRenderer.on('markdown-changed', listener);
    void ipcRenderer.invoke('watch-markdown', fileName);
    return () => {
      ipcRenderer.removeListener('markdown-changed', listener);
      void ipcRenderer.invoke('unwatch-markdown', fileName);
    };
  },

  /** @param {string} fileName a ticket rewrite name @param {number} waitMs resolves true once its backup exists */
  waitForBackup: (fileName, waitMs) => ipcRenderer.invoke('wait-for-backup', fileName, waitMs),

  /** @param {string} text */
  copyText: (text) => ipcRenderer.invoke('copy-text', text),

  readClipboardText: () => ipcRenderer.invoke('read-clipboard-text'),

  /** @param {string} fileName same names as openDiff; copies the proposed file's absolute path and resolves to it */
  copyFilePath: (fileName) => ipcRenderer.invoke('copy-file-path', fileName),

  /** @param {string[]} fileNames same names as openDiff; resolves to { [fileName]: exists } */
  filesExist: (fileNames) => ipcRenderer.invoke('files-exist', fileNames),

  /** @param {string} fileName @param {string} text main only writes files opened with readMarkdown */
  saveMarkdown: (fileName, text) => ipcRenderer.invoke('save-markdown', fileName, text),

  /** @param {string} fileName same names as readMarkdown; snapshots the bytes on disk and resolves to { state, approvedAt } or { error } */
  approveFile: (fileName) => ipcRenderer.invoke('approve-file', fileName),

  /** @param {string} fileName removes the approval and its snapshot; resolves to { state: 'none' } or { error } */
  unapproveFile: (fileName) => ipcRenderer.invoke('unapprove-file', fileName),

  /** @param {string[]} fileNames resolves to { [fileName]: { state: 'none' | 'approved' | 'changed', approvedAt? } } */
  approvalStates: (fileNames) => ipcRenderer.invoke('approval-states', fileNames),

  /** @param {string} fileName resolves to { before, after, approvedAt } (approved snapshot, file on disk) or null */
  approvalDiff: (fileName) => ipcRenderer.invoke('approval-diff', fileName),

  /** @param {string} name @param {Uint8Array} bytes main copies the file into attachments/ and returns { path, name, mime } or { error } */
  saveAttachment: (name, bytes) => ipcRenderer.invoke('save-attachment', name, bytes),

  /** @param {File} file absolute path on disk, or '' when the file has none (a paste) */
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch {
      return '';
    }
  },

  /** @param {string} name @param {string} source main copies that file into attachments/ */
  saveAttachmentPath: (name, source) => ipcRenderer.invoke('save-attachment-path', name, source),

  /** @param {string} file opens a PDF already inside attachments/ or inbox/ */
  openAttachment: (file) => ipcRenderer.invoke('open-attachment', file),

  /** @param {(items: object[], removed?: string[]) => void} callback bot to-dos main just added from the inbox, or ids it purged */
  onTodosUpdate: (callback) => {
    /** @param {unknown} _event @param {object[]} items @param {string[]} [removed] */
    const listener = (_event, items, removed) => callback(items, removed);
    ipcRenderer.on('todos-update', listener);
    return () => ipcRenderer.removeListener('todos-update', listener);
  },

  /** @param {(items: object[], removed?: string[]) => void} callback bot follow-ups main just added or replaced from the inbox, or ids it purged */
  onFollowupsUpdate: (callback) => {
    /** @param {unknown} _event @param {object[]} items @param {string[]} [removed] */
    const listener = (_event, items, removed) => callback(items, removed);
    ipcRenderer.on('followups-update', listener);
    return () => ipcRenderer.removeListener('followups-update', listener);
  },

  /** @param {string} where @param {string} message written to dev.log */
  logError: (where, message) => ipcRenderer.send('renderer-error', where, message),

  /** @param {(ok: boolean) => void} callback false after repeated failed syncs, true after the next success */
  onConnection: (callback) => {
    /** @param {unknown} _event @param {boolean} ok */
    const listener = (_event, ok) => callback(ok);
    ipcRenderer.on('connection', listener);
    return () => ipcRenderer.removeListener('connection', listener);
  },

  /** @param {(update: object) => void} callback */
  onInboxUpdate: (callback) => {
    /** @param {unknown} _event @param {object} update */
    const listener = (_event, update) => callback(update);
    ipcRenderer.on('inbox-update', listener);
    return () => ipcRenderer.removeListener('inbox-update', listener);
  },
});
