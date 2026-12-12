'use strict';
// Rolling audio buffer: runs native/siege-audio.exe and reads its 1-second chunks back by wall-clock time.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { ensureDir } = require('./util');

const RATE = 48000;

function helperPath() {
  return path.join(__dirname, '..', 'native', 'siege-audio.exe').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

// "<startMs>_<rate>_<frames>.f32"
function parseChunk(name) {
  const m = /^(\d+(?:\.\d+)?)_(\d+)_(\d+)\.f32$/.exec(name);
  if (!m) return null;
  return { start: Number(m[1]), rate: Number(m[2]), frames: Number(m[3]), name };
}

class AudioBuffer extends EventEmitter {
  constructor(dir) {
    super();
    this.dir = dir;
    this.proc = null;
    this.want = false;
    this.opts = null;
    this.ready = new Set();
    this.lastError = null;
    this.restartTimer = null;
  }

  start({ mic = false, keepSec = 600 } = {}) {
    const same = this.want && this.opts && this.opts.mic === mic && this.opts.keepSec === keepSec;
    this.want = true;
    this.opts = { mic, keepSec };
    if (same && this.proc) return;
    if (this.proc) { this.restart(); return; }
    this.spawn();
  }

  stop() {
    this.want = false;
    clearTimeout(this.restartTimer);
    this.kill();
  }

  restart() {
    this.kill();
    clearTimeout(this.restartTimer);
    this.restartTimer = setTimeout(() => this.want && this.spawn(), 300);
  }

  kill() {
    const p = this.proc;
    this.proc = null;
    this.ready.clear();
    if (!p) return;
    try { p.stdin.end(); } catch {}
    setTimeout(() => { try { p.kill(); } catch {} }, 2000);
  }

  spawn() {
    const exe = helperPath();
    if (!fs.existsSync(exe)) {
      this.lastError = 'siege-audio.exe is missing; run npm run build:audio';
      this.emit('status');
      return;
    }
    ensureDir(this.dir);
    // Old chunks are useless without the video they belonged to.
    for (const sub of ['sys', 'mic']) {
      const d = path.join(this.dir, sub);
      try { for (const f of fs.readdirSync(d)) fs.rmSync(path.join(d, f), { force: true }); } catch {}
    }
    const args = ['--dir', this.dir, '--keep', String(this.opts.keepSec)];
    if (this.opts.mic) args.push('--mic');
    const p = spawn(exe, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc = p;
    this.lastError = null;
    p.stdout.on('data', (d) => {
      for (const line of String(d).split(/\r?\n/)) {
        const m = /^ready (\w+)/.exec(line);
        if (m) { this.ready.add(m[1]); this.emit('status'); }
      }
    });
    p.stderr.on('data', (d) => {
      const s = String(d).trim();
      if (/error|failed|missing/i.test(s)) this.lastError = s.split(/\r?\n/).pop();
      this.emit('log', s);
    });
    p.on('error', (e) => { this.lastError = e.message; });
    p.on('exit', (code) => {
      if (this.proc !== p) return;
      this.proc = null;
      this.ready.clear();
      this.emit('status');
      if (this.want) {
        this.lastError = this.lastError || `audio helper exited (${code})`;
        this.restartTimer = setTimeout(() => this.want && this.spawn(), 2000);
      }
    });
    this.emit('status');
  }

  status() {
    return { running: !!this.proc, streams: [...this.ready], error: this.lastError };
  }

  // Stereo float samples for [t0, t1) (wall-clock ms), 48 kHz. Gaps come back as silence.
  // Returns null when there is no audio at all for that stream.
  read(stream, t0, t1) {
    const frames = Math.max(0, Math.round(((t1 - t0) * RATE) / 1000));
    const out = new Float32Array(frames * 2);
    const dir = path.join(this.dir, stream);
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return null; }
    const chunks = names
      .map(parseChunk)
      .filter((c) => c && c.rate === RATE && c.start < t1 && c.start + (c.frames * 1000) / c.rate > t0)
      .sort((a, b) => a.start - b.start);
    if (!chunks.length) return null;
    for (const c of chunks) {
      const off = Math.round(((c.start - t0) * RATE) / 1000); // chunk frame 0 lands here in `out`
      const from = Math.max(0, -off);
      const to = Math.min(c.frames, frames - off);
      if (to <= from) continue;
      let buf;
      try {
        const fd = fs.openSync(path.join(dir, c.name), 'r');
        buf = Buffer.alloc((to - from) * 8);
        fs.readSync(fd, buf, 0, buf.length, from * 8);
        fs.closeSync(fd);
      } catch {
        continue; // pruned while we were reading
      }
      const src = buf.byteOffset % 4 === 0
        ? new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4)
        : new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
      out.set(src, (off + from) * 2);
    }
    return out;
  }
}

module.exports = { AudioBuffer, RATE, parseChunk, helperPath };
