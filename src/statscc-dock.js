'use strict';
// The Clips tab inside the stats.cc window.
//
// stats.cc's own files are never changed. native/siege-dock.exe finds the stats.cc window, measures
// its tab bar from a picture of the window and keeps two of our windows lined up with it, just above
// it in the stacking order:
//   - the tab: a small window in the tab bar after stats.cc's last tab (ui/tab.html)
//   - the page: the Clips UI over stats.cc's page area while the tab is open
// A press on a control in stats.cc's own header (Home, Leaderboards, ...) closes the page again.
//
// Our windows are only ever shown while stats.cc (or the page) is the active window, so they cannot
// appear over the game. Once shown they stay just above stats.cc and go behind whatever goes in front
// of it, like a part of the stats.cc window. Both can be activated: Chromium throws away a press on a
// window that cannot be (it answers WM_MOUSEACTIVATE with MA_NOACTIVATEANDEAT), so a tab made
// unfocusable never got its clicks. They are only ever shown inactive, so neither takes the focus by
// itself; a click on the tab activates it like a click on any window.
//
// The same helper reports stats.cc's main process (path, start arguments, age) for the ad block, and
// which of the watched programs (the game, stats.cc) are running, so it runs whenever Siege Clips does.
const path = require('path');
const fs = require('fs');
const readline = require('readline');
const { spawn } = require('child_process');
const { BrowserWindow } = require('electron');

const EXE = path.join(__dirname, '..', 'native', 'siege-dock.exe').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
const FREE_AFTER_MS = 60000; // our windows are closed this long after stats.cc is gone

class StatsccDock {
  // watch: program names (a.exe) whose running is reported to onRunning(names), or null while the
  // helper is not running.
  constructor({ port, token, preload, log, onProc, onProcExit, watch, onRunning }) {
    this.port = port;
    this.token = token;
    this.preload = preload;
    this.log = log || (() => {});
    this.onProc = onProc || (() => {});
    this.onProcExit = onProcExit || (() => {});
    this.watch = Array.isArray(watch) ? watch : [];
    this.onRunning = onRunning || (() => {});
    this.tabOn = false; // the Clips tab setting is on
    this.procsOn = false; // stats.cc's process is wanted (the ad block)
    this.proc = null;
    this.fails = 0;
    this.tab = null;
    this.panel = null;
    this.reset();
    this.pageOpen = false; // the Clips page is open; it shows whenever stats.cc can show it
    this.tabShown = false;
    this.panelShown = false;
    this.tabActive = null;
    this.seq = 0;
  }

  get base() { return `http://localhost:${this.port}`; } // not 127.0.0.1: page zoom is kept per host

  reset() {
    this.state = null; // {found, visible, minimized, dpi, window}
    this.layout = null; // {ok, scale, dpi, tab, content} or {ok:false, why}
    this.front = false; // stats.cc or the page is the active window
    this.placedSeq = -1;
  }

  // tab: the Clips tab in stats.cc; procs: reports of stats.cc's main process.
  set({ tab, procs }) {
    const hadTab = this.tabOn;
    this.tabOn = !!tab;
    this.procsOn = !!procs;
    if (hadTab && !this.tabOn) {
      clearTimeout(this.freeTimer);
      this.reset();
      this.pageOpen = false;
      this.destroyWindows();
    }
    if (!this.needed()) {
      clearTimeout(this.restartTimer);
      this.kill();
      this.reset();
      return;
    }
    if (!this.proc) { this.fails = 0; this.spawn(); }
    else if (hadTab !== this.tabOn) this.send(`tab ${this.tabOn ? 1 : 0}`);
  }

  needed() { return this.tabOn || this.procsOn || this.watch.length > 0; }

  // ------------------------------------------------------------------ helper process
  spawn() {
    if (!this.needed() || this.proc) return;
    if (!fs.existsSync(EXE)) {
      this.log('warn', 'native/siege-dock.exe is missing, so there is no Clips tab in stats.cc');
      return;
    }
    let p;
    try {
      p = spawn(EXE, this.tabOn ? ['--track'] : ['--track', '--no-tab'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch (e) {
      this.log('warn', `Clips tab in stats.cc: ${e.message}`);
      return;
    }
    this.proc = p;
    const started = Date.now();
    p.on('error', () => {});
    p.stdin.on('error', () => {});
    readline.createInterface({ input: p.stdout }).on('line', (line) => {
      if (this.proc !== p) return;
      let m;
      try { m = JSON.parse(line); } catch { return; }
      this.onMessage(m);
    });
    p.on('exit', () => {
      if (this.proc !== p) return;
      this.proc = null;
      this.reset();
      this.update();
      this.onProcExit(null);
      this.onRunning(null);
      if (!this.needed()) return;
      this.fails = Date.now() - started < 15000 ? this.fails + 1 : 0;
      if (this.fails > 5) {
        this.log('warn', 'The stats.cc tab helper keeps stopping; the Clips tab is off until Siege Clips restarts');
        return;
      }
      this.restartTimer = setTimeout(() => this.spawn(), 2000);
    });
  }

  kill() {
    const p = this.proc;
    if (!p) return;
    this.proc = null;
    try { p.stdin.end('quit\n'); } catch {}
    setTimeout(() => { try { p.kill(); } catch {} }, 1000).unref();
  }

  send(cmd) {
    const p = this.proc;
    if (p && p.stdin.writable) {
      try { p.stdin.write(`${cmd}\n`); } catch {}
    }
  }

  onMessage(m) {
    if (m.type === 'proc') { this.onProc(m); return; }
    if (m.type === 'proc-exit') { this.onProcExit(Number(m.pid)); return; }
    if (m.type === 'running') { this.onRunning(Array.isArray(m.names) ? m.names.map(String) : []); return; }
    if (m.type === 'ready' && this.watch.length) this.send(`watch ${this.watch.join(',')}`);
    if (!this.tabOn) return; // tab messages still on their way after "tab 0"
    switch (m.type) {
      case 'ready':
        if (this.alive()) this.sendHwnds();
        break;
      case 'state':
        this.state = m;
        if (!m.found) {
          this.layout = null;
          this.front = false;
          clearTimeout(this.freeTimer);
          this.freeTimer = setTimeout(() => { if (!this.state || !this.state.found) this.destroyWindows(); }, FREE_AFTER_MS);
        } else {
          clearTimeout(this.freeTimer);
          this.ensureWindows();
        }
        break;
      case 'layout':
        if (!m.ok && this.tabShown) this.log('info', `Clips tab in stats.cc hidden: ${m.why || 'tab bar not found'}`);
        this.layout = m;
        this.applyZoom();
        break;
      case 'front':
        this.front = !!m.on;
        break;
      case 'placed':
        this.placedSeq = Number(m.seq);
        break;
      case 'header-click':
        this.close();
        return;
      default:
        return;
    }
    this.update();
  }

  // ------------------------------------------------------------------ windows
  alive() { return !!(this.tab && !this.tab.isDestroyed() && this.panel && !this.panel.isDestroyed()); }

  ensureWindows() {
    if (this.alive()) return;
    this.destroyWindows();
    const common = {
      x: -32000,
      y: -32000,
      show: false,
      frame: false,
      thickFrame: false, // no shadow, no open/close animation
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      type: 'toolbar', // not in Alt+Tab or the taskbar
      title: 'Siege Clips',
      webPreferences: { preload: this.preload, contextIsolation: true, sandbox: true, backgroundThrottling: false, spellcheck: false },
    };
    // Focusable, or Windows drops every press on it (see the top of this file).
    this.tab = new BrowserWindow({ ...common, width: 86, height: 50, focusable: true, backgroundColor: '#0f0f10' });
    this.panel = new BrowserWindow({ ...common, width: 1200, height: 700, focusable: true, backgroundColor: '#19191a' });
    // The helper sizes these windows from outside; lift the fixed size a non-resizable window gets.
    for (const w of [this.tab, this.panel]) {
      w.setMinimumSize(1, 1);
      w.setMaximumSize(100000, 100000);
      w.setMenu(null);
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`${this.base}/`)) e.preventDefault(); });
      w.webContents.on('did-finish-load', () => { this.applyZoom(); if (w === this.tab) this.sendTabState(true); });
      w.on('close', (e) => {
        if (this.destroying) return;
        e.preventDefault(); // Alt+F4 on the page closes the page, not the window
        if (w === this.panel) this.close();
      });
    }
    this.tab.loadURL(`${this.base}/ui/tab.html`);
    this.panel.loadURL(`${this.base}/?t=${this.token}&embed=1`);
    this.tabShown = false;
    this.panelShown = false;
    this.tabActive = null;
    this.sendHwnds();
  }

  destroyWindows() {
    this.destroying = true;
    for (const w of [this.tab, this.panel]) {
      if (w && !w.isDestroyed()) w.destroy();
    }
    this.destroying = false;
    this.tab = null;
    this.panel = null;
    this.tabShown = false;
    this.panelShown = false;
    this.placedSeq = -1;
  }

  sendHwnds() {
    if (!this.alive()) return;
    const id = (w) => {
      const b = w.getNativeWindowHandle();
      return b.length >= 8 ? b.readBigUInt64LE(0).toString() : String(b.readUInt32LE(0));
    };
    this.seq += 1;
    this.placedSeq = -1;
    this.send(`hwnds ${id(this.tab)} ${id(this.panel)} ${this.seq}`);
  }

  applyZoom() {
    const L = this.layout;
    if (!L || !L.ok || !this.alive()) return;
    // Our CSS pixel matches a stats.cc CSS pixel: stats.cc's tab bar is 50 of them tall.
    const z = Math.max(0.5, Math.min(3, L.scale / ((L.dpi || 96) / 96)));
    for (const w of [this.tab, this.panel]) {
      if (Math.abs(w.webContents.getZoomFactor() - z) > 0.001) w.webContents.setZoomFactor(z);
    }
  }

  // Can stats.cc show the tab right now?
  usable() {
    const s = this.state;
    const L = this.layout;
    return !!(this.tabOn && this.proc && this.alive() && s && s.found && s.visible && !s.minimized && L && L.ok && this.placedSeq === this.seq);
  }

  // Shows and hides our windows to match stats.cc. New windows only come up while stats.cc is the
  // active window, which puts them just above it.
  update() {
    if (!this.alive()) return;
    const ok = this.usable();
    if (ok && !this.tabShown && this.front) {
      this.tab.showInactive();
      this.tabShown = true;
      this.send('place');
    } else if (!ok && this.tabShown) {
      this.tab.hide();
      this.tabShown = false;
    }
    const page = ok && this.pageOpen;
    if (page && !this.panelShown && this.front) {
      this.panel.showInactive();
      this.panelShown = true;
      this.send('panel 1');
    } else if (!page && this.panelShown) {
      this.hidePanel();
      this.send('panel 0');
    }
    this.sendTabState();
  }

  sendTabState(force) {
    if (!this.alive()) return;
    const active = this.pageOpen && this.panelShown;
    if (!force && active === this.tabActive) return;
    this.tabActive = active;
    this.tab.webContents.send('dock', { active });
  }

  // ------------------------------------------------------------------ page
  // Opens the Clips page in stats.cc. Returns false when stats.cc cannot show it (not running,
  // minimized, or its tab bar not found), so the caller can open the normal window instead.
  // raise: also lift the stats.cc window to sit right under the page (opened from the tray).
  openPage(hash, { raise = false } = {}) {
    if (!this.usable()) return false;
    this.pageOpen = true;
    if (hash) this.panel.webContents.send('navigate', hash);
    if (!this.panelShown) {
      this.panelShown = true;
      this.panel.show();
      this.send('panel 1');
    }
    this.panel.focus();
    if (!this.tabShown) {
      this.tab.showInactive();
      this.tabShown = true;
    }
    this.send(raise ? 'raise' : 'place');
    this.sendTabState();
    return true;
  }

  // Returns false when the page could not open in stats.cc, so the caller opens the normal window.
  // The click made the tab the active window, so Siege Clips may now bring the page forward. A
  // window can still cover part of stats.cc, so the page and stats.cc are lifted together ("raise"),
  // or the page could open behind that window and the click would seem to do nothing.
  tabClicked() {
    if (this.pageOpen && this.panelShown && this.alive()) {
      // Clicking the open tab again goes back to the clip list, like stats.cc's own tabs.
      this.panel.webContents.send('navigate', '#/');
      this.panel.focus();
      this.send('raise');
      return true;
    }
    return this.openPage(null, { raise: true });
  }

  // The page never learns by itself that it was hidden: with background throttling off, Electron keeps
  // it "visible". So it is told, and stops a clip that is playing instead of going on behind stats.cc.
  hidePanel() {
    this.panel.hide();
    this.panelShown = false;
    if (!this.panel.webContents.isDestroyed()) this.panel.webContents.send('dock', { shown: false });
  }

  close() {
    if (!this.pageOpen) return;
    this.pageOpen = false;
    if (this.panelShown && this.alive()) this.hidePanel();
    this.panelShown = false;
    this.send('panel 0');
    this.sendTabState();
  }

  isDocked() { return this.usable(); }

  shutdown() {
    this.watch = [];
    this.set({ tab: false, procs: false });
  }
}

module.exports = { StatsccDock };
