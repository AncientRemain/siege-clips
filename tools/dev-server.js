'use strict';
// Runs the app's backend without Electron so the window can be worked on in a normal browser.
// It never records (recording is blocked), and keeps its data apart from the real app.
// Sample clips: FFmpeg test video with the details of real highlights from the saved overlay logs,
// opponent names replaced.
//   node tools/dev-server.js [--data <folder>] [--port 47800] [--samples 12] [--token <fixed token>]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Core } = require('../src/core');
const { parseLine } = require('../src/overlay-feed');
const { MatchTracker } = require('../src/match-tracker');
const { Library } = require('../src/library');
const { placeMarkers, placeHits, markerLabel } = require('../src/clipper');
const { run, writeJsonAtomic, readJson, ensureDir, safeName, stamp, HIT_DETAILS } = require('../src/util');

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const DATA = path.resolve(arg('--data', path.join(os.tmpdir(), 'siege-clips-dev')));
const PORT = Number(arg('--port', 47800));
const SAMPLES = Number(arg('--samples', 12));
const TOKEN = arg('--token', null);

function overlayLogs() {
  const root = path.join(process.env.APPDATA || '', 'overlayed', 'apps');
  const out = [];
  const walk = (d) => {
    let names = [];
    try { names = fs.readdirSync(d); } catch { return; }
    for (const n of names) {
      const f = path.join(d, n);
      if (fs.statSync(f).isDirectory()) walk(f);
      else if (/^overlayed-\d{4}-\d{2}-\d{2}\.log$/.test(n)) out.push(f);
    }
  };
  walk(root);
  return out.sort();
}

// The highlights in the saved logs, and every match's rounds (for the damage report's round picker).
const MATCHES = new Map(); // match id -> { match, rounds: Map no -> round }
function collectHighlights() {
  const tracker = new MatchTracker();
  const found = [];
  tracker.on('highlight', (h) => found.push(h));
  tracker.on('round-data', ({ match, round }) => {
    if (!MATCHES.has(match.id)) MATCHES.set(match.id, { match, rounds: new Map() });
    MATCHES.get(match.id).rounds.set(round.no, round);
  });
  for (const f of overlayLogs()) {
    for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      const ev = parseLine(line);
      if (ev) tracker.handle(ev, true);
    }
  }
  return found;
}

function pickVaried(all, n) {
  const recent = all.slice().reverse();
  const buckets = [
    [(h) => h.tags.ace, 2],
    [(h) => h.tags.clutch, 3],
    [(h) => h.tags.kills >= 3, 2],
    [(h) => h.tags.kills === 2, 2],
    [(h) => h.tags.kills === 1 && h.tags.headshots === 1, 2],
    [(h) => h.tags.kills === 1 && !h.tags.headshots, 2],
  ];
  const picked = new Set();
  for (const [fn, max] of buckets) {
    let k = 0;
    for (const h of recent) {
      if (k >= max || picked.size >= n) break;
      if (!picked.has(h) && fn(h)) { picked.add(h); k++; }
    }
  }
  for (const h of recent) { if (picked.size >= n) break; picked.add(h); }
  return [...picked];
}

// Opponent and player names stay out of the samples: "Opponent N", the same in all of a match's clips
// and in its rounds.
const ALIASES = new Map(); // match id -> name -> alias
function aliasesFor(matchId) {
  if (!ALIASES.has(matchId)) ALIASES.set(matchId, new Map());
  return ALIASES.get(matchId);
}
function anonymizeRound(rd, matchId) {
  const names = aliasesFor(matchId);
  const alias = (name) => {
    if (!name) return name;
    if (!names.has(name)) names.set(name, `Opponent ${names.size + 1}`);
    return names.get(name);
  };
  return {
    ...rd,
    players: rd.players.map((p) => ({ ...p, name: p.me ? 'You' : alias(p.name) })),
    hits: rd.hits.map((x) => ({ ...x, toName: x.toMe ? 'You' : alias(x.toName), fromName: x.byMe ? 'You' : alias(x.fromName) })),
  };
}
function anonymize(h) {
  const names = aliasesFor(h.match && h.match.id);
  const alias = (name) => {
    if (!name) return name;
    if (!names.has(name)) names.set(name, `Opponent ${names.size + 1}`);
    return names.get(name);
  };
  const kills = h.kills.map((k) => ({ ...k, victim: alias(k.victim) }));
  const markers = h.markers.map((m) => ({
    ...m,
    kill: m.kill ? { ...m.kill, victim: alias(m.kill.victim) } : undefined,
    by: m.by ? alias(m.by) : m.by,
  }));
  const hits = (h.hits || []).map((x) => ({ ...x, toName: x.toMe ? 'You' : alias(x.toName), fromName: x.byMe ? 'You' : alias(x.fromName) }));
  const players = h.players ? h.players.map((p) => ({ ...p, name: p.me ? 'You' : alias(p.name) })) : h.players;
  return { ...h, kills, markers, hits, players, player: { ...h.player, name: 'You' } };
}

// Sample footage: a dark grey scene with blocks that move and the time in the corner, so the pages
// show a picture with a game's tones rather than colour bars. Each sample gets its own tint and layout.
const TINTS = ['0x2b3038', '0x33302a', '0x2a3330', '0x2f2b33', '0x30302c', '0x2a2f36'];
const FONT = 'C:/Windows/Fonts/consola.ttf';
function sceneFilter(seconds, i) {
  const d = seconds.toFixed(2);
  const text = fs.existsSync(FONT) ? `,drawtext=fontfile='${FONT.replace(':', '\\:')}':text='%{pts\\:hms}':x=40:y=36:fontsize=34:fontcolor=0xcfcfcf` : '';
  return `color=c=${TINTS[i % TINTS.length]}:s=1280x720:r=60:d=${d},`
    + `drawbox=x=${(80 + i * 197) % 900}:y=250:w=260:h=190:color=0x24272d:t=fill,`
    + `drawbox=x=${(700 + i * 113) % 1000}:y=170:w=170:h=270:color=0x383d46:t=fill,`
    + 'drawbox=x=0:y=440:w=1280:h=280:color=0x1c1e22:t=fill[bg];'
    + `color=c=0x8d939c:s=110x210:r=60:d=${d}[a];color=c=0x59606b:s=64x124:r=60:d=${d}[b];`
    + `[bg][a]overlay=x='585+440*sin(t*0.6+${i})':y=232[s1];[s1][b]overlay=x='300+250*sin(t*0.27+${i * 2})':y=318${text}[v]`;
}

async function encodeSample(file, seconds, ffmpeg, i = 0) {
  const common = ['-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `sine=frequency=330:sample_rate=48000:duration=${seconds.toFixed(2)}`,
    '-filter_complex', sceneFilter(seconds, i), '-map', '[v]', '-map', '0:a'];
  const tail = ['-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', file];
  try {
    await run(ffmpeg, [...common, '-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '28', '-pix_fmt', 'yuv420p', ...tail], { timeoutMs: 120000 });
  } catch {
    await run(ffmpeg, [...common, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-pix_fmt', 'yuv420p', ...tail], { timeoutMs: 120000 });
  }
}

async function makeSamples(clipsDir, n, ffmpeg) {
  const lib = new Library(clipsDir);
  if (lib.clips.length || n <= 0) return lib.clips.length;
  const chosen = pickVaried(collectHighlights(), n).map(anonymize);
  // The chosen clips' matches, with the same made-up names.
  for (const id of new Set(chosen.map((h) => h.match && h.match.id).filter(Boolean))) {
    const m = MATCHES.get(id);
    if (m) lib.saveMatch(m.match, [...m.rounds.values()].map((rd) => anonymizeRound(rd, id)));
  }
  if (!chosen.length) {
    console.log('No saved overlay logs with highlights; no samples made.');
    return 0;
  }
  // One manual clip too, 30 s around the first highlight.
  const m = chosen[0];
  chosen.push({
    kind: 'manual', title: 'Manual clip', reasons: ['manual'],
    spans: [{ start: m.spans[0].start - 20000, end: m.spans[0].start + 10000 }],
    markers: [{ t: m.spans[0].start + 8000, type: 'manual' }],
    tags: { kills: 0, headshots: 0 }, match: m.match, round: { no: m.round && m.round.no }, player: { operator: m.player.operator, weapon: m.player.weapon }, kills: [],
  });
  let made = 0;
  for (const h of chosen) {
    const id = lib.newId();
    const duration = Math.round(h.spans.reduce((a, sp) => a + (sp.end - sp.start) / 1000, 0) * 100) / 100;
    const when = h.spans[0].start;
    const name = safeName(`${stamp(when)} ${h.title}${h.match && h.match.map ? ` ${h.match.map}` : ''}`.replace(/·/g, '-'));
    let file = path.join(clipsDir, `${name}.mp4`);
    for (let i = 2; fs.existsSync(file); i++) file = path.join(clipsDir, `${name} (${i}).mp4`);
    await encodeSample(file, duration, ffmpeg, made);
    const markers = placeMarkers(h.markers || [], h.spans).map((mk) => ({
      at: mk.at, type: mk.type, label: markerLabel(mk), headshot: mk.kill ? !!mk.kill.headshot : undefined,
    }));
    const first = markers.find((mk) => mk.type === 'kill' || mk.type === 'headshot');
    const thumb = lib.thumbPath(id);
    const at = Math.max(0, Math.min(duration - 0.2, first ? first.at - 0.3 : duration * 0.4));
    await run(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-ss', at.toFixed(2), '-i', file, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', thumb], { timeoutMs: 30000 }).catch(() => {});
    lib.add({
      id, file, thumb: fs.existsSync(thumb) ? thumb : null, createdAt: Date.now(), recordedAt: when, duration,
      size: fs.statSync(file).size, width: 1280, height: 720, fps: 60, title: h.title,
      kind: h.kind === 'manual' ? 'manual' : 'auto', reasons: h.reasons || [], tags: h.tags || {}, match: h.match || null,
      round: h.round || null, player: h.player || null,
      kills: placeMarkers(h.kills || [], h.spans).map((k) => ({
        at: k.at, victim: k.victim, victimOperator: k.victimOperator, operator: k.operator || (h.player && h.player.operator) || null,
        headshot: k.headshot, weapon: k.weapon, kind: k.kind || null, damageType: k.damageType || null, hitZone: k.hitZone || null,
        hits: k.hits || null, distance: k.distance, room: k.room || k.location || null, opening: !!k.opening, inferred: !!k.inferred,
      })),
      // Marked as having today's hit details, so the app does not look them up again in the logs, which
      // would bring back the real names.
      // roundsLook: never looked up in the logs either (their match files are written above).
      hits: placeHits(h.hits, h.spans), hitsV: HIT_DETAILS, players: h.players || null, deaths: h.deaths || null, roundsLook: 1,
      markers, favorite: made === 1,
    });
    made++;
    process.stdout.write(`\rsample clips: ${made}/${chosen.length}`);
  }
  process.stdout.write('\n');
  lib.flush();
  return made;
}

// --update-state <state>: shows Settings > Updates as an installed copy would in that state
// (current, downloading, ready, ask, failed). Nothing is downloaded or installed.
function fakeUpdater() {
  const i = process.argv.indexOf('--update-state');
  const want = i > 0 ? process.argv[i + 1] : null;
  if (!want) return undefined;
  const base = { enabled: true, canInstall: true, current: require('../package.json').version, latest: '1.4.0', notes: 'Hit diagram fixes.\nFaster clip saving.', progress: 0, error: null, checkedAt: Date.now() - 240000, mode: 'auto', waitingFor: null, failed: null, justUpdated: null, page: 'https://github.com/' };
  const states = {
    current: { state: 'current', latest: base.current, notes: null },
    downloading: { state: 'downloading', progress: 0.42 },
    ready: { state: 'ready', progress: 1, waitingFor: 'Siege is running' },
    ask: { state: 'ready', progress: 1, mode: 'ask' },
    failed: { state: 'available', failed: { version: '1.4.0', error: 'Some files in C:\\Siege Clips are in use. Close Siege Clips and try again.', at: Date.now() } },
  };
  const st = { ...base, ...(states[want] || states.current) };
  return { status: () => st, check: async () => st, install: () => ({ ok: false, error: 'Not in the dev server.' }) };
}

(async () => {
  ensureDir(DATA);
  const settingsFile = path.join(DATA, 'settings.json');
  const prev = readJson(settingsFile, {});
  writeJsonAtomic(settingsFile, { ...prev, clipsDir: path.join(DATA, 'clips'), bufferDir: path.join(DATA, 'buffer'), recordWhen: 'manual', notify: false });
  const ffmpeg = prev.ffmpegPath || 'ffmpeg';
  await makeSamples(ensureDir(path.join(DATA, 'clips')), SAMPLES, ffmpeg);

  const core = new Core({
    dataDir: DATA,
    uiDir: path.join(__dirname, '..', 'ui'),
    port: PORT,
    version: require('../package.json').version,
    platform: {
      openPath: (d) => console.log('open folder:', d),
      reveal: (f) => console.log('show in folder:', f),
      screenSize: () => ({ w: 2560, h: 1440 }),
      updater: fakeUpdater(),
    },
  });
  if (TOKEN) core.token = TOKEN;
  await core.start();
  // Never record from the dev server.
  core.recorder.start = () => core.log('warn', 'Recording is blocked in the dev server');
  core.updateSettings({ recordWhen: 'manual' });
  console.log(`data: ${DATA}`);
  console.log(`open: http://127.0.0.1:${core.port}/?t=${core.token}`);
  const stop = () => { core.shutdown(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
