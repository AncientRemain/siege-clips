'use strict';
// Editor exports: trim, speed, vertical/square crop, resolution, volume, size limit, and montages
// (several clips joined in order). Each export becomes a new clip in the library.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { ensureDir, safeName, stamp, run, moveFile, lowerPriority, ffmpegExe } = require('./util');
const { outputVideoArgs } = require('./clipper');

const FADE = 0.25;
const r2 = (x) => Math.round(x * 100) / 100;

// A one-clip export keeps its kills and hits, moved to the trimmed part's time. Kills outside the
// trim are left out; every hit stays (the damage report shows the whole round, and hits before the
// trim set the health the counter starts at). Kills of older clips carry no time and stay as they are.
function retimeKills(kills, it, speed) {
  return (kills || [])
    .filter((k) => k.at == null || (k.at >= it.in && k.at <= it.out))
    .map((k) => (k.at == null ? k : { ...k, at: r2((k.at - it.in) / speed) }));
}
function retimeHits(hits, it, speed) {
  return (hits || []).map((x) => ({ ...x, at: r2((x.at - it.in) / speed) }));
}

function atempoChain(speed) {
  const parts = [];
  let s = speed;
  while (s < 0.5) { parts.push('atempo=0.5'); s /= 0.5; }
  while (s > 2) { parts.push('atempo=2'); s /= 2; }
  if (Math.abs(s - 1) > 1e-3) parts.push(`atempo=${s.toFixed(4)}`);
  return parts;
}

function sizedVideoArgs(family, bitrate, fps) {
  const br = `${Math.round(bitrate / 1000)}k`;
  const buf = `${Math.round((bitrate * 2) / 1000)}k`;
  const gop = String(Math.round(fps || 60));
  if (family && family.endsWith('_nvenc')) {
    return ['-c:v', 'h264_nvenc', '-preset', 'p6', '-tune', 'hq', '-rc', 'vbr', '-multipass', 'fullres', '-b:v', br, '-maxrate', br, '-bufsize', buf,
      '-spatial-aq', '1', '-bf', '3', '-b_ref_mode', 'middle', '-g', gop, '-pix_fmt', 'yuv420p'];
  }
  if (family && family.endsWith('_amf')) {
    return ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cbr', '-b:v', br, '-maxrate', br, '-bufsize', buf, '-g', gop, '-pix_fmt', 'yuv420p'];
  }
  return ['-c:v', 'libx264', '-preset', 'medium', '-b:v', br, '-maxrate', br, '-bufsize', buf, '-g', gop, '-pix_fmt', 'yuv420p'];
}

// Output frame size for a format and a resolution (short side for vertical and square).
function outputSize(format, res, src) {
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  const floorEven = (n) => Math.max(2, Math.floor(n / 2) * 2);
  const sw = src.width || 1920;
  const sh = src.height || 1080;
  if (format === '9:16') {
    if (res) return { w: even(res), h: even((res * 16) / 9) };
    // Source size: keep the full height, never scale up.
    const h = floorEven(sh);
    return { w: floorEven((h * 9) / 16), h };
  }
  if (format === '1:1') {
    const w = res || sh;
    return { w: even(w), h: even(w) };
  }
  const h = res || sh;
  return { w: even((h * sw) / sh), h: even(h) };
}

class Exporter extends EventEmitter {
  constructor({ library, getSettings, getEncoderFamily }) {
    super();
    this.library = library;
    this.getSettings = getSettings;
    this.getEncoderFamily = getEncoderFamily;
    this.jobs = new Map();
    this.queue = [];
    this.busy = false;
  }

  list() {
    return [...this.jobs.values()].map((j) => ({ id: j.id, title: j.title, state: j.state, progress: j.progress, error: j.error, clipId: j.clipId }));
  }

  // spec: { items: [{id, in, out}], format, cropX, resolution, fps, speed, volume, mute, maxSizeMB, fade, title }
  start(spec) {
    const items = (spec.items || []).map((it) => {
      const c = this.library.get(it.id);
      if (!c) throw new Error('A clip in this export no longer exists.');
      const a = Math.max(0, Number(it.in) || 0);
      const b = Math.min(c.duration, Number.isFinite(Number(it.out)) && Number(it.out) > 0 ? Number(it.out) : c.duration);
      if (b - a < 0.2) throw new Error('The trimmed part is too short.');
      return { clip: c, in: a, out: b };
    });
    if (!items.length) throw new Error('Nothing to export.');
    const id = `job${Date.now().toString(36)}`;
    const title = String(spec.title || (items.length > 1 ? 'Montage' : `${items[0].clip.title} edit`)).slice(0, 80);
    const job = { id, title, spec, items, state: 'queued', progress: 0, error: null, clipId: null };
    this.jobs.set(id, job);
    this.queue.push(job);
    this.emit('job', this.publicJob(job));
    this.pump();
    return this.publicJob(job);
  }

  publicJob(j) {
    return { id: j.id, title: j.title, state: j.state, progress: j.progress, error: j.error, clipId: j.clipId };
  }

  async pump() {
    if (this.busy) return;
    this.busy = true;
    while (this.queue.length) {
      const job = this.queue.shift();
      job.state = 'running';
      this.emit('job', this.publicJob(job));
      try {
        const rec = await this.render(job);
        job.state = 'done';
        job.progress = 1;
        job.clipId = rec.id;
      } catch (e) {
        job.state = 'failed';
        job.error = e.message;
      }
      this.emit('job', this.publicJob(job));
    }
    this.busy = false;
  }

  async render(job) {
    const s = this.getSettings();
    const spec = job.spec;
    const items = job.items;
    const speed = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].includes(Number(spec.speed)) ? Number(spec.speed) : 1;
    const format = ['original', '16:9', '9:16', '1:1'].includes(spec.format) ? spec.format : 'original';
    const cropX = Math.min(1, Math.max(0, Number.isFinite(Number(spec.cropX)) ? Number(spec.cropX) : 0.5));
    const first = items[0].clip;
    const src = { width: first.width || 2560, height: first.height || 1440 };
    const fps = [30, 60].includes(Number(spec.fps)) ? Number(spec.fps) : first.fps || 60;
    const volume = Math.min(2, Math.max(0, Number.isFinite(Number(spec.volume)) ? Number(spec.volume) : 1));
    const fade = !!spec.fade;
    const maxBytes = Number(spec.maxSizeMB) > 0 ? Number(spec.maxSizeMB) * 1024 * 1024 : 0;

    const durOf = (it) => (it.out - it.in) / speed;
    const totalDur = items.reduce((a, it) => a + durOf(it), 0);

    let res = Number(spec.resolution) || 0;
    let videoBitrate = 0;
    const audioBitrate = maxBytes ? 128000 : 192000;
    if (maxBytes) {
      const totalBits = maxBytes * 8 * 0.94;
      videoBitrate = Math.max(250000, totalBits / totalDur - audioBitrate);
      // A tight size limit looks better at a lower resolution.
      if (!res) res = videoBitrate < 4e6 ? 720 : videoBitrate < 10e6 ? 1080 : 0;
    }
    const size = outputSize(format === 'original' ? '16:9' : format, res, src);

    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-stats_period', '0.5'];
    for (const it of items) args.push('-ss', it.in.toFixed(3), '-t', (it.out - it.in).toFixed(3), '-i', it.clip.file);

    const chains = [];
    items.forEach((it, i) => {
      const d = durOf(it);
      const v = [`setpts=(PTS-STARTPTS)/${speed}`];
      if (format === '9:16') v.push(`crop=w=ih*9/16:h=ih:x=(iw-ih*9/16)*${cropX}:y=0`);
      else if (format === '1:1') v.push(`crop=w=ih:h=ih:x=(iw-ih)*${cropX}:y=0`);
      v.push(`scale=${size.w}:${size.h}:flags=lanczos`, 'setsar=1', `fps=${fps}`, 'format=yuv420p');
      if (fade) {
        if (i > 0 || items.length === 1) v.push(`fade=t=in:st=0:d=${FADE}`);
        if (i < items.length - 1 || items.length === 1) v.push(`fade=t=out:st=${Math.max(0, d - FADE).toFixed(3)}:d=${FADE}`);
      }
      const a = ['asetpts=PTS-STARTPTS', ...atempoChain(speed), `volume=${spec.mute ? 0 : volume}`, 'aresample=48000', 'aformat=channel_layouts=stereo'];
      if (fade) {
        if (i > 0 || items.length === 1) a.push(`afade=t=in:st=0:d=${FADE}`);
        if (i < items.length - 1 || items.length === 1) a.push(`afade=t=out:st=${Math.max(0, d - FADE).toFixed(3)}:d=${FADE}`);
      }
      chains.push(`[${i}:v]${v.join(',')}[v${i}]`, `[${i}:a]${a.join(',')}[a${i}]`);
    });
    if (items.length > 1) chains.push(`${items.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${items.length}:v=1:a=1[v][a]`);
    const vOut = items.length > 1 ? '[v]' : '[v0]';
    const aOut = items.length > 1 ? '[a]' : '[a0]';

    const outDir = ensureDir(path.join(s.clipsDir, 'Exports'));
    const base = safeName(`${stamp(Date.now())} ${job.title}`) || 'Export';
    let file = path.join(outDir, `${base}.mp4`);
    for (let i = 2; fs.existsSync(file); i++) file = path.join(outDir, `${base} (${i}).mp4`);
    const tmp = `${file}.part.mp4`;
    const family = this.getEncoderFamily();

    const encode = async (bitrate) => {
      const vargs = bitrate ? sizedVideoArgs(family, bitrate, fps) : outputVideoArgs(family, s.outputQuality || 'high', fps);
      const full = [...args, '-filter_complex', chains.join(';'), '-map', vOut, '-map', aOut, ...vargs,
        '-c:a', 'aac', '-b:a', `${audioBitrate / 1000}k`, '-movflags', '+faststart', tmp];
      await this.ffmpeg(ffmpegExe(s), full, totalDur, job);
    };

    try {
      await encode(videoBitrate);
      if (maxBytes && fs.statSync(tmp).size > maxBytes) {
        // Over the limit: one more pass with less bitrate.
        const ratio = maxBytes / fs.statSync(tmp).size;
        await encode(Math.max(200000, videoBitrate * ratio * 0.92));
      }
      moveFile(tmp, file);
    } catch (e) {
      fs.rm(tmp, { force: true }, () => {});
      throw e;
    }

    // Markers of the source clips that survived the trim, moved to their new place.
    const markers = [];
    let acc = 0;
    for (const it of items) {
      for (const m of it.clip.markers || []) {
        if (m.at >= it.in && m.at <= it.out) markers.push({ ...m, at: Math.round((acc + (m.at - it.in) / speed) * 100) / 100 });
      }
      acc += durOf(it);
    }
    const id = this.library.newId();
    const thumb = this.library.thumbPath(id);
    const firstHit = markers.find((m) => m.type === 'kill' || m.type === 'headshot');
    const thumbAt = Math.max(0, Math.min(totalDur - 0.2, firstHit ? firstHit.at - 0.3 : totalDur * 0.4));
    await run(ffmpegExe(s), ['-y', '-hide_banner', '-loglevel', 'error', '-ss', thumbAt.toFixed(2), '-i', file, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', thumb], { timeoutMs: 30000 }).catch(() => {});
    const killsTotal = items.reduce((a, it) => a + ((it.clip.tags && it.clip.tags.kills) || 0), 0);
    const rec = {
      id,
      file,
      thumb: fs.existsSync(thumb) ? thumb : null,
      createdAt: Date.now(),
      recordedAt: first.recordedAt || first.createdAt,
      duration: Math.round(totalDur * 100) / 100,
      size: fs.statSync(file).size,
      width: size.w,
      height: size.h,
      fps,
      title: job.title,
      kind: items.length > 1 ? 'montage' : 'export',
      reasons: [],
      tags: { kills: killsTotal, headshots: items.reduce((a, it) => a + ((it.clip.tags && it.clip.tags.headshots) || 0), 0) },
      match: items.length === 1 ? first.match : null,
      round: items.length === 1 ? first.round : null,
      player: items.length === 1 ? first.player : null,
      kills: items.length === 1 ? retimeKills(first.kills, items[0], speed) : [],
      ...(items.length === 1 && Array.isArray(first.hits) ? { hits: retimeHits(first.hits, items[0], speed), hitsV: first.hitsV || 1 } : {}),
      ...(items.length === 1 && first.players ? { players: first.players, deaths: first.deaths || null } : {}),
      markers,
      sourceIds: items.map((it) => it.clip.id),
      favorite: false,
    };
    this.library.add(rec);
    return rec;
  }

  ffmpeg(cmd, args, totalDur, job) {
    return new Promise((resolve, reject) => {
      const p = spawn(cmd, args, { windowsHide: true });
      if (p.pid) lowerPriority(p.pid); // the game may still be running
      let out = '';
      let err = '';
      let lastEmit = 0;
      p.stdout.on('data', (d) => {
        out += d;
        let i;
        while ((i = out.indexOf('\n')) >= 0) {
          const line = out.slice(0, i).trim();
          out = out.slice(i + 1);
          if (line.startsWith('out_time_us=')) {
            const sec = Number(line.slice(12)) / 1e6;
            if (sec > 0) job.progress = Math.min(0.99, sec / totalDur);
            if (Date.now() - lastEmit > 300) { lastEmit = Date.now(); this.emit('job', this.publicJob(job)); }
          }
        }
      });
      p.stderr.on('data', (d) => { err += d; if (err.length > 20000) err = err.slice(-10000); });
      p.on('error', reject);
      p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(err.trim().split(/\r?\n/).slice(-3).join(' ') || `FFmpeg exited (${code})`))));
    });
  }
}

module.exports = { Exporter, outputSize, atempoChain, retimeKills, retimeHits };
