const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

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
