'use strict';
// Reads the stats.cc overlay's live game events.
//
// The overlay (built on overlayed.gg) logs every event it receives from its Siege module as a JSON line:
//   [2026-12-10 00:10:47.897] [info] [SetupPipeServer] {"type":"player_died","game":"siege",...}
// in %APPDATA%\overlayed\apps\<app id>\logs\overlayed-<UTC date>.log. This module tails the newest of
// those files. It only reads them; the overlay and the game are never touched.
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const MARK = '[SetupPipeServer] ';

function defaultAppsDir() {
  return path.join(process.env.APPDATA || '', 'overlayed', 'apps');
}

// Newest overlayed-*.log across every overlayed app folder (stats.cc is the one that logs Siege events).
function findNewestLog(override) {
  const dirs = [];
  if (override) dirs.push(override);
  else {
    const apps = defaultAppsDir();
    let names = [];
    try { names = fs.readdirSync(apps); } catch { return null; }
    for (const n of names) dirs.push(path.join(apps, n, 'logs'));
  }
  let best = null;
  for (const dir of dirs) {
    let files = [];
    try { files = fs.readdirSync(dir); } catch { continue; }
    for (const f of files) {
      if (!/^overlayed-\d{4}-\d{2}-\d{2}\.log$/.test(f)) continue;
      const full = path.join(dir, f);
      let st;
      try { st = fs.statSync(full); } catch { continue; }
      if (!best || st.mtimeMs > best.mtimeMs) best = { file: full, mtimeMs: st.mtimeMs, size: st.size };
    }
  }
  return best;
}

function parseLine(line) {
  const i = line.indexOf(MARK);
  if (i < 0 || line.charCodeAt(i + MARK.length) !== 123 /* { */) return null;
  try {
    const ev = JSON.parse(line.slice(i + MARK.length));
    if (!ev || typeof ev.type !== 'string' || ev.game !== 'siege') return null;
    return ev;
  } catch {
    return null;
  }
}

// Events since the last match_started that has no match_ended after it (the match in progress).
function currentMatchEvents(text) {
  const start = text.lastIndexOf('"type":"match_started"');
  if (start < 0) return [];
  if (text.indexOf('"type":"match_ended"', start) >= 0) return [];
  const lineStart = text.lastIndexOf('\n', start) + 1;
  const out = [];
  for (const line of text.slice(lineStart).split(/\r?\n/)) {
    const ev = parseLine(line);
    if (ev) out.push(ev);
  }
  return out;
}

class OverlayFeed extends EventEmitter {
  constructor({ logDir } = {}) {
    super();
    this.logDir = logDir || '';
    this.file = null;
    this.offset = 0;
    this.rest = Buffer.alloc(0);
    this.lastScan = 0;
    this.lastEventAt = 0;
    this.lastEventType = null;
    this.events = 0;
    this.timer = null;
    this.busy = false;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.poll(false), 400);
    this.poll(true);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  status() {
    return {
      file: this.file,
      lastEventAt: this.lastEventAt,
      lastEventType: this.lastEventType,
      events: this.events,
    };
  }

  poll(initial) {
    if (this.busy) return;
    this.busy = true;
    try {
      if (!this.file || Date.now() - this.lastScan > 4000) {
        this.lastScan = Date.now();
        const newest = findNewestLog(this.logDir);
        if (newest && newest.file !== this.file) {
          if (this.file) this.readNew();
          this.open(newest.file, initial);
        }
      }
      if (this.file) this.readNew();
    } catch (e) {
      this.emit('error', e);
    } finally {
      this.busy = false;
    }
  }

  open(file, initial) {
    const first = !this.file;
    this.file = file;
    this.rest = Buffer.alloc(0);
    let size = 0;
    try { size = fs.statSync(file).size; } catch {}
    if (initial && first) {
      // Started mid-match: rebuild what happened so far without making clips for it.
      try {
        const text = fs.readFileSync(file, 'utf8');
        const evs = currentMatchEvents(text);
        for (const ev of evs) this.deliver(ev, false);
        if (evs.length) this.emit('caught-up', evs.length);
      } catch (e) {
        this.emit('error', e);
      }
      this.offset = size;
    } else {
      // A new day's file (or a file that appeared after start): read it from the top.
      this.offset = first ? size : 0;
    }
    this.emit('file', file);
  }

  readNew() {
    let st;
    try { st = fs.statSync(this.file); } catch { return; }
    if (st.size < this.offset) { this.offset = 0; this.rest = Buffer.alloc(0); }
    if (st.size === this.offset) return;
    const fd = fs.openSync(this.file, 'r');
    try {
      while (this.offset < st.size) {
        const len = Math.min(st.size - this.offset, 4 * 1024 * 1024);
        const buf = Buffer.alloc(len);
        const n = fs.readSync(fd, buf, 0, len, this.offset);
        if (n <= 0) break;
        this.offset += n;
        this.consume(buf.subarray(0, n));
      }
    } finally {
      fs.closeSync(fd);
    }
  }

  consume(chunk) {
    let data = this.rest.length ? Buffer.concat([this.rest, chunk]) : chunk;
    let start = 0;
    for (;;) {
      const nl = data.indexOf(10, start);
      if (nl < 0) break;
      const line = data.toString('utf8', start, nl);
      start = nl + 1;
      const ev = parseLine(line);
      if (ev) this.deliver(ev, true);
    }
    this.rest = Buffer.from(data.subarray(start));
  }

  deliver(ev, live) {
    this.events++;
    this.lastEventAt = Date.now();
    this.lastEventType = ev.type;
    this.emit('event', ev, live);
  }
}

module.exports = { OverlayFeed, parseLine, findNewestLog, currentMatchEvents };
