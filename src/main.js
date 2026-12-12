'use strict';
// Electron shell: the Clips tab in stats.cc, the stats.cc ad block, the window, tray, global hotkey,
// notifications, start with Windows, updates.
const path = require('path');
const fs = require('fs');
const {
  app, BrowserWindow, Tray, Menu, nativeImage, globalShortcut, Notification, shell, dialog, screen, nativeTheme, ipcMain,
} = require('electron');
const { Core, WATCH_EXES } = require('./core');
const { StatsccDock } = require('./statscc-dock');
const { AdBlock, resolverRules } = require('./statscc-adblock');
const { findNewestLog } = require('./overlay-feed');
const { Updater } = require('./updater');

const ROOT = path.join(__dirname, '..');
const ICON = path.join(ROOT, 'assets', 'icon.png');
const TRAY_ICON = path.join(ROOT, 'assets', 'tray.png');

let win = null; // the normal window, made when first needed
let dock = null; // the Clips tab and page in the stats.cc window
let adblock = null; // starts stats.cc with its ad servers blocked
let running = null; // the watched programs that run, from the stats.cc helper (null: not known)
let tray = null;
let core = null;
let quitting = false;
let registeredHotkeys = [];
let updater = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.setAppUserModelId('Siege Clips');
  nativeTheme.themeSource = 'dark';
  app.whenReady().then(boot);
}

async function boot() {
  // An installed copy starts with Windows from its first run, so it is running before stats.cc opens
  // (the ad block) and before Siege starts (recording). Changed in Settings like any other setting.
  const firstRun = !fs.existsSync(path.join(app.getPath('userData'), 'settings.json'));
  updater = new Updater({
    version: app.getVersion(),
    dir: path.join(process.env.LOCALAPPDATA || app.getPath('temp'), 'Siege Clips', 'updates'),
    installDir: app.isPackaged ? path.dirname(process.execPath) : null, // from source: check only
    stateFile: path.join(app.getPath('userData'), 'update-state.json'),
    log: (kind, text) => { if (core) core.log(kind, text); },
    getMode: () => (core ? core.s().updates || 'auto' : 'auto'),
    canInstall: installBlocker,
    quit: () => { quitting = true; app.quit(); },
  });
  core = new Core({
    dataDir: app.getPath('userData'),
    uiDir: path.join(ROOT, 'ui'),
    version: app.getVersion(),
    platform: {
      trash: (f) => shell.trashItem(f),
      reveal: (f) => shell.showItemInFolder(f),
      openPath: (d) => { fs.mkdirSync(d, { recursive: true }); shell.openPath(d); },
      pickFolder: async (current) => {
        const opts = { defaultPath: current, properties: ['openDirectory', 'createDirectory'] };
        const parent = BrowserWindow.getFocusedWindow() || (win && !win.isDestroyed() ? win : null);
        const r = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts);
        return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
      },
      screenSize: () => {
        const d = screen.getPrimaryDisplay();
        return { w: Math.round(d.size.width * d.scaleFactor), h: Math.round(d.size.height * d.scaleFactor) };
      },
      statscc: {
        status: () => (adblock ? adblock.status() : null),
        restart: () => (adblock ? adblock.restartNow() : false),
      },
      runningProcesses: () => running,
      updater,
      packaged: app.isPackaged,
      openUrl: (u) => { if (/^https:\/\/github\.com\//.test(u)) shell.openExternal(u); },
      dockStatus: () => ({
        on: tabWanted(),
        found: !!(dock && dock.state && dock.state.found),
        ok: dock && dock.layout ? dock.layout.ok !== false : null,
        why: dock && dock.layout ? dock.layout.why || null : null,
      }),
    },
  });
  await core.start();
  core.on('clip', notifyClip);
  core.on('hotkey-changed', registerHotkey);
  core.on('login-changed', applyLoginItem);
  core.on('state', updateTray);

  ipcMain.on('drag-clip', (e, id) => {
    const c = core.library.get(id);
    if (!c || !fs.existsSync(c.file)) return;
    let icon = c.thumb && fs.existsSync(c.thumb) ? nativeImage.createFromPath(c.thumb) : nativeImage.createFromPath(ICON);
    if (!icon.isEmpty()) icon = icon.resize({ width: 96 });
    e.sender.startDrag({ file: c.file, icon });
  });

  adblock = new AdBlock({
    log: (kind, text) => core.log(kind, text),
    extraRules: () => core.compat.effective(),
    stateFile: path.join(app.getPath('userData'), 'statscc-adblock.json'),
    logsDir: () => {
      const newest = findNewestLog(core.s().overlayLogDir || null);
      return newest ? path.dirname(newest.file) : null;
    },
  });
  adblock.on('status', () => core.stateChanged());
  adblock.setEnabled(adblockWanted());

  dock = new StatsccDock({
    port: core.port,
    token: core.token,
    preload: path.join(__dirname, 'preload.js'),
    log: (kind, text) => core.log(kind, text),
    onProc: (m) => { core.compat.onStatsccProc(m); adblock.onProc(m); },
    onProcExit: (pid) => adblock.onExit(pid),
    watch: WATCH_EXES,
    onRunning: (names) => {
      running = names ? new Set(names) : null;
      if (running) core.checkProcesses(); // the game starting or closing is acted on at once
    },
  });
  ipcMain.on('dock-click', () => { if (dock && !dock.tabClicked()) showWindow(); });
  core.on('dock-changed', applyDock);
  core.on('adblock-changed', () => {
    adblock.setEnabled(adblockWanted(), { now: true });
    applyDock();
  });
  // Fixes from GitHub can turn the tab or the ad block off for a stats.cc version (src/compat.js).
  core.on('compat-changed', () => {
    adblock.setEnabled(adblockWanted(), { now: true });
    applyDock();
    writeLauncherRules();
  });
  writeLauncherRules();
  // A new stats.cc may need a new Siege Clips: look now rather than in a few hours.
  core.on('statscc-updated', () => {
    core.compat.refresh();
    if (core.s().updates !== 'off') updater.check();
  });
  applyDock();

  updater.on('status', () => core.stateChanged());
  updater.on('updated', ({ to }) => notify('Siege Clips updated', `Version ${to}`, '#/settings'));
  updater.on('ready-to-install', (info) => notify(`Siege Clips ${info.version} is ready`, 'Install it in Settings > Updates.', '#/settings'));
  updater.start();

  createTray();
  registerHotkey();
  if (firstRun && app.isPackaged) core.updateSettings({ launchAtLogin: true });
  applyLoginItem();
  setInterval(updateTray, 3000);
  const hidden = process.argv.includes('--hidden') || core.s().startHidden;
  if (!hidden) {
    // Open in stats.cc when it is there: give the tab a moment to find it first.
    await waitForDock(2500);
    showWindow();
  }
}

// The stats.cc helper runs for the Clips tab, the ad block, or both.
function tabWanted() { return !!core && core.s().statsccTab !== false && core.compat.allowsTab(); }
function adblockWanted() { return !!core && core.s().statsccAdBlock !== false && core.compat.allowsAdblock(); }

// Why an update should not be installed right now (it waits), or null.
function installBlocker() {
  if (!core) return 'Siege Clips is starting';
  if (core.gameRunning) return 'Siege is running';
  if (core.clipper.pending > 0) return 'a clip is being saved';
  for (const j of core.exporter.jobs.values()) if (j.state === 'queued' || j.state === 'running') return 'an export is running';
  if (win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) return 'Siege Clips is open';
  if (dock && dock.pageOpen && dock.panelShown) return 'Siege Clips is open';
  return null;
}

// The block list for "stats.cc without ads.exe" (launcher/launcher.cs), with any fixes from GitHub.
function writeLauncherRules() {
  try {
    const dir = path.join(process.env.LOCALAPPDATA || app.getPath('temp'), 'Siege Clips');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'adblock-rules.txt'), resolverRules(core.compat.effective()));
  } catch {}
}

function notify(title, body, hash) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, silent: true, icon: ICON });
  if (hash) n.on('click', () => showWindow(hash));
  n.show();
}

function applyDock() {
  if (!dock) return;
  const s = core.s();
  const tab = tabWanted();
  const wasOpen = !tab && dock.pageOpen && dock.panelShown;
  dock.set({ tab, procs: s.statsccAdBlock !== false });
  // The tab was turned off from the page inside stats.cc: carry on in the normal window.
  if (wasOpen) showWindow('#/settings');
}

function waitForDock(ms) {
  return new Promise((resolve) => {
    if (!dock || !tabWanted()) { resolve(); return; }
    const end = Date.now() + ms;
    const t = setInterval(() => {
      if (dock.isDocked() || Date.now() > end) { clearInterval(t); resolve(); }
    }, 100);
  });
}

// The normal window, for when stats.cc is not open (or the tab is turned off). Its title bar is
// drawn by the page, in stats.cc's colours; Windows draws the window buttons over it.
function ensureWindow(hash) {
  if (win && !win.isDestroyed()) return false;
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    show: false,
    title: 'Siege Clips',
    icon: ICON,
    backgroundColor: '#19191a',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0f0f10', symbolColor: '#bfbfbf', height: 43 },
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.setMenu(null);
  win.loadURL(`http://127.0.0.1:${core.port}/?t=${core.token}${hash || ''}`);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`http://127.0.0.1:${core.port}/`)) e.preventDefault(); });
  win.once('ready-to-show', () => { win.show(); win.focus(); });
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
  });
  return true;
}

// Opens Siege Clips: as the Clips page in stats.cc when stats.cc can show it, else the normal window.
function showWindow(hash) {
  if (!core) return; // still starting
  if (dock && dock.openPage(hash, { raise: true })) return;
  if (ensureWindow(hash)) return; // shows itself once loaded
  if (hash) win.webContents.send('navigate', hash);
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createTray() {
  const img = nativeImage.createFromPath(fs.existsSync(TRAY_ICON) ? TRAY_ICON : ICON);
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img.resize({ width: 16, height: 16 }));
  tray.setToolTip('Siege Clips');
  tray.on('click', () => showWindow());
  updateTray();
}

function updateTray() {
  if (!tray || !core) return;
  const st = core.recorder.status();
  const recording = st.state === 'recording';
  const s = core.s();
  tray.setToolTip(`Siege Clips: ${recording ? 'recording' : st.state === 'error' ? 'recorder error' : 'not recording'}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Siege Clips', click: () => showWindow() },
    { type: 'separator' },
    { label: `Clip the last ${s.manualSeconds} s${s.hotkey ? `\t${s.hotkey}` : ''}`, enabled: recording, click: () => core.clipNow() },
    recording
      ? { label: 'Stop recording', click: () => core.api().recorder('stop') }
      : { label: 'Start recording', click: () => core.api().recorder('start') },
    { label: 'Open clips folder', click: () => core.api().openFolder('clips') },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}

// Two global hotkeys: save the last few seconds, and open the Clips page (also from in game).
function registerHotkey() {
  for (const k of registeredHotkeys) { try { globalShortcut.unregister(k); } catch {} }
  registeredHotkeys = [];
  const s = core.s();
  const add = (key, okKey, run) => {
    core[okKey] = true;
    if (!key) return;
    if (registeredHotkeys.includes(key)) { core[okKey] = false; core.log('warn', `The hotkey ${key} is set twice`); return; }
    try {
      const ok = globalShortcut.register(key, run);
      core[okKey] = ok;
      if (ok) registeredHotkeys.push(key);
      else core.log('warn', `The hotkey ${key} is in use by another app`);
    } catch (e) {
      core[okKey] = false;
      core.log('warn', `Hotkey ${key} is not valid: ${e.message}`);
    }
  };
  add(s.hotkey, 'hotkeyOk', () => { const r = core.clipNow(); if (!r.ok) core.log('warn', r.error); });
  add(s.openHotkey, 'openHotkeyOk', () => showWindow('#/'));
  updateTray();
}

function applyLoginItem() {
  try {
    // Run from source (npm start), Windows has to start electron.exe with the app folder.
    const args = app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'];
    app.setLoginItemSettings({ openAtLogin: !!core.s().launchAtLogin, path: process.execPath, args });
  } catch {}
}

function notifyClip(rec) {
  if (!core.s().notify || !Notification.isSupported()) return;
  const bits = [rec.match && rec.match.map, rec.round && rec.round.no ? `round ${rec.round.no}` : null, `${rec.duration.toFixed(1)} s`].filter(Boolean);
  const n = new Notification({ title: `Saved: ${rec.title}`, body: bits.join(' · '), silent: true, icon: rec.thumb || ICON });
  n.on('click', () => showWindow(`#/clip/${rec.id}`));
  n.show();
}

app.on('before-quit', () => {
  quitting = true;
  // An update that is downloaded goes in now (auto mode), without starting Siege Clips again.
  if (updater) { try { updater.onQuit(); } catch {} updater.stop(); }
  globalShortcut.unregisterAll();
  if (dock) dock.shutdown();
  if (core) core.shutdown();
});
app.on('window-all-closed', (e) => e.preventDefault());
