'use strict';
// Keeps Siege Clips up to date from its GitHub releases.
//
// Every release carries the installer and update.json, a file signed with the Siege Clips release
// key (src/trust.js) that names the version and the installer's file name, size and SHA-256. The
// installer is downloaded in the background, and only runs when it matches that file exactly.
//
// Modes (Settings > Updates):
//   auto  installs once Siege is closed and Siege Clips is not in use, or when Siege Clips quits;
//         Siege Clips then starts again in the tray, as it was
//   ask   downloads, then installs when the user clicks Install
//   off   checks only when the user clicks Check now
// The installer updates the folder Siege Clips runs from (installer/setup.cs --update); clips and
// settings are not in that folder and stay as they are.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { openSigned, PUBLIC_KEY } = require('./trust');
const { readJson, writeJsonAtomic } = require('./util');

const REPO = 'AncientRemain/siege-clips';
const FEED_URL = `https://github.com/${REPO}/releases/latest/download/update.json`;
const PAGE_URL = `https://github.com/${REPO}/releases/latest`;
const FIRST_CHECK_MS = 30000;
const CHECK_EVERY_MS = 4 * 3600 * 1000;
const IDLE_CHECK_MS = 60000;
const RETRY_FAILED_MS = 6 * 3600 * 1000; // a version that failed to install is tried again after this
const FILE_RE = /^Siege-Clips-Setup-(\d+\.\d+\.\d+)\.exe$/;
const VERSION_RE = /^\d+\.\d+\.\d+$/;

function cmpVersions(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0) ? -1 : 1;
  return 0;
}

// What an update.json payload must hold; null when fine.
function badInfo(p) {
  if (!p || typeof p !== 'object') return 'empty';
  if (!VERSION_RE.test(p.version || '')) return 'no version';
  const m = FILE_RE.exec(p.file || '');
  if (!m || m[1] !== p.version) return 'bad file name';
  if (!Number.isInteger(p.size) || p.size < 1e6 || p.size > 2e9) return 'bad size';
  if (!/^[0-9a-f]{64}$/.test(p.sha256 || '')) return 'bad checksum';
  return null;
}

function hashFile(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', (c) => h.update(c)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

class Updater extends EventEmitter {
  // version: this copy's. dir: where installers are downloaded. installDir: the folder this copy runs
  // from (null when run from source: then it only checks). getMode(): 'auto' | 'ask' | 'off'.
  // canInstall(): null when installing now would not disturb anyone, else why not (shown to the user).
  // quit(): closes Siege Clips so the installer can replace it.
  constructor({
    version, dir, installDir = null, stateFile = null, log, getMode, canInstall, quit,
    spawnImpl, fetchImpl, publicKey = PUBLIC_KEY, feedUrl, now = () => Date.now(),
  }) {
    super();
    this.version = version;
    this.dir = dir;
    this.installDir = installDir;
    this.stateFile = stateFile;
    this.log = log || (() => {});
    this.getMode = getMode || (() => 'auto');
    this.canInstall = canInstall || (() => null);
    this.quit = quit || (() => {});
    this.spawnImpl = spawnImpl || spawn;
    this.fetchImpl = fetchImpl || ((u, o) => fetch(u, o));
    this.publicKey = publicKey;
    this.feedUrl = feedUrl || process.env.SIEGE_CLIPS_UPDATE_URL || FEED_URL;
    this.now = now;
    this.enabled = typeof publicKey === 'string' && !publicKey.includes('@@');
    this.state = 'idle'; // idle | checking | current | available | downloading | ready | installing
    this.info = null; // the newest release's update.json payload
    this.file = null; // the downloaded installer, once checked
    this.verified = null; // {size, mtimeMs} of this.file when its checksum matched
    this.progress = 0;
    this.error = null;
    this.checkedAt = null;
    this.waitingFor = null;
    this.justUpdated = null; // {from, to}
    const saved = (stateFile && readJson(stateFile, {})) || {};
    this.saved = { pending: saved.pending || null, failed: saved.failed || null, lastVersion: saved.lastVersion || null, notified: saved.notified || null };
  }

  status() {
    return {
      enabled: this.enabled,
      canInstall: !!this.installDir,
      state: this.state,
      current: this.version,
      latest: this.info ? this.info.version : null,
      notes: this.info && typeof this.info.notes === 'string' ? this.info.notes.slice(0, 2000) : null,
      progress: this.progress,
      error: this.error,
      checkedAt: this.checkedAt,
      mode: this.getMode(),
      waitingFor: this.state === 'ready' ? this.waitingFor : null,
      failed: this.saved.failed,
      justUpdated: this.justUpdated,
      page: PAGE_URL,
    };
  }

  set(state, extra = {}) {
    this.state = state;
    Object.assign(this, extra);
    this.emit('status', this.status());
  }

  save() {
    if (!this.stateFile) return;
    try { writeJsonAtomic(this.stateFile, this.saved); } catch {}
  }

  // ------------------------------------------------------------------ start
  start() {
    this.afterStart();
    if (!this.enabled) return;
    this.firstTimer = setTimeout(() => { if (this.getMode() !== 'off') this.check(); }, FIRST_CHECK_MS);
    this.checkTimer = setInterval(() => { if (this.getMode() !== 'off') this.check(); }, CHECK_EVERY_MS);
    this.idleTimer = setInterval(() => this.maybeInstall(), IDLE_CHECK_MS);
  }

  stop() {
    clearTimeout(this.firstTimer);
    clearInterval(this.checkTimer);
    clearInterval(this.idleTimer);
  }

  // Did the last update install? Also clears out installers that are no longer needed.
  afterStart() {
    const p = this.saved.pending;
    if (p) {
      if (cmpVersions(this.version, p.version) >= 0) {
        this.justUpdated = { from: p.from, to: this.version };
        this.saved.failed = null;
        this.log('info', `Updated from ${p.from} to ${this.version}`);
        this.emit('updated', this.justUpdated);
      } else if (this.now() - p.at < 3600000) {
        const why = lastLine(p.log) || 'the installer did not finish';
        this.saved.failed = { version: p.version, error: why, at: this.now() };
        this.log('warn', `The update to ${p.version} did not install: ${why}`);
      }
      this.saved.pending = null;
    }
    this.saved.lastVersion = this.version;
    this.save();
    try {
      for (const f of fs.readdirSync(this.dir)) {
        const m = /^Siege-Clips-Setup-(\d+\.\d+\.\d+)\.exe(\.part)?$/.exec(f);
        if ((m && cmpVersions(m[1], this.version) <= 0) || f === 'install.log.old') fs.rmSync(path.join(this.dir, f), { force: true });
      }
    } catch {}
  }

  // ------------------------------------------------------------------ check and download
  async check({ manual = false } = {}) {
    if (!this.enabled) return this.status();
    if (['checking', 'downloading', 'installing'].includes(this.state)) return this.status();
    if (this.state === 'ready' && !manual) { this.maybeInstall(); return this.status(); }
    const before = this.state;
    this.set('checking', { error: null });
    let info;
    try {
      info = await this.fetchInfo();
    } catch (e) {
      this.checkedAt = this.now();
      this.set(before, { error: `Could not check for updates: ${e.message}` });
      return this.status();
    }
    this.checkedAt = this.now();
    if (!info || cmpVersions(info.version, this.version) <= 0) {
      this.info = info;
      this.set('current', { error: null });
      return this.status();
    }
    const newer = !this.info || this.info.version !== info.version;
    this.info = info;
    if (newer) { this.file = null; this.verified = null; }
    const f = this.saved.failed;
    if (!manual && f && f.version === info.version && this.now() - f.at < RETRY_FAILED_MS) {
      this.set('available', { error: null });
      return this.status();
    }
    if (this.getMode() === 'off' && !manual) { this.set('available'); return this.status(); }
    if (this.file && this.verified) { this.set('ready'); this.maybeInstall(); return this.status(); }
    this.download(info);
    return this.status();
  }

  async fetchInfo() {
    const res = await this.get(this.feedUrl, 20000);
    if (res.status === 404) return null; // nothing released yet
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = openSigned(await res.text(), this.publicKey);
    const bad = badInfo(info);
    if (bad) throw new Error(`the update notice is not valid (${bad})`);
    return info;
  }

  async get(url, timeoutMs) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      return await this.fetchImpl(url, { signal: ctl.signal, redirect: 'follow', headers: { 'Cache-Control': 'no-cache', 'User-Agent': `SiegeClips/${this.version}` } });
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'timed out' : e.message);
    } finally {
      clearTimeout(t);
    }
  }

  downloadUrl(info) {
    if (this.feedUrl !== FEED_URL) return new URL(info.file, this.feedUrl).href; // a test feed: files next to it
    return `https://github.com/${REPO}/releases/download/v${info.version}/${info.file}`;
  }

  async download(info) {
    const file = path.join(this.dir, info.file);
    const part = `${file}.part`;
    this.set('downloading', { progress: 0, error: null });
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      if (fs.existsSync(file) && fs.statSync(file).size === info.size && (await hashFile(file)) === info.sha256) {
        return this.ready(info, file);
      }
      const ctl = new AbortController();
      this.abortDownload = () => ctl.abort();
      const res = await this.fetchImpl(this.downloadUrl(info), { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': `SiegeClips/${this.version}` } });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const hash = crypto.createHash('sha256');
      const out = fs.createWriteStream(part);
      let got = 0;
      let shown = 0;
      try {
        for await (const chunk of res.body) {
          const buf = Buffer.from(chunk);
          got += buf.length;
          if (got > info.size) throw new Error('the download is larger than it should be');
          hash.update(buf);
          if (!out.write(buf)) await new Promise((r) => out.once('drain', r));
          const p = got / info.size;
          if (p - shown >= 0.02) { shown = p; this.set('downloading', { progress: p }); }
        }
      } finally {
        await new Promise((r) => out.end(r));
      }
      if (got !== info.size) throw new Error('the download was cut short');
      if (hash.digest('hex') !== info.sha256) throw new Error('the download does not match the signed checksum');
      fs.renameSync(part, file);
      return this.ready(info, file);
    } catch (e) {
      try { fs.rmSync(part, { force: true }); } catch {}
      this.log('warn', `Update download failed: ${e.message}`);
      this.set('available', { progress: 0, error: `Download failed: ${e.message}` });
      return false;
    } finally {
      this.abortDownload = null;
    }
  }

  ready(info, file) {
    const st = fs.statSync(file);
    this.file = file;
    this.verified = { size: st.size, mtimeMs: st.mtimeMs };
    this.set('ready', { progress: 1, error: null });
    this.log('info', `Siege Clips ${info.version} is downloaded`);
    if (this.getMode() !== 'auto' && this.saved.notified !== info.version) {
      this.saved.notified = info.version;
      this.save();
      this.emit('ready-to-install', info);
    }
    this.maybeInstall();
    return true;
  }

  // ------------------------------------------------------------------ install
  // In auto mode, once nothing is in the way.
  maybeInstall() {
    if (this.state !== 'ready' || this.getMode() !== 'auto' || !this.installDir) return false;
    const why = this.canInstall();
    if (why) {
      if (why !== this.waitingFor) { this.waitingFor = why; this.emit('status', this.status()); }
      return false;
    }
    return this.install({ show: false, auto: true }).ok;
  }

  stillVerified() {
    try {
      const st = fs.statSync(this.file);
      return !!this.verified && st.size === this.verified.size && st.mtimeMs === this.verified.mtimeMs && st.size === this.info.size;
    } catch { return false; }
  }

  // show: open Siege Clips's window once it is back (the user clicked Install). relaunch: start it
  // again at all (not when it is quitting anyway).
  install({ show = false, relaunch = true, auto = false } = {}) {
    if (!this.installDir) return { ok: false, error: 'Only an installed Siege Clips can update itself.' };
    if (this.state !== 'ready' || !this.file || !this.stillVerified()) return { ok: false, error: 'No update is ready to install.' };
    const logFile = path.join(this.dir, 'install.log');
    try { if (fs.existsSync(logFile)) fs.renameSync(logFile, `${logFile}.old`); } catch {}
    const args = ['--quiet', '--update', '--dir', this.installDir, '--wait-pid', String(process.pid), '--log', logFile];
    if (relaunch) args.push('--relaunch');
    if (show) args.push('--show');
    this.saved.pending = { version: this.info.version, from: this.version, at: this.now(), log: logFile };
    this.save();
    try {
      // Not started in the install folder: the installer renames that folder.
      const child = this.spawnImpl(this.file, args, { cwd: this.dir, detached: true, stdio: 'ignore', windowsHide: true });
      if (child && child.unref) child.unref();
    } catch (e) {
      this.saved.pending = null;
      this.save();
      this.set('ready', { error: `Could not start the installer: ${e.message}` });
      return { ok: false, error: e.message };
    }
    this.log('info', `Installing Siege Clips ${this.info.version}${auto ? ' (Siege is closed)' : ''}`);
    this.set('installing');
    if (relaunch) setTimeout(() => this.quit(), 400);
    return { ok: true };
  }

  // Siege Clips is quitting: in auto mode a downloaded update goes in now, without starting it again.
  onQuit() {
    if (this.state !== 'ready' || this.getMode() !== 'auto') return false;
    return this.install({ relaunch: false }).ok;
  }
}

function lastLine(file) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const fail = lines.find((l) => l.startsWith('FAILED:'));
    return (fail || lines[lines.length - 1] || '').replace(/^FAILED:\s*/, '').slice(0, 300) || null;
  } catch { return null; }
}

module.exports = { Updater, cmpVersions, badInfo, FEED_URL, PAGE_URL, REPO };
