'use strict';
// Keeping up with stats.cc updates.
//
// - Notices when stats.cc updates (its version, from the stats.cc helper) and says so, so the app
//   can look for a Siege Clips update straight away.
// - Checks what Siege Clips needs from stats.cc while it runs: game events arriving, in the shape
//   the clipper reads; the Clips tab finding its place; the ad block. Problems are shown in plain
//   words (Settings > stats.cc), with a report to copy.
// - Reads fixes published by the Siege Clips owner without a new release: compat/compat.json in the
//   GitHub repository, signed with the release key (src/trust.js). It can only add or remove ad
//   domains, turn the Clips tab or the ad block off for a stats.cc version, and show a note.
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { openSigned, PUBLIC_KEY } = require('./trust');
const { readJson, writeJsonAtomic } = require('./util');

const REPO = 'AncientRemain/siege-clips';
const RULES_URL = `https://raw.githubusercontent.com/${REPO}/main/compat/compat.json`;
const REFRESH_MS = 6 * 3600 * 1000;
const QUIET_MS = 4 * 60 * 1000; // no game events this long while Siege runs: something is wrong
const MIN_SEEN = 3; // a field missing from this many events of a kind in a row is a format change

// The fields the clipper reads, per event. All of them were in every event in December 2026.
const REQUIRED = {
  match_started: ['matchId', 'isRoundBased'],
  player_joined: ['playerId', 'username', 'isLocalPlayer', 'team'],
  player_died: ['playerId', 'instigatorPlayerId', 'headshot'],
  player_kills_changed: ['playerId', 'kills'],
  player_operator_changed: ['playerId', 'operatorName'],
  round_ended: ['roundData', 'players', 'damageEvents'],
};

const HOST = /^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/;

// "0.16.2.0" -> "0.16.2"
function cleanVersion(v) {
  const s = String(v || '').trim();
  const parts = s.split('.');
  return parts.length === 4 && parts[3] === '0' ? parts.slice(0, 3).join('.') : s;
}

// What a rules payload may hold; null when it is fine, else what is wrong.
function validRules(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return 'not an object';
  if (r.v !== 1) return 'v must be 1';
  for (const k of ['adDomains', 'allowDomains']) {
    if (r[k] == null) continue;
    if (!Array.isArray(r[k])) return `${k} must be a list`;
    for (const d of r[k]) if (typeof d !== 'string' || !HOST.test(d) || d.length > 253) return `${k}: "${d}" is not a domain`;
  }
  if (r.note != null && (typeof r.note !== 'string' || r.note.length > 400)) return 'note must be text up to 400 characters';
  if (r.statscc != null) {
    if (!Array.isArray(r.statscc)) return 'statscc must be a list';
    for (const e of r.statscc) {
      if (!e || typeof e.match !== 'string' || e.match.length > 40) return 'every statscc entry needs "match" (a version or its start, like "0.17.")';
      for (const k of ['tab', 'adblock']) if (e[k] != null && typeof e[k] !== 'boolean') return `statscc ${e.match}: ${k} must be true or false`;
      if (e.note != null && (typeof e.note !== 'string' || e.note.length > 400)) return `statscc ${e.match}: note must be text up to 400 characters`;
    }
  }
  return null;
}

class Compat extends EventEmitter {
  // fetchImpl: for tests. stateFile: what is remembered between runs (stats.cc version, the last fixes).
  constructor({ dataDir, log, url = RULES_URL, fetchImpl, publicKey = PUBLIC_KEY, now = () => Date.now() } = {}) {
    super();
    this.log = log || (() => {});
    this.url = process.env.SIEGE_CLIPS_COMPAT_URL || url;
    this.fetchImpl = fetchImpl || ((u, o) => fetch(u, o));
    this.publicKey = publicKeyOk(publicKey) ? publicKey : null;
    this.now = now;
    this.stateFile = dataDir ? path.join(dataDir, 'compat.json') : null;
    const saved = (this.stateFile && readJson(this.stateFile, {})) || {};
    this.statscc = saved.statscc || null; // {version, path, seenAt}
    this.updatedFrom = saved.updatedFrom || null; // {from, to, at}: the last stats.cc update seen
    this.rules = null;
    this.rulesDate = null;
    this.checkedAt = null;
    this.fetchError = null;
    if (saved.signed) {
      try { this.setRules(openSigned(saved.signed, this.publicKey)); this.signed = saved.signed; } catch { /* key changed: drop it */ }
    }
    this.resetFormat();
    this.timer = null;
  }

  start() {
    if (this.timer || !this.publicKey) return;
    this.firstTimer = setTimeout(() => this.refresh(), 15000);
    this.timer = setInterval(() => this.refresh(), REFRESH_MS);
  }

  stop() {
    clearTimeout(this.firstTimer);
    clearInterval(this.timer);
    this.timer = null;
  }

  save() {
    if (!this.stateFile) return;
    try { writeJsonAtomic(this.stateFile, { statscc: this.statscc, updatedFrom: this.updatedFrom, signed: this.signed || null }); } catch {}
  }

  // ------------------------------------------------------------------ stats.cc version
  // From the stats.cc helper: stats.cc's main process ({path, version}).
  onStatsccProc(m) {
    const version = cleanVersion(m && m.version);
    if (!version) return;
    const prev = this.statscc && this.statscc.version;
    if (prev === version) return;
    this.statscc = { version, path: (m && m.path) || null, seenAt: this.now() };
    if (prev) {
      this.updatedFrom = { from: prev, to: version, at: this.now() };
      this.resetFormat();
      this.log('info', `stats.cc updated from ${prev} to ${version}`);
    }
    this.save();
    this.emit('changed');
    if (prev) this.emit('statscc-updated', { from: prev, to: version });
  }

  version() { return this.statscc ? this.statscc.version : null; }

  // ------------------------------------------------------------------ fixes from GitHub
  setRules(r) {
    this.rules = r;
    this.rulesDate = r && r.date ? Date.parse(r.date) || null : null;
  }

  async refresh() {
    if (!this.publicKey) return false;
    this.checkedAt = this.now();
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 20000);
      let text;
      try {
        const res = await this.fetchImpl(this.url, { signal: ctl.signal, headers: { 'Cache-Control': 'no-cache' } });
        if (res.status === 404) { this.fetchError = null; return false; } // nothing published yet
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        text = await res.text();
      } finally { clearTimeout(t); }
      const r = openSigned(text, this.publicKey);
      const problem = validRules(r);
      if (problem) throw new Error(`fixes file: ${problem}`);
      const date = Date.parse(r.date) || 0;
      if (this.rulesDate && date < this.rulesDate) throw new Error('fixes file is older than the one already in use');
      this.fetchError = null;
      if (this.signed === text) return false;
      const before = JSON.stringify(this.effective());
      this.setRules(r);
      this.signed = text;
      this.save();
      if (JSON.stringify(this.effective()) !== before) {
        this.log('info', 'Got stats.cc fixes from GitHub');
        this.emit('changed');
        this.emit('rules-changed');
      }
      return true;
    } catch (e) {
      this.fetchError = e.name === 'AbortError' ? 'timed out' : e.message;
      return false;
    }
  }

  // The rules for the stats.cc version in use: the first statscc entry it matches.
  entry() {
    const list = (this.rules && this.rules.statscc) || [];
    const v = this.version();
    if (!v) return null;
    return list.find((e) => e.match === '' || v === e.match || (e.match.endsWith('.') && v.startsWith(e.match))) || null;
  }

  effective() {
    const e = this.entry() || {};
    return {
      tab: e.tab !== false,
      adblock: e.adblock !== false,
      adDomains: (this.rules && this.rules.adDomains) || [],
      allowDomains: (this.rules && this.rules.allowDomains) || [],
      notes: [this.rules && this.rules.note, e.note].filter(Boolean),
    };
  }

  allowsTab() { return this.effective().tab; }
  allowsAdblock() { return this.effective().adblock; }

  // ------------------------------------------------------------------ event format
  resetFormat() {
    this.fmt = { counts: {}, missingRun: {}, joined: 0, localSeen: false, inMatch: false };
  }

  // Every overlay event, before the clipper sees it.
  onEvent(ev) {
    if (!ev || typeof ev.type !== 'string') return;
    const f = this.fmt;
    const c = ev.content && typeof ev.content === 'object' ? ev.content : {};
    if (ev.type === 'match_started') { f.inMatch = true; f.joined = 0; f.localSeen = false; }
    if (ev.type === 'match_ended') f.inMatch = false;
    if (ev.type === 'player_joined') { f.joined++; if (c.isLocalPlayer === true) f.localSeen = true; }
    const need = REQUIRED[ev.type];
    if (!need) return;
    f.counts[ev.type] = (f.counts[ev.type] || 0) + 1;
    for (const k of need) {
      const id = `${ev.type}.${k}`;
      if (c[k] === undefined) f.missingRun[id] = (f.missingRun[id] || 0) + 1;
      else delete f.missingRun[id];
    }
  }

  // Fields that stopped coming, as "event.field".
  missingFields() {
    return Object.entries(this.fmt.missingRun).filter(([, n]) => n >= MIN_SEEN).map(([id]) => id);
  }

  // ------------------------------------------------------------------ the checks
  // ctx: {gameRunning, overlayRunning, feed: {lastEventAt}, tab: {on, found, ok, why}, adblock: {enabled, running, blocked, refused}}
  report(ctx = {}) {
    const now = this.now();
    const checks = [];
    const add = (id, label, state, text) => checks.push({ id, label, state, text });
    const fx = this.effective();
    const feed = ctx.feed || {};

    // Game events
    const last = feed.lastEventAt || 0;
    if (!ctx.overlayRunning) add('events', 'Game events', 'off', 'stats.cc is not running.');
    else if (last && now - last < 120000) add('events', 'Game events', 'ok', 'Arriving.');
    else if (ctx.gameRunning && ctx.gameRunningSince && now - ctx.gameRunningSince > QUIET_MS && (!last || now - last > QUIET_MS)) {
      add('events', 'Game events', 'bad', 'None from stats.cc while Siege runs. If you are in a match, stats.cc may have changed how it reports games.');
    } else add('events', 'Game events', 'wait', last ? `Last one ${ago(now - last)} ago. They come during matches.` : 'None yet. They come during matches.');

    // Event format
    const missing = this.missingFields();
    if (missing.length) {
      add('format', 'Event format', 'bad', `stats.cc changed its game events (${missing.slice(0, 3).join(', ')} missing), so clips may not be made until Siege Clips is updated.`);
    } else if (this.fmt.inMatch && this.fmt.joined >= 6 && !this.fmt.localSeen) {
      add('format', 'Event format', 'bad', 'stats.cc no longer says which player is you, so clips cannot be made until Siege Clips is updated.');
    } else if (Object.keys(this.fmt.counts).length) add('format', 'Event format', 'ok', 'Recognized.');
    else add('format', 'Event format', 'wait', 'Checked once a match starts.');

    // Clips tab
    const tab = ctx.tab || {};
    if (!fx.tab) add('tab', 'Clips tab', 'off', `Off for stats.cc ${this.version()} until it is fixed. Open Siege Clips from the tray.`);
    else if (!tab.on) add('tab', 'Clips tab', 'off', 'Turned off.');
    else if (!tab.found) add('tab', 'Clips tab', 'wait', 'Shows when the stats.cc window is open.');
    else if (tab.ok === false) add('tab', 'Clips tab', 'bad', `Cannot find its place in this stats.cc window (${tab.why || 'tab bar not found'}). Open Siege Clips from the tray.`);
    else if (tab.ok) add('tab', 'Clips tab', 'ok', 'In the stats.cc window.');
    else add('tab', 'Clips tab', 'wait', 'Finding its place.');

    // Ad block
    const ab = ctx.adblock || {};
    if (!fx.adblock) add('adblock', 'Ad block', 'off', `Off for stats.cc ${this.version()} until it is fixed.`);
    else if (!ab.enabled) add('adblock', 'Ad block', 'off', 'Turned off.');
    else if (ab.refused) add('adblock', 'Ad block', 'bad', 'This stats.cc did not load with its ads blocked, so it runs with ads.');
    else if (ab.running && ab.blocked) add('adblock', 'Ad block', 'ok', 'On.');
    else if (ab.running) add('adblock', 'Ad block', 'wait', 'stats.cc was already open. Restart it to block its ads.');
    else add('adblock', 'Ad block', 'wait', 'On when stats.cc starts.');

    const recent = this.updatedFrom && now - this.updatedFrom.at < 3 * 86400000 ? this.updatedFrom : null;
    return {
      version: this.version(),
      updated: recent,
      checks,
      problems: checks.filter((c) => c.state === 'bad').map((c) => c.id),
      notes: fx.notes,
      fixes: { date: this.rules && this.rules.date ? this.rules.date : null, checkedAt: this.checkedAt, error: this.fetchError },
    };
  }
}

function ago(ms) {
  const s = Math.round(ms / 1000);
  if (s < 90) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} min`;
  return `${Math.round(m / 60)} h`;
}

function publicKeyOk(k) { return typeof k === 'string' && k.length > 40 && !k.includes('@@'); }

module.exports = { Compat, validRules, cleanVersion, REQUIRED, RULES_URL, REPO };
