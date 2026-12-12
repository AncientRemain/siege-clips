'use strict';
// Rolling video buffer: FFmpeg grabs the screen with Desktop Duplication (ddagrab), encodes on the GPU
// and writes 2-second MPEG-TS segments. Segment times are tied to the wall clock through FFmpeg's
// progress reports, so a kill at time T can be cut out of the buffer later.
// Nothing here touches the game process.
//
// Kept light while the game runs: the captured frames stay on the GPU and go straight into the
// encoder (no copies through the CPU), the NVIDIA encoder uses a fast preset (about half the encoder
// load of the default one, measured at 1440p60), and FFmpeg runs below normal priority.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { ensureDir, run, lowerPriority, ffmpegExe } = require('./util');
const { AudioBuffer } = require('./audio-buffer');

const SEGMENT_SEC = 2;
const FALLBACK = ['h264_nvenc', 'h264_amf', 'h264_qsv', 'libx264'];

function encoderArgs(enc, quality, fps) {
  const q = { high: 0, balanced: 1, small: 2 }[quality] ?? 0;
  const gop = String(Math.round(fps * SEGMENT_SEC));
  if (enc.endsWith('_nvenc')) {
    return ['-c:v', enc, '-preset', 'p2', '-tune', 'hq', '-rc', 'vbr', '-cq', String([21, 24, 27][q]), '-b:v', '0',
      '-maxrate', ['60M', '35M', '18M'][q], '-bufsize', ['120M', '70M', '36M'][q], '-spatial-aq', '1',
      '-g', gop, '-bf', '0', '-forced-idr', '1'];
  }
  if (enc.endsWith('_amf')) {
    const qp = [20, 24, 28][q];
    return ['-c:v', enc, '-quality', 'balanced', '-rc', 'cqp', '-qp_i', String(qp), '-qp_p', String(qp + 2), '-g', gop, '-bf', '0'];
  }
  if (enc.endsWith('_qsv')) {
    return ['-c:v', enc, '-preset', 'faster', '-global_quality', String([22, 26, 30][q]), '-g', gop, '-bf', '0'];
  }
  // Encoding on the CPU is the last resort: the lightest preset, on at most four threads.
  return ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', String([20, 24, 28][q]), '-g', gop, '-bf', '0', '-pix_fmt', 'yuv420p', '-threads', '4'];
}

function gpuEncoder(enc) { return enc.endsWith('_nvenc') || enc.endsWith('_amf'); }

// GPU encoders take the captured D3D11 frames directly, at the screen's size: FFmpeg has no scaler
// that takes them (scale_d3d11 refuses the captured BGRA frames), and a lower Resolution is applied
// when a clip is saved instead. The other encoders need the frames in system memory, scaled there.
function videoFilter(enc, size) {
  if (gpuEncoder(enc)) return null;
  const parts = ['hwdownload', 'format=bgra'];
  if (size) parts.push(`scale=${size.w}:${size.h}`);
  parts.push(enc.endsWith('_qsv') ? 'format=nv12' : 'format=yuv420p');
  return parts.join(',');
}

class Session {
  constructor(dir, encoder, fps) {
    this.id = path.basename(dir);
    this.dir = dir;
    this.encoder = encoder;
    this.fps = fps;
    this.startedAt = Date.now();
    this.samples = [];
    this.offsetMs = null; // wall-clock ms of stream time 0
    this.segments = [];
    this.csvOffset = 0;
    this.csvRest = '';
    this.width = null;
    this.height = null;
    this.proc = null;
  }

  addSample(wall, outMs) {
    this.samples.push(wall - outMs);
    if (this.samples.length > 240) this.samples.shift();
    // The smallest gap is the report that arrived with the least delay.
    this.offsetMs = Math.min(...this.samples);
  }

  wallStart(seg) { return this.offsetMs + seg.start * 1000; }
  wallEnd(seg) { return this.offsetMs + seg.end * 1000; }

  readCsv() {
    const file = path.join(this.dir, 'segments.csv');
    let st;
    try { st = fs.statSync(file); } catch { return; }
    if (st.size <= this.csvOffset) return;
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(st.size - this.csvOffset);
    fs.readSync(fd, buf, 0, buf.length, this.csvOffset);
    fs.closeSync(fd);
    this.csvOffset = st.size;
    const text = this.csvRest + buf.toString('utf8');
    const lines = text.split(/\r?\n/);
    this.csvRest = lines.pop();
    for (const line of lines) {
      const [file2, a, b] = line.split(',');
      if (!file2 || !Number.isFinite(Number(a))) continue;
      this.segments.push({ file: file2, start: Number(a), end: Number(b) });
    }
  }

  coverage() {
    if (this.offsetMs == null || !this.segments.length) return null;
    return { from: this.wallStart(this.segments[0]), to: this.wallEnd(this.segments[this.segments.length - 1]) };
  }
}

class Recorder extends EventEmitter {
  constructor({ bufferDir, getSettings, getScreenSize }) {
    super();
    this.bufferDir = bufferDir;
    this.getSettings = getSettings;
    this.getScreenSize = getScreenSize || (() => null);
    this.sessions = [];
    this.active = null;
    this.want = false;
    this.state = 'off';
    this.lastError = null;
    this.encoderIndex = 0;
    this.failures = 0;
    this.audio = new AudioBuffer(path.join(bufferDir, 'audio'));
    this.audio.on('status', () => this.emit('status'));
    this.timer = setInterval(() => this.housekeeping(), 1000);
    this.clearOldBuffers();
  }

  get videoDir() { return path.join(this.bufferDir, 'video'); }

  clearOldBuffers() {
    try {
      for (const d of fs.readdirSync(this.videoDir)) fs.rmSync(path.join(this.videoDir, d), { recursive: true, force: true });
    } catch {}
  }

  keepMs() {
    const s = this.getSettings();
    return Math.max(2, Number(s.bufferMinutes) || 8) * 60000 + 30000;
  }

  encoderName() {
    const s = this.getSettings();
    if (s.encoder && s.encoder !== 'auto') return s.encoder;
    return FALLBACK[Math.min(this.encoderIndex, FALLBACK.length - 1)];
  }

  start() {
    this.want = true;
    const s = this.getSettings();
    this.audio.start({ mic: !!s.recordMic, keepSec: Math.round(this.keepMs() / 1000) + 30 });
    if (!this.active) this.spawnVideo();
  }

  stop() {
    this.want = false;
    clearTimeout(this.restartTimer);
    this.audio.stop();
    const sess = this.active;
    this.active = null;
    if (sess && sess.proc) {
      const p = sess.proc;
      try { p.stdin.write('q'); } catch {}
      setTimeout(() => { try { p.kill(); } catch {} }, 4000);
    }
    this.state = 'off';
    this.emit('status');
  }

  // Applies changed quality settings by starting a new session.
  restart() {
    if (!this.want) return;
    this.stop();
    this.start();
  }

  spawnVideo() {
    const s = this.getSettings();
    const fps = [30, 60, 120].includes(Number(s.fps)) ? Number(s.fps) : 60;
    const enc = this.encoderName();
    const dir = ensureDir(path.join(this.videoDir, String(Date.now())));
    const sess = new Session(dir, enc, fps);
    let size = null;
    const height = Number(s.height) || 0;
    const screen = this.getScreenSize();
    if (height && screen && height < screen.h && !gpuEncoder(enc)) size = { w: Math.round((height * screen.w) / screen.h / 2) * 2, h: height };
    const vf = videoFilter(enc, size);
    const args = [
      '-hide_banner', '-loglevel', 'warning', '-progress', 'pipe:1', '-stats_period', '0.25',
      '-f', 'lavfi', '-i', `ddagrab=output_idx=${Number(s.monitor) || 0}:framerate=${fps}:draw_mouse=${s.drawMouse ? 1 : 0}`,
      ...(vf ? ['-vf', vf] : []),
      ...encoderArgs(enc, s.quality || 'high', fps),
      '-force_key_frames', `expr:gte(t,n_forced*${SEGMENT_SEC})`,
      '-f', 'segment', '-segment_time', String(SEGMENT_SEC), '-segment_format', 'mpegts',
      '-segment_list', 'segments.csv', '-segment_list_type', 'csv', '-segment_list_flags', '+live',
      '-reset_timestamps', '0', 'seg_%06d.ts',
    ];
    const p = spawn(ffmpegExe(s), args, { cwd: dir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    if (p.pid) lowerPriority(p.pid);
    sess.proc = p;
    this.active = sess;
    this.sessions.push(sess);
    this.state = 'starting';
    this.emit('status');
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => {
      out += d;
      let i;
      while ((i = out.indexOf('\n')) >= 0) {
        const line = out.slice(0, i).trim();
        out = out.slice(i + 1);
        if (line.startsWith('out_time_us=')) {
          const us = Number(line.slice(12));
          if (us > 0) {
            sess.addSample(Date.now(), us / 1000);
            if (this.state !== 'recording' && this.active === sess) {
              this.state = 'recording';
              this.failures = 0;
              this.lastError = null;
              this.emit('status');
            }
          }
        }
      }
    });
    p.stderr.on('data', (d) => {
      err += d;
      if (err.length > 20000) err = err.slice(-10000);
    });
    p.on('error', (e) => { this.lastError = e.code === 'ENOENT' ? 'FFmpeg was not found. Install it or set its path in Settings.' : e.message; });
    p.on('exit', (code) => {
      sess.proc = null;
      sess.readCsv();
      if (this.active !== sess) return; // stopped on purpose
      this.active = null;
      const msg = err.trim().split(/\r?\n/).slice(-3).join(' ');
      if (!this.lastError || code !== 0) this.lastError = msg || `FFmpeg exited (${code})`;
      const quick = Date.now() - sess.startedAt < 8000;
      this.failures = quick ? this.failures + 1 : 0;
      if (quick && (s.encoder || 'auto') === 'auto' && /nvenc|amf|qsv|encoder|device|initiali[sz]e|No capable devices/i.test(msg) && this.encoderIndex < FALLBACK.length - 1) {
        this.encoderIndex++;
        this.failures = 0;
      }
      this.state = this.want ? 'error' : 'off';
      this.emit('status');
      if (this.want) {
        const delay = Math.min(30000, 1500 * Math.max(1, this.failures));
        this.restartTimer = setTimeout(() => { if (this.want && !this.active) this.spawnVideo(); }, delay);
      }
    });
  }

  housekeeping() {
    const cutoff = Date.now() - this.keepMs();
    for (const sess of this.sessions) {
      sess.readCsv();
      if (sess.width == null && sess.segments.length && !sess.probing) {
        sess.probing = true;
        // The buffer's picture size, from FFmpeg's description of the first segment (no ffprobe needed).
        run(ffmpegExe(this.getSettings()), ['-hide_banner', '-i', path.join(sess.dir, sess.segments[0].file), '-map', '0:v:0', '-c', 'copy', '-frames:v', '1', '-f', 'null', '-'], { timeoutMs: 10000 })
          .then(({ err }) => {
            const m = /Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(err);
            if (m) { sess.width = Number(m[1]); sess.height = Number(m[2]); this.emit('status'); }
          })
          .catch(() => {});
      }
      if (sess.offsetMs == null) continue;
      while (sess.segments.length && sess.wallEnd(sess.segments[0]) < cutoff) {
        const seg = sess.segments.shift();
        fs.rm(path.join(sess.dir, seg.file), { force: true }, () => {});
      }
    }
    // Drop finished sessions that have nothing left.
    this.sessions = this.sessions.filter((sess) => {
      if (sess === this.active || sess.proc || sess.segments.length) return true;
      fs.rm(sess.dir, { recursive: true, force: true }, () => {});
      return false;
    });
  }

  coverage() {
    let from = null;
    let to = null;
    for (const sess of this.sessions) {
      const c = sess.coverage();
      if (!c) continue;
      if (from == null || c.from < from) from = c.from;
      if (to == null || c.to > to) to = c.to;
    }
    return from == null ? null : { from, to };
  }

  status() {
    const cov = this.coverage();
    const sess = this.active;
    return {
      state: this.state,
      error: this.lastError,
      encoder: sess ? sess.encoder : this.encoderName(),
      fps: sess ? sess.fps : null,
      width: sess ? sess.width : null,
      height: sess ? sess.height : null,
      since: sess ? sess.startedAt : null,
      bufferedSec: cov ? Math.round((cov.to - cov.from) / 1000) : 0,
      audio: this.audio.status(),
    };
  }

  // Resolves true once the buffer reaches `t` (wall ms), false after `timeoutMs`.
  async waitForVideo(t, timeoutMs = 15000) {
    const until = Date.now() + timeoutMs;
    for (;;) {
      for (const sess of this.sessions) sess.readCsv();
      const cov = this.coverage();
      if (cov && cov.to >= t) return true;
      if (Date.now() > until) return false;
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  // Picks the session that holds most of the wanted spans and clamps the spans to it.
  select(spans) {
    let best = null;
    for (const sess of this.sessions) {
      const c = sess.coverage();
      if (!c) continue;
      let overlap = 0;
      for (const sp of spans) overlap += Math.max(0, Math.min(sp.end, c.to) - Math.max(sp.start, c.from));
      if (overlap > 0 && (!best || overlap > best.overlap)) best = { sess, c, overlap };
    }
    if (!best) return null;
    const { sess, c } = best;
    const clamped = spans
      .map((sp) => ({ start: Math.max(sp.start, c.from), end: Math.min(sp.end, c.to) }))
      .filter((sp) => sp.end - sp.start >= 500);
    if (!clamped.length) return null;
    const t0 = Math.min(...clamped.map((sp) => sp.start));
    const t1 = Math.max(...clamped.map((sp) => sp.end));
    const segs = sess.segments.filter((g) => sess.wallEnd(g) > t0 && sess.wallStart(g) < t1);
    if (!segs.length) return null;
    return { session: sess, segs, offsetMs: sess.offsetMs, spans: clamped };
  }

  shutdown() {
    clearInterval(this.timer);
    this.stop();
  }
}

module.exports = { Recorder, encoderArgs, videoFilter, gpuEncoder, FALLBACK };
