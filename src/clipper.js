'use strict';
// Cuts highlights out of the rolling buffer into finished MP4 clips.
//
// Light on the PC: a buffer from the NVIDIA encoder is decoded and scaled on the GPU (NVDEC, CUDA) and
// handed to the encoder there, which measured about an eighth of the CPU time of decoding it on the
// CPU (a 12 s 1440p60 clip: 2.8 s of CPU instead of 22 s, peaking at 6% of the CPU instead of 53%).
// Other buffers are decoded on at most four threads. FFmpeg runs below normal priority.
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { run, ensureDir, safeName, stamp, sleep, moveFile, ffmpegExe, HIT_DETAILS } = require('./util');
const { RATE } = require('./audio-buffer');

// Final clips are encoded on the same kind of GPU the buffer uses. gpuFrames: the frames arrive
// decoded on the GPU (CUDA), which the NVIDIA encoder takes as they are.
function outputVideoArgs(bufferEncoder, quality, fps, gpuFrames = false) {
  const q = { high: 0, balanced: 1, small: 2 }[quality] ?? 0;
  const gop = String(Math.round(fps || 60));
  if (bufferEncoder && bufferEncoder.endsWith('_nvenc')) {
    return ['-c:v', 'h264_nvenc', '-preset', 'p6', '-tune', 'hq', '-rc', 'vbr', '-cq', String([23, 26, 29][q]), '-b:v', '0',
      '-maxrate', ['45M', '25M', '12M'][q], '-bufsize', ['90M', '50M', '24M'][q], '-spatial-aq', '1', '-temporal-aq', '1',
      '-rc-lookahead', '20', '-bf', '3', '-b_ref_mode', 'middle', '-g', gop, ...(gpuFrames ? [] : ['-pix_fmt', 'yuv420p'])];
  }
  if (bufferEncoder && bufferEncoder.endsWith('_amf')) {
    const qp = [20, 24, 28][q];
    return ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', String(qp), '-qp_p', String(qp + 2), '-qp_b', String(qp + 4), '-g', gop, '-pix_fmt', 'yuv420p'];
  }
  return ['-c:v', 'libx264', '-preset', 'fast', '-crf', String([19, 23, 27][q]), '-g', gop, '-pix_fmt', 'yuv420p'];
}

// Where each moment lands in the finished clip (seconds), given the spans it was cut from.
function placeMarkers(markers, spans) {
  const out = [];
  let acc = 0;
  for (const sp of spans) {
    for (const m of markers) {
      if (m.t >= sp.start && m.t <= sp.end) out.push({ ...m, at: Math.round((acc + (m.t - sp.start) / 1000) * 100) / 100 });
    }
    acc += (sp.end - sp.start) / 1000;
  }
  return out;
}

// The round's hits on the clip's timeline (at), for the health counter, keeping their game time (t)
// for the damage report. Hits before the clip get a negative time (the health they leave is where
// the clip starts), hits in a part that was cut out land on the cut and hits after the clip get a
// time past its end.
function placeHits(hits, spans) {
  const out = [];
  if (!spans.length) return out;
  for (const h of hits || []) {
    let acc = 0;
    let at = null;
    for (let i = 0; i < spans.length; i++) {
      const sp = spans[i];
      if (h.t < sp.start) { at = i === 0 ? (h.t - sp.start) / 1000 : acc; break; }
      if (h.t <= sp.end) { at = acc + (h.t - sp.start) / 1000; break; }
      acc += (sp.end - sp.start) / 1000;
    }
    if (at == null) at = acc + (h.t - spans[spans.length - 1].end) / 1000;
    out.push({ ...h, at: Math.round(at * 100) / 100 });
  }
  return out.sort((a, b) => a.at - b.at || a.t - b.t);
}

function markerLabel(m) {
  if (m.type === 'kill' || m.type === 'headshot') {
    const k = m.kill || {};
    return [k.victim || 'Kill', k.weapon, k.distance != null ? `${k.distance} m` : null].filter(Boolean).join(' · ');
  }
  if (m.type === 'death') return m.by ? `Died to ${m.by}` : 'Died';
  if (m.type === 'named') return m.by ? `${m.victim} died to ${m.by}` : `${m.victim} died`;
  if (m.type === 'clutch') return `Clutch started, 1v${m.vs}`;
  if (m.type === 'plant') return 'Defuser planted';
  if (m.type === 'defuse') return 'Defuser disabled';
  return m.type;
}

class Clipper extends EventEmitter {
  constructor({ recorder, library, getSettings, workDir }) {
    super();
    this.recorder = recorder;
    this.library = library;
    this.getSettings = getSettings;
    this.workDir = workDir;
    this.queue = [];
    this.busy = false;
  }

  enqueue(h) {
    this.queue.push(h);
    this.emit('queued', { title: h.title, pending: this.queue.length });
    this.pump();
  }

  get pending() { return this.queue.length + (this.busy ? 1 : 0); }

  async pump() {
    if (this.busy) return;
    this.busy = true;
    while (this.queue.length) {
      const h = this.queue.shift();
      try {
        const rec = await this.make(h);
        if (rec) this.emit('clip', rec);
      } catch (e) {
        this.emit('failed', { title: h.title, error: e.message });
      }
    }
    this.busy = false;
  }

  async make(h) {
    const s = this.getSettings();
    const end = Math.max(...h.spans.map((sp) => sp.end));
    // The segment holding the last moment closes up to 2 s later; audio chunks close each second.
    const ok = await this.recorder.waitForVideo(end, 20000);
    const wait = end + 1300 - Date.now();
    if (wait > 0) await sleep(wait);
    const sel = this.recorder.select(h.spans);
    if (!sel) {
      this.emit('skipped', { title: h.title, reason: ok ? 'not in the buffer' : 'the recorder was not running' });
      return null;
    }
    const { session, segs, offsetMs, spans } = sel;
    const id = this.library.newId();
    const work = ensureDir(path.join(this.workDir, id));
    const listFile = path.join(session.dir, `list-${id}.txt`);
    try {
      fs.writeFileSync(listFile, `ffconcat version 1.0\n${segs.map((g) => `file '${g.file}'`).join('\n')}\n`);

      // Audio: game sound plus the mic, mixed, one block per span.
      const total = spans.reduce((a, sp) => a + Math.round(((sp.end - sp.start) * RATE) / 1000), 0);
      const mix = new Float32Array(total * 2);
      let pos = 0;
      const gv = Number.isFinite(s.gameVolume) ? s.gameVolume : 1;
      const mv = Number.isFinite(s.micVolume) ? s.micVolume : 1;
      for (const sp of spans) {
        const n = Math.round(((sp.end - sp.start) * RATE) / 1000);
        const sys = this.recorder.audio.read('sys', sp.start, sp.start + (n * 1000) / RATE);
        const mic = s.recordMic ? this.recorder.audio.read('mic', sp.start, sp.start + (n * 1000) / RATE) : null;
        for (let i = 0; i < n * 2; i++) {
          let v = (sys ? sys[i] * gv : 0) + (mic ? mic[i] * mv : 0);
          if (v > 1) v = 1; else if (v < -1) v = -1;
          mix[pos * 2 + i] = v;
        }
        pos += n;
      }
      const audioFile = path.join(work, 'audio.f32');
      fs.writeFileSync(audioFile, Buffer.from(mix.buffer, mix.byteOffset, mix.byteLength));

      const base = segs[0].start;
      const rel = (t) => ((t - offsetMs) / 1000 - base).toFixed(3);
      const select = spans.map((sp) => `between(t,${rel(sp.start)},${rel(sp.end)})`).join('+');
      const fps = session.fps || 60;
      // A Resolution below the buffer's size is applied here (GPU encoders record the full screen).
      const height = Number(s.height) || 0;
      const scaleTo = height && session.height && height < session.height ? height : 0;
      const cut = `select='${select}',setpts=N/(${fps}*TB)`;

      const when = h.spans[0].start;
      const map = h.match && h.match.map ? h.match.map : '';
      const name = safeName(`${stamp(when)} ${h.title}${map ? ` ${map}` : ''}`.replace(/·/g, '-'));
      const outDir = ensureDir(s.clipsDir);
      let file = path.join(outDir, `${name}.mp4`);
      for (let i = 2; fs.existsSync(file); i++) file = path.join(outDir, `${name} (${i}).mp4`);
      const tmpOut = path.join(work, 'clip.mp4');

      const encode = (gpu) => run(ffmpegExe(s), [
        '-y', '-hide_banner', '-loglevel', 'error',
        ...(gpu ? ['-hwaccel', 'cuda', '-hwaccel_output_format', 'cuda'] : ['-threads', '4']),
        '-f', 'concat', '-safe', '0', '-i', listFile,
        '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', audioFile,
        '-vf', scaleTo ? `${cut},${gpu ? 'scale_cuda' : 'scale'}=-2:${scaleTo}` : cut,
        '-map', '0:v:0', '-map', '1:a:0',
        ...outputVideoArgs(session.encoder, s.outputQuality || 'high', fps, gpu),
        '-c:a', 'aac', '-b:a', '192k',
        '-shortest', '-movflags', '+faststart',
        tmpOut,
      ], { timeoutMs: 180000, lowPriority: true });
      const gpu = String(session.encoder || '').endsWith('_nvenc');
      try {
        await encode(gpu);
      } catch (e) {
        if (!gpu) throw e;
        // GPU decoding did not work here: decode on the CPU.
        this.emit('cpu-decode', { title: h.title, error: e.message });
        await encode(false);
      }
      moveFile(tmpOut, file);

      const duration = spans.reduce((a, sp) => a + (sp.end - sp.start) / 1000, 0);
      const markers = placeMarkers(h.markers || [], spans).map((m) => ({
        at: m.at,
        type: m.type,
        label: markerLabel(m),
        headshot: m.kill ? !!m.kill.headshot : undefined,
      }));
      const firstHit = markers.find((m) => m.type === 'kill' || m.type === 'headshot');
      const thumb = this.library.thumbPath(id);
      const thumbAt = Math.max(0, Math.min(duration - 0.2, firstHit ? firstHit.at - 0.3 : duration * 0.4));
      await run(ffmpegExe(s), ['-y', '-hide_banner', '-loglevel', 'error', '-threads', '2', '-ss', thumbAt.toFixed(2), '-i', file, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', thumb], { timeoutMs: 30000, lowPriority: true })
        .catch(() => {});

      const st = fs.statSync(file);
      const rec = {
        id,
        file,
        thumb: fs.existsSync(thumb) ? thumb : null,
        createdAt: Date.now(),
        recordedAt: when,
        duration: Math.round(duration * 100) / 100,
        size: st.size,
        width: session.width,
        height: session.height,
        fps,
        title: h.title,
        kind: h.kind === 'manual' ? 'manual' : 'auto',
        reasons: h.reasons || [],
        tags: h.tags || {},
        match: h.match || null,
        round: h.round || null,
        player: h.player || null,
        kills: placeMarkers(h.kills || [], spans).map((k) => ({
          at: k.at, victim: k.victim, victimOperator: k.victimOperator, operator: k.operator || (h.player && h.player.operator) || null,
          headshot: k.headshot, weapon: k.weapon, kind: k.kind || null, damageType: k.damageType || null, hitZone: k.hitZone || null,
          hits: k.hits || null, distance: k.distance, room: k.room || k.location || null, opening: !!k.opening, inferred: !!k.inferred,
        })),
        hits: placeHits(h.hits, spans),
        hitsV: HIT_DETAILS,
        players: h.players || null,
        deaths: h.deaths || null,
        markers,
        favorite: false,
      };
      this.library.add(rec);
      return rec;
    } finally {
      fs.rm(listFile, { force: true }, () => {});
      fs.rm(work, { recursive: true, force: true }, () => {});
    }
  }
}

module.exports = { Clipper, placeMarkers, placeHits, outputVideoArgs, markerLabel };
