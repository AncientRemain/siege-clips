'use strict';
// Wires the parts together: overlay feed -> match tracker -> clipper -> library, the recorder that
// follows the game, the exporter, and the local server the window talks to. Electron-specific
// things (tray, dialogs, notifications) come in through `platform`.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { Settings } = require('./settings');
const { Library } = require('./library');
const { Recorder } = require('./recorder');
const { OverlayFeed } = require('./overlay-feed');
const { MatchTracker } = require('./match-tracker');
const { Clipper } = require('./clipper');
const { Exporter } = require('./exporter');
const { createServer } = require('./server');
const { operatorIcon } = require('./op-icons');
const { gameAsset, gameItems } = require('./game-assets');
const { fillHits, needsHits, fillMatches, needsRounds } = require('./backfill');
const { Compat } = require('./compat');
const { runningProcesses, ensureDir, HIT_DETAILS } = require('./util');

const GAME_EXES = ['rainbowsix.exe', 'rainbowsix_vulkan.exe', 'rainbowsix_dx11.exe', 'rainbowsixgame.exe'];
const OVERLAY_EXE = 'stats.cc.exe';
const WATCH_EXES = [...GAME_EXES, OVERLAY_EXE]; // for platform.runningProcesses
const GB = 1024 ** 3; // as Windows counts it, so the limit matches what Explorer shows
const RECORDER_KEYS = ['fps', 'height', 'quality', 'encoder', 'monitor', 'drawMouse', 'recordMic', 'bufferMinutes', 'ffmpegPath'];

function rulesFrom(s) {
  return {
    triggers: s.triggers, multikillMin: s.multikillMin, clutchMin: s.clutchMin, preRoll: s.preRoll,
    postRoll: s.postRoll, mergeGap: s.mergeGap, skipAiMatches: s.skipAiMatches,
    weaponList: s.weaponList, names: s.names, namedBy: s.namedBy, longshotMin: s.longshotMin,
  };
}

class Core extends EventEmitter {
  constructor({ dataDir, uiDir, platform = {}, version = '1.0.0', port = 0 }) {
    super();
    this.dataDir = ensureDir(dataDir);
    this.uiDir = uiDir;
    this.platform = platform;
    this.version = version;
    this.port = port;
    this.token = crypto.randomBytes(24).toString('hex');
    this.activity = [];
    this.session = { clips: 0, startedAt: Date.now() };
    this.gameRunning = false;
    this.gameSince = 0;
    this.overlayRunning = false;
    this.override = null; // 'on' | 'off' from the Start/Stop buttons
  }

  s() { return this.settings.get(); }

  log(kind, text) {
    const entry = { t: Date.now(), kind, text };
    this.activity.push(entry);
    if (this.activity.length > 200) this.activity.shift();
    this.push('activity', entry);
  }

  push(type, data) {
    if (this.broadcast) this.broadcast(type, data);
  }

  async start() {
    this.settings = new Settings(path.join(this.dataDir, 'settings.json'));
    const s = () => this.settings.get();
    this.library = new Library(s().clipsDir);
    this.recorder = new Recorder({ bufferDir: s().bufferDir, getSettings: s, getScreenSize: this.platform.screenSize });
    this.tracker = new MatchTracker(rulesFrom(s()));
    this.feed = new OverlayFeed({ logDir: s().overlayLogDir });
    this.clipper = new Clipper({ recorder: this.recorder, library: this.library, getSettings: s, workDir: path.join(s().bufferDir, 'work') });
    this.exporter = new Exporter({ library: this.library, getSettings: s, getEncoderFamily: () => this.recorder.status().encoder });

    this.compat = new Compat({ dataDir: this.dataDir, log: (kind, text) => this.log(kind, text) });
    this.compat.on('changed', () => this.stateChanged());
    this.compat.on('statscc-updated', (x) => this.emit('statscc-updated', x));
    this.compat.on('rules-changed', () => this.emit('compat-changed'));
    this.feed.on('event', (ev, live) => { this.compat.onEvent(ev); this.tracker.handle(ev, live); });
    this.feed.on('caught-up', (n) => this.log('info', `Joined the match in progress (${n} events)`));
    this.feed.on('error', (e) => this.log('warn', `Overlay log: ${e.message}`));
    this.tracker.on('changed', () => this.stateChanged());
    this.tracker.on('kill', (k) => this.log('kill', `Kill${k.victim ? `: ${k.victim}` : ''}${k.headshot ? ' (headshot)' : ''}${k.weapon ? ` with ${k.weapon}` : ''}`));
    this.tracker.on('round-ended', (r) => this.log('info', `Round ${r.no} ${r.won == null ? 'ended' : r.won ? 'won' : 'lost'}${r.kills ? `, ${r.kills} kill${r.kills > 1 ? 's' : ''}` : ''}`));
    this.tracker.on('highlight', (h) => this.onHighlight(h));
    // Every finished round goes into its match's file, for the damage report's other rounds.
    this.tracker.on('round-data', ({ match, round }) => this.library.saveMatch(match, [round]));
    this.clipper.on('clip', (rec) => {
      this.session.clips++;
      this.log('clip', `Saved ${rec.title} (${rec.duration.toFixed(1)} s)`);
      this.emit('clip', rec);
      this.push('clip', rec);
      this.enforceStorageLimit(rec.id);
    });
    this.clipper.on('skipped', (x) => this.log('warn', `Not saved: ${x.title}, ${x.reason}`));
    this.clipper.on('failed', (x) => this.log('warn', `Clip failed: ${x.title}: ${x.error}`));
    this.clipper.on('cpu-decode', (x) => this.log('warn', `${x.title}: decoding on the GPU failed, so the CPU decoded it (${x.error})`));
    this.exporter.on('job', (j) => {
      this.push('job', j);
      if (j.state === 'done') { this.log('clip', `Exported ${j.title}`); this.enforceStorageLimit(j.clipId); }
      if (j.state === 'failed') this.log('warn', `Export failed: ${j.error}`);
    });
    for (const ev of ['added', 'updated', 'removed', 'reset']) this.library.on(ev, () => this.push('library', { at: Date.now() }));
    this.recorder.on('status', () => this.stateChanged());

    this.feed.start();
    this.compat.start();
    this.tickTimer = setInterval(() => this.tracker.tick(Date.now()), 1000);
    this.procTimer = setInterval(() => this.checkProcesses(), 3000);
    this.stateTimer = setInterval(() => this.push('state', this.state()), 5000);
    this.bufferBytes = null;
    this.measureTimer = setInterval(() => this.measureStorage(), 60000);
    this.measureStorage();
    this.backfillTimer = setTimeout(() => this.backfillHits().then(() => this.backfillMatches()), 8000);
    this.library.pruneMatches();
    this.enforceStorageLimit();
    await this.checkProcesses();

    const { port, broadcast } = await createServer({ uiDir: this.uiDir, token: this.token, api: this.api(), port: this.port });
    this.port = port;
    this.broadcast = broadcast;
    this.log('info', 'Siege Clips started');
    return this;
  }

  // Keeps the clips under the storage limit: the oldest clips go first, deleted for good (the Recycle
  // Bin would keep the space in use). Favorites, the clip just saved and clips an export is reading
  // are never deleted. Only clips in the library are counted or deleted, never other files.
  async enforceStorageLimit(keepId) {
    const gb = this.s().storageLimitGB;
    if (!(gb > 0) || this.trimming) return;
    this.trimming = true;
    try {
      const keep = new Set(keepId ? [keepId] : []);
      for (const j of this.exporter.jobs.values()) {
        if (j.state === 'queued' || j.state === 'running') for (const it of j.items || []) keep.add(it.clip ? it.clip.id : it.id);
      }
      const old = this.library.overLimit(gb * GB, keep);
      if (!old.length) return;
      let bytes = 0;
      for (const c of old) {
        bytes += c.size || 0;
        await this.library.remove(c.id);
      }
      this.log('info', `Storage limit ${gb} GB: deleted the ${old.length === 1 ? 'oldest clip' : `${old.length} oldest clips`} (${(bytes / GB).toFixed(2)} GB)`);
    } catch (e) {
      this.log('warn', `Storage limit: ${e.message}`);
    } finally {
      this.trimming = false;
    }
  }

  // The replay buffer's size and the free space where the clips are, for the storage line.
  async measureStorage() {
    const dirBytes = async (dir, depth = 0) => {
      let total = 0;
      let ents = [];
      try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return 0; }
      for (const e of ents) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (depth < 3) total += await dirBytes(p, depth + 1); } else {
          try { total += (await fs.promises.stat(p)).size; } catch {}
        }
      }
      return total;
    };
    try { this.bufferBytes = await dirBytes(this.s().bufferDir); } catch {}
    try {
      if (fs.promises.statfs) {
        const st = await fs.promises.statfs(this.s().clipsDir);
        this.diskFree = st.bavail * st.bsize;
      }
    } catch {}
  }

  // Hit details for clips saved before they were kept (or before the app kept as much of them), from
  // the stats.cc overlay's logs (about a week of games). Each clip is looked up once per version.
  async backfillHits() {
    try {
      const todo = this.library.clips.filter(needsHits);
      if (!todo.length) return;
      const { found, missed } = await fillHits(todo, { logDir: this.s().overlayLogDir, postRoll: this.s().postRoll });
      const n = this.library.amendAll([
        ...found.map((x) => ({ ...x, hitsChecked: true, hitsV: HIT_DETAILS, hitsLook: HIT_DETAILS })),
        ...missed.map((id) => ({ id, hitsChecked: true, hitsLook: HIT_DETAILS })),
      ]);
      if (n && found.length) this.log('info', `Added hit details to ${found.length} older clip${found.length > 1 ? 's' : ''} from the stats.cc logs`);
    } catch (e) {
      this.log('warn', `Hit details for older clips: ${e.message}`);
    }
  }

  // The rounds of older clips' matches (kept since 1.5.1), from the stats.cc logs: once per clip.
  async backfillMatches() {
    try {
      const todo = this.library.clips.filter((c) => needsRounds(c, (id) => this.library.hasMatch(id)));
      if (!todo.length) return;
      const found = await fillMatches(todo, { logDir: this.s().overlayLogDir });
      if (!found) return;
      for (const { match, rounds } of found.values()) this.library.saveMatch(match, rounds);
      this.library.amendAll(todo.map((c) => ({ id: c.id, roundsLook: 1 })));
      if (found.size) this.log('info', `Added the rounds of ${found.size} match${found.size > 1 ? 'es' : ''} from the stats.cc logs`);
    } catch (e) {
      this.log('warn', `Rounds for older clips: ${e.message}`);
    }
  }

  stateChanged() {
    if (this.stateQueued) return;
    this.stateQueued = setTimeout(() => {
      this.stateQueued = null;
      this.push('state', this.state());
    }, 300);
  }

  onHighlight(h) {
    const st = this.recorder.status();
    if (!this.recorder.want && st.state !== 'recording') {
      this.log('warn', `${h.title} not clipped: the recorder is off`);
      return;
    }
    this.log('info', `Clipping ${h.title}`);
    this.clipper.enqueue(h);
  }

  // platform.runningProcesses(): the watched programs that run, as the native helper last reported
  // them (cheap), or null without it; then one tasklist call (about half a second of CPU) is used.
  async checkProcesses() {
    const known = this.platform.runningProcesses ? this.platform.runningProcesses() : null;
    const names = known || await runningProcesses();
    if (!names) return;
    const game = GAME_EXES.some((n) => names.has(n));
    const overlay = names.has(OVERLAY_EXE);
    if (game !== this.gameRunning) {
      this.gameRunning = game;
      this.gameSince = game ? Date.now() : 0;
      this.override = null;
      this.log('info', game ? 'Rainbow Six Siege started' : 'Rainbow Six Siege closed');
    }
    if (overlay !== this.overlayRunning) {
      this.overlayRunning = overlay;
      this.log(overlay ? 'info' : 'warn', overlay ? 'stats.cc overlay is running' : 'stats.cc overlay is not running; automatic clips need it');
    }
    this.applyRecordPolicy();
    this.stateChanged();
  }

  wantsRecording() {
    if (this.override === 'on') return true;
    if (this.override === 'off') return false;
    const w = this.s().recordWhen;
    return w === 'always' || (w === 'game' && this.gameRunning);
  }

  applyRecordPolicy() {
    const want = this.wantsRecording();
    if (want && !this.recorder.want) {
      this.recorder.start();
      this.log('info', 'Recording started');
    } else if (!want && this.recorder.want && this.clipper.pending === 0) {
      this.recorder.stop();
      this.log('info', 'Recording stopped');
    }
  }

  clipNow() {
    if (this.recorder.status().state !== 'recording') return { ok: false, error: 'The recorder is not running.' };
    const now = Date.now();
    const secs = this.s().manualSeconds;
    const snap = this.tracker.snapshot();
    this.clipper.enqueue({
      kind: 'manual',
      title: 'Manual clip',
      reasons: ['manual'],
      spans: [{ start: now - secs * 1000, end: now + 1500 }],
      markers: [{ t: now, type: 'manual' }],
      tags: { kills: 0, headshots: 0 },
      match: snap.match,
      round: snap.round ? { no: snap.round.no } : null,
      player: snap.me ? { operator: snap.me.operator, weapon: snap.me.weapon } : null,
      kills: [],
    });
    this.log('info', `Clipping the last ${secs} s`);
    return { ok: true };
  }

  updateSettings(patch) {
    const { before, after } = this.settings.update(patch || {});
    this.tracker.setRules(rulesFrom(after));
    if (after.clipsDir !== before.clipsDir) { this.library.setDir(after.clipsDir); this.measureStorage(); setTimeout(() => this.backfillHits().then(() => this.backfillMatches()), 1000); }
    if (after.storageLimitGB !== before.storageLimitGB) this.enforceStorageLimit();
    if (after.overlayLogDir !== before.overlayLogDir) { this.feed.logDir = after.overlayLogDir; this.feed.lastScan = 0; }
    if (RECORDER_KEYS.some((k) => after[k] !== before[k])) this.recorder.restart();
    if (after.recordWhen !== before.recordWhen) { this.override = null; this.applyRecordPolicy(); }
    if (after.hotkey !== before.hotkey || after.openHotkey !== before.openHotkey || after.manualSeconds !== before.manualSeconds) this.emit('hotkey-changed');
    if (after.launchAtLogin !== before.launchAtLogin) this.emit('login-changed');
    if (after.statsccTab !== before.statsccTab) this.emit('dock-changed');
    if (after.statsccAdBlock !== before.statsccAdBlock) this.emit('adblock-changed');
    this.stateChanged();
    return { settings: after, restartNeeded: after.bufferDir !== before.bufferDir };
  }

  state() {
    const s = this.s();
    return {
      version: this.version,
      recorder: this.recorder.status(),
      recording: this.recorder.want,
      feed: this.feed.status(),
      overlayRunning: this.overlayRunning,
      gameRunning: this.gameRunning,
      tracker: this.tracker.snapshot(),
      pending: this.clipper.pending,
      jobs: this.exporter.list(),
      session: this.session,
      activity: this.activity.slice(-80),
      clipsDir: s.clipsDir,
      storage: { ...this.library.usage(), limitBytes: s.storageLimitGB > 0 ? s.storageLimitGB * GB : 0, bufferBytes: this.bufferBytes, diskFree: this.diskFree == null ? null : this.diskFree },
      hotkey: s.hotkey,
      hotkeyOk: this.hotkeyOk !== false,
      openHotkey: s.openHotkey,
      openHotkeyOk: this.openHotkeyOk !== false,
      manualSeconds: s.manualSeconds,
      statscc: this.platform.statscc ? this.platform.statscc.status() : null,
      update: this.platform.updater ? this.platform.updater.status() : null,
      compat: this.compatReport(),
    };
  }

  // What Siege Clips needs from stats.cc, checked (Settings > stats.cc).
  compatReport() {
    const ab = this.platform.statscc ? this.platform.statscc.status() : null;
    return this.compat.report({
      gameRunning: this.gameRunning,
      gameRunningSince: this.gameSince,
      overlayRunning: this.overlayRunning,
      feed: this.feed.status(),
      tab: this.platform.dockStatus ? this.platform.dockStatus() : { on: this.s().statsccTab !== false },
      adblock: ab ? { ...ab, enabled: !!ab.enabled } : { enabled: false },
    });
  }

  // The same as text, to send to whoever looks after Siege Clips. No player names, clips or paths.
  compatText() {
    const c = this.compatReport();
    const u = this.platform.updater ? this.platform.updater.status() : null;
    const lines = [
      `Siege Clips ${this.version}${this.platform.packaged === false ? ' (from source)' : ''}`,
      `stats.cc ${c.version || 'not seen yet'}${c.updated ? ` (updated from ${c.updated.from} on ${new Date(c.updated.at).toISOString().slice(0, 10)})` : ''}`,
      `Windows ${require('os').release()}`,
      ...c.checks.map((x) => `${x.label}: ${x.state}. ${x.text}`),
      `Updates: ${u ? `${u.state}${u.latest ? `, latest ${u.latest}` : ''}${u.error ? `, ${u.error}` : ''}` : 'not available'}`,
      `stats.cc fixes: ${c.fixes.date ? c.fixes.date.slice(0, 10) : 'none'}${c.fixes.error ? ` (${c.fixes.error})` : ''}`,
    ];
    return lines.join('\n');
  }

  api() {
    return {
      state: () => this.state(),
      clips: () => this.library.list(),
      updateClip: (id, patch) => this.library.update(id, patch),
      removeClip: (id) => this.library.remove(id, this.platform.trash),
      reveal: (id) => {
        const c = this.library.get(id);
        if (!c || !this.platform.reveal) return false;
        this.platform.reveal(c.file);
        return true;
      },
      clipFile: (id) => { const c = this.library.get(id); return c ? c.file : null; },
      thumbFile: (id) => { const c = this.library.get(id); return c && c.thumb ? c.thumb : null; },
      operatorIcon: (slug) => operatorIcon(path.join(this.dataDir, 'icons'), slug),
      gameAsset: (name) => gameAsset(path.join(this.dataDir, 'game-assets'), name),
      gameItems: () => gameItems(path.join(this.dataDir, 'game-assets')),
      matchData: (id) => this.library.readMatch(id),
      startExport: (spec) => this.exporter.start(spec),
      settings: () => this.s(),
      updateSettings: (patch) => this.updateSettings(patch),
      clipNow: () => this.clipNow(),
      recorder: (action) => {
        this.override = action === 'start' ? 'on' : action === 'stop' ? 'off' : null;
        if (action === 'stop' && this.recorder.want) { this.recorder.stop(); this.log('info', 'Recording stopped'); }
        this.applyRecordPolicy();
        return this.state();
      },
      pickFolder: async (which) => {
        if (!this.platform.pickFolder) return { ok: false, error: 'Not available here' };
        const key = which === 'bufferDir' ? 'bufferDir' : 'clipsDir';
        const dir = await this.platform.pickFolder(this.s()[key]);
        if (!dir) return { ok: false };
        return { ok: true, ...this.updateSettings({ [key]: dir }) };
      },
      openFolder: (which) => {
        if (!this.platform.openPath) return false;
        this.platform.openPath(which === 'buffer' ? this.s().bufferDir : this.s().clipsDir);
        return true;
      },
      restartStatscc: () => ({ ok: !!(this.platform.statscc && this.platform.statscc.restart()) }),
      checkUpdate: async () => (this.platform.updater ? this.platform.updater.check({ manual: true }) : null),
      installUpdate: () => (this.platform.updater ? this.platform.updater.install({ show: true }) : { ok: false, error: 'Updates are not available here.' }),
      compatText: () => ({ text: this.compatText() }),
      openUpdatePage: () => { if (this.platform.openUrl && this.platform.updater) this.platform.openUrl(this.platform.updater.status().page); return true; },
    };
  }

  shutdown() {
    clearInterval(this.tickTimer);
    clearInterval(this.procTimer);
    clearInterval(this.stateTimer);
    clearInterval(this.measureTimer);
    clearTimeout(this.backfillTimer);
    try { this.compat.stop(); } catch {}
    try { this.feed.stop(); } catch {}
    try { this.recorder.shutdown(); } catch {}
    try { this.library.flush(); } catch {}
  }
}

module.exports = { Core, GAME_EXES, WATCH_EXES };
