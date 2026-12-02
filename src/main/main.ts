import { app, BrowserWindow, dialog, session, shell } from 'electron';
import { join } from 'node:path';
import { BetterSqliteDb } from './db/betterSqliteAdapter';
import { runMigrations } from './db/migrate';
import { registerIpc } from './ipc';
import type { Db } from './db/types';

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
let db: Db | null = null;

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 1100, minHeight: 700,
    backgroundColor: '#0f1a14', title: '2K25 Tour League Manager', show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });
  win.once('ready-to-show', () => win.show());

  // The renderer may only ever show our own pages; external links open in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!(DEV_URL && url.startsWith(DEV_URL)) && !url.startsWith('file://')) e.preventDefault();
  });

  if (DEV_URL) void win.loadURL(DEV_URL);
  else void win.loadFile(join(__dirname, '..', 'renderer', 'index.html'));
}

function startDatabase(): { db: Db; path: string } {
  const path = join(app.getPath('userData'), 'tour-league.db');
  const opened = BetterSqliteDb.open(path);
  runMigrations(opened);
  return { db: opened, path };
}

if (!app.requestSingleInstanceLock()) {
  app.quit(); // two instances on one database file would risk corruption
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });

  void app.whenReady().then(() => {
    try {
      const started = startDatabase();
      db = started.db;
      registerIpc(started.db, started.path);
    } catch (err) {
      dialog.showErrorBox('Database could not be opened', err instanceof Error ? err.message : String(err));
      app.quit();
      return;
    }
    if (!DEV_URL) {
      session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
        cb({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': ["default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'"] } });
      });
    }
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });

  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('before-quit', () => { try { db?.close(); } catch { /* already closed */ } });
}
