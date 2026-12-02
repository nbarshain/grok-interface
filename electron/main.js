const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const isDev = !app.isPackaged;
const RENDERER_PORT = process.env.RENDERER_PORT || 5173;
const BASE_URL = isDev
  ? `http://127.0.0.1:${RENDERER_PORT}`
  : `file://${path.join(__dirname, '../renderer/dist/index.html')}`;

let win = null;

/**
 * @param {number} count
 */
function setBadge(count) {
  console.log(`[Electron] Setting badge count to: ${count}`);
  if (app.dock) {
    app.dock.setBadge(count > 0 ? String(count) : '');
  } else {
    app.setBadgeCount(count);
  }
}

function getStorePath() {
  return path.join(app.getPath('userData'), 'store.json');
}

/**
 * @returns {object|null}
 */
function loadState() {
  const storePath = getStorePath();
  try {
    if (!fs.existsSync(storePath)) {
      console.log(`[Electron] load: no store at ${storePath}`);
      return null;
    }
    const data = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    console.log(
      `[Electron] load: ${data.threads.length} threads, ${data.messages.length} messages from ${storePath}`
    );
    return data;
  } catch (err) {
    console.error('[Electron] Failed to load state:', err);
    return null;
  }
}

/**
 * @param {{ threads: unknown[], messages: unknown[] }} data
 */
function saveState(data) {
  const storePath = getStorePath();
  const tempPath = storePath + '.tmp';
  try {
    const dir = path.dirname(storePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tempPath, storePath);
    console.log(
      `[Electron] save: ${data.threads.length} threads, ${data.messages.length} messages to ${storePath}`
    );
  } catch (err) {
    console.error('[Electron] Failed to save state:', err);
    throw err;
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    title: 'Grok Interface',
    backgroundColor: '#0f0f14',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  win.on('page-title-updated', (e) => e.preventDefault());

  if (isDev) {
    win.loadURL(BASE_URL);
  } else {
    win.loadFile(path.join(__dirname, '../renderer/dist/index.html'));
  }
}

function start() {
  app.setName('Grok Interface');

  ipcMain.on('set-badge', (event, count) => {
    setBadge(count);
  });

  ipcMain.handle('load-state', () => {
    return loadState();
  });

  ipcMain.handle('save-state', (event, data) => {
    saveState(data);
  });

  app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

start();
