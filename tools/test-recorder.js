'use strict';
// Records ~28 s, then cuts a two-part highlight from the buffer and checks the result with ffprobe.
//   node tools/test-recorder.js <scratch folder>
const path = require('path');
const fs = require('fs');
const { Recorder } = require('../src/recorder');
const { Library } = require('../src/library');
const { Clipper } = require('../src/clipper');
const { run, sleep } = require('../src/util');

const root = process.argv[2];
if (!root) { console.error('usage: node tools/test-recorder.js <scratch folder>'); process.exit(2); }
const settings = {
  clipsDir: path.join(root, 'clips'), bufferMinutes: 2, fps: 60, height: 0, quality: 'high', encoder: 'auto',
  monitor: 0, recordMic: false, gameVolume: 1, micVolume: 1, outputQuality: 'high',
};
const rec = new Recorder({ bufferDir: path.join(root, 'buffer'), getSettings: () => settings });
const lib = new Library(settings.clipsDir);
const clipper = new Clipper({ recorder: rec, library: lib, getSettings: () => settings, workDir: path.join(root, 'work') });
clipper.on('skipped', (x) => console.log('skipped', x));
clipper.on('failed', (x) => console.log('failed', x));

(async () => {
  rec.start();
  const t0 = Date.now();
  await sleep(28000);
  const st = rec.status();
  console.log('recorder', JSON.stringify(st));
  const now = Date.now();
  const h = {
    kind: 'round', title: '2K', reasons: ['multikill'],
    spans: [{ start: now - 20000, end: now - 12000 }, { start: now - 6000, end: now - 1000 }],
    markers: [{ t: now - 14000, type: 'kill', kill: { victim: 'Test A', weapon: 'R4-C', headshot: true, distance: 12.3 } },
      { t: now - 3000, type: 'kill', kill: { victim: 'Test B', weapon: 'R4-C' } }],
    tags: { kills: 2, headshots: 1 }, match: { map: 'Test Map' }, round: { no: 1 }, player: { operator: 'Ash' }, kills: [],
  };
  const made = new Promise((r) => clipper.once('clip', r));
  clipper.enqueue(h);
  const clip = await Promise.race([made, sleep(60000).then(() => null)]);
  rec.shutdown();
  if (!clip) { console.log('NO CLIP'); return; }
  console.log('clip', clip.file, 'duration', clip.duration, 'markers', JSON.stringify(clip.markers), 'size', clip.size, 'took', Date.now() - now, 'ms');
  const { out } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames,duration', '-of', 'compact', clip.file]);
  console.log(out.trim());
  const vol = await run('ffmpeg', ['-hide_banner', '-i', clip.file, '-af', 'volumedetect', '-vn', '-f', 'null', '-']).catch((e) => ({ err: e.message }));
  console.log((vol.err || '').split(/\r?\n/).filter((l) => /mean_volume|max_volume/.test(l)).join('\n'));
  console.log('thumb', clip.thumb && fs.existsSync(clip.thumb));
  console.log('buffer files', fs.readdirSync(path.join(root, 'buffer', 'video')).length, 'sessions');
  console.log('elapsed', Date.now() - t0);
})();
