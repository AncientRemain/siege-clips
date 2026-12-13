'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Library } = require('../src/library');
const { Core } = require('../src/core');
const { Settings } = require('../src/settings');
const { findRound, hitsFrom, fillHits, needsHits, fillMatches, needsRounds } = require('../src/backfill');
const { retimeKills, retimeHits } = require('../src/exporter');

const GB = 1024 ** 3;

// A library in a temp folder with clips of the given sizes (the records say how big; the files are tiny).
function makeLibrary(sizes, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-storage-'));
  const lib = new Library(dir);
  sizes.forEach((size, i) => {
    const file = path.join(dir, `clip${i}.mp4`);
    fs.writeFileSync(file, 'x');
    const thumb = lib.thumbPath(`c${i}`);
    fs.writeFileSync(thumb, 'x');
    lib.clips.push({ id: `c${i}`, file, thumb, size, createdAt: 1000 + i, ...(extra[i] || {}) });
  });
  return { dir, lib };
}

test('settings take a storage limit in GB, 0 for none', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-test-'));
  try {
    const st = new Settings(path.join(dir, 'settings.json'));
    assert.equal(st.get().storageLimitGB, 0);
    assert.equal(st.update({ storageLimitGB: 50 }).after.storageLimitGB, 50);
    assert.equal(st.update({ storageLimitGB: -3 }).after.storageLimitGB, 0);
    assert.equal(st.update({ storageLimitGB: 'x' }).after.storageLimitGB, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the oldest clips go first, never favorites or the clip just saved', () => {
  const { dir, lib } = makeLibrary([GB, GB, GB, GB, GB], { 1: { favorite: true } });
  try {
    assert.deepEqual(lib.usage(), { bytes: 5 * GB, count: 5 });
    assert.deepEqual(lib.overLimit(0).map((c) => c.id), []);
    assert.deepEqual(lib.overLimit(10 * GB).map((c) => c.id), []);
    // 5 GB in 3 GB: two must go; c1 is a favorite, so c0 and c2.
    assert.deepEqual(lib.overLimit(3 * GB).map((c) => c.id), ['c0', 'c2']);
    // Keeping c0 (just saved) takes the next oldest instead.
    assert.deepEqual(lib.overLimit(3 * GB, new Set(['c0'])).map((c) => c.id), ['c2', 'c3']);
    // Only favorites and the kept clip left: stops there, over the limit.
    assert.deepEqual(lib.overLimit(1, new Set(['c4'])).map((c) => c.id), ['c0', 'c2', 'c3']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the storage limit deletes the oldest clips and only library files', async () => {
  const { dir, lib } = makeLibrary([GB, GB, GB, GB]);
  const other = path.join(dir, 'my recording.mp4');
  fs.writeFileSync(other, 'not a clip');
  const logs = [];
  const core = { s: () => ({ storageLimitGB: 2 }), exporter: { jobs: new Map() }, library: lib, log: (k, t) => logs.push(t) };
  try {
    await Core.prototype.enforceStorageLimit.call(core, 'c0');
    assert.deepEqual(lib.clips.map((c) => c.id), ['c0', 'c3']);
    assert.ok(!fs.existsSync(path.join(dir, 'clip1.mp4')) && !fs.existsSync(path.join(dir, 'clip2.mp4')));
    assert.ok(!fs.existsSync(lib.thumbPath('c1')));
    assert.ok(fs.existsSync(path.join(dir, 'clip0.mp4')) && fs.existsSync(path.join(dir, 'clip3.mp4')));
    assert.ok(fs.existsSync(other), 'files that are not clips stay');
    assert.match(logs[0], /deleted the 2 oldest clips/);
    // No limit: nothing happens.
    core.s = () => ({ storageLimitGB: 0 });
    await Core.prototype.enforceStorageLimit.call(core);
    assert.equal(lib.clips.length, 2);
  } finally {
    lib.flush();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('clips an export is reading are not deleted', async () => {
  const { dir, lib } = makeLibrary([GB, GB, GB]);
  const core = {
    s: () => ({ storageLimitGB: 1 }),
    exporter: { jobs: new Map([['j', { state: 'running', items: [{ clip: { id: 'c0' } }] }]]) },
    library: lib,
    log: () => {},
  };
  try {
    await Core.prototype.enforceStorageLimit.call(core, 'c2');
    assert.deepEqual(lib.clips.map((c) => c.id), ['c0', 'c2']);
  } finally {
    lib.flush();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// A round as the match tracker leaves it: kills and hits with wall-clock times.
function round() {
  return {
    kills: [
      { t: 100000, victim: 'A', hitZone: 'neck', hits: 2, damageType: 'bullet', kind: 'gun' },
      { t: 130000, victim: 'B', hitZone: 'head', hits: 1, damageType: 'bullet', kind: 'gun' },
    ],
    hits: [
      { t: 99000, to: 1, byMe: true, toMe: false, zone: 'upper_torso', amount: 30, hp: 70 },
      { t: 100000, to: 1, byMe: true, toMe: false, zone: 'neck', amount: 70, hp: 0, state: 'dead' },
      { t: 112000, to: 2, byMe: false, toMe: true, zone: 'left_calf', amount: 20, hp: 80 }, // in the cut-out time: on the cut
      { t: 102000, to: 1, byMe: true, toMe: false, zone: 'head', amount: 0, hp: 0 }, // 2 s after A: still in A's part
      { t: 127000, to: 2, byMe: true, toMe: false, zone: 'right_hand', amount: 20, hp: 80 }, // 3 s before B: in B's part
      { t: 130000, to: 2, byMe: true, toMe: false, zone: 'head', amount: 100, hp: 0, state: 'dead' },
      { t: 60000, to: 2, byMe: true, toMe: false, zone: 'head', amount: 5, hp: 95 }, // long before the clip
    ],
  };
}
// An older clip of that round: two parts, 92-103 s and 125-133 s, joined (the part between cut out).
const oldClip = () => ({
  id: 'x', recordedAt: 92000, duration: 19,
  kills: [{ victim: 'A', headshot: false }, { victim: 'B', headshot: true }],
  markers: [{ at: 8, type: 'kill' }, { at: 16, type: 'headshot' }],
});

test('an older clip finds its round by its kills', () => {
  const other = { kills: [{ t: 100000, victim: 'Z' }], hits: [] };
  assert.equal(findRound(oldClip(), [other, round()]).kills[0].victim, 'A');
  assert.equal(findRound({ ...oldClip(), recordedAt: 50000 }, [other]), null);
  // A clip that starts on something else still finds the round with all its victims.
  const r = round();
  assert.equal(findRound({ ...oldClip(), recordedAt: 85000 }, [r]), r);
});

test('hits get the clip time of the kill nearest to them', () => {
  const got = hitsFrom(oldClip(), round());
  assert.deepEqual(got.hits.map((x) => [x.zone, x.at]), [
    ['head', -32], ['upper_torso', 7], ['neck', 8], ['head', 10], ['left_calf', 11], ['right_hand', 13], ['head', 16],
  ], 'the whole round, also long before the clip');
  assert.ok(got.hits.every((x) => Number.isFinite(x.t)), 'each hit keeps its game time');
  assert.deepEqual(got.kills.map((k) => [k.victim, k.at, k.hitZone, k.hits]), [['A', 8, 'neck', 2], ['B', 16, 'head', 1]]);
});

test('older clips are filled in from the overlay logs of their day', async () => {
  const line = (ev) => `[2026-12-12 00:00:00.000] [info] [SetupPipeServer] ${JSON.stringify({ game: 'siege', ...ev })}`;
  const t0 = Date.parse('2026-12-12T06:00:00Z');
  const p = (id, name, team, isLocal) => ({ type: 'player_joined', creationTime: t0, content: { playerId: id, username: name, team, isLocalPlayer: isLocal, isEnemy: team !== 0 } });
  const log = [
    line({ type: 'match_started', creationTime: t0, content: { isRoundBased: true } }),
    line(p(1, 'Me', 0, true)), line(p(2, 'Foe', 1, false)),
    line({ type: 'phase_changed', creationTime: t0 + 1000, content: { phase: 'action' } }),
    line({ type: 'player_died', creationTime: t0 + 20000, content: { playerId: 2, instigatorPlayerId: 1, headshot: true } }),
    line({ type: 'round_ended', creationTime: t0 + 30000, content: { roundData: { index: 0 }, damageEvents: [
      { instigatorPlayerId: 1, receiverPlayerId: 2, damageAmount: 100, remainingHealth: 0, preDamageHealth: 100, maxHealth: 100, healthState: 'dead', damageHitZone: 'head', damageTime: t0 + 20000, damageType: 'bullet', damageTeamType: 'enemy',
        damageSourceLocation: { x: 0, y: 0, z: 3, roomName: { value: '2F\nPiano Room' } }, damageHitLocation: { x: 3, y: 4, z: 0, roomName: { value: '1F\nKitchen' } }, damageItemId: 77 },
    ] } }),
  ].join('\n');
  const clip = { id: 'k', kind: 'auto', recordedAt: t0 + 12000, duration: 11, kills: [{ victim: 'Foe', headshot: true }], markers: [{ at: 8, type: 'headshot' }] };
  assert.ok(needsHits(clip));
  assert.ok(!needsHits({ ...clip, hits: [], hitsV: 3 }), 'clips saved now have every hit detail');
  assert.ok(needsHits({ ...clip, hits: [] }), 'clips with fewer hit details are looked up again');
  assert.ok(!needsHits({ ...clip, kind: 'export', hits: [] }), 'an export keeps the hits it was made with');
  assert.ok(!needsHits({ ...clip, hitsLook: 3 }), 'looked up once for these details');
  assert.ok(needsHits({ ...clip, hits: [], hitsV: 2, hitsLook: 2 }), 'clips from before the round details are looked up again');
  assert.ok(needsHits({ ...clip, hitsChecked: true }), 'looked up only for the first details');
  const files = [{ date: '2026-12-12', file: 'a.log' }];
  const out = await fillHits([clip], { files, readFile: async () => log });
  assert.deepEqual(out.missed, []);
  assert.equal(out.found.length, 1);
  assert.deepEqual(out.found[0].hits.map((x) => [x.zone, x.at, x.byMe]), [['head', 8, true]]);
  const hit = out.found[0].hits[0];
  assert.deepEqual([hit.pre, hit.fromRoom, hit.room, hit.dist, hit.elev, hit.item, hit.tt], [100, '2F\nPiano Room', '1F\nKitchen', 5.83, 'above', '77', 'enemy']);
  assert.equal(hit.t, t0 + 20000);
  assert.equal(out.found[0].kills[0].hitZone, 'head');
  // The round's clock, deaths and players for the damage report.
  assert.deepEqual(out.found[0].round, { actionAt: t0 + 1000, plantAt: null });
  assert.deepEqual(out.found[0].deaths, [{ t: t0 + 20000, victim: 2, killer: 1, hs: true }]);
  assert.deepEqual(out.found[0].players.map((p) => [p.id, p.name, p.enemy, p.me]), [[1, 'Me', false, true], [2, 'Foe', true, false]]);
  // A day without logs is given up on; no logs at all leaves the clip for later.
  const gone = await fillHits([{ ...clip, recordedAt: Date.parse('2026-11-01T06:00:00Z') }], { files, readFile: async () => log });
  assert.deepEqual(gone, { found: [], missed: ['k'] });
  assert.deepEqual(await fillHits([clip], { files: [] }), { found: [], missed: [] });
});

test('a one-clip export keeps its kills and hits at the trimmed time', () => {
  const it = { in: 10, out: 30 };
  assert.deepEqual(retimeKills([{ at: 5 }, { at: 12 }, { at: 40 }, { victim: 'old' }], it, 1), [{ at: 2 }, { victim: 'old' }]);
  assert.deepEqual(retimeHits([{ at: -8 }, { at: 0 }, { at: 20 }, { at: 31 }], it, 2).map((x) => x.at), [-9, -5, 5, 10.5]);
});

test('each match keeps its rounds, found again in the logs for older clips', async () => {
  const line = (ev) => `[2026-12-12 00:00:00.000] [info] [SetupPipeServer] ${JSON.stringify({ game: 'siege', ...ev })}`;
  const t0 = Date.parse('2026-12-12T06:00:00Z');
  const p = (id, name, team, isLocal) => ({ type: 'player_joined', creationTime: t0, content: { playerId: id, username: name, team, isLocalPlayer: isLocal, isEnemy: team !== 0 } });
  const hit = (from, to, t, hp, type = 'bullet', extra = {}) => ({ instigatorPlayerId: from, receiverPlayerId: to, damageAmount: 40, remainingHealth: hp, preDamageHealth: hp + 40, maxHealth: 100, healthState: hp ? 'wounded' : 'dead', damageHitZone: 'upper_torso', damageTime: t, damageType: type, damageTeamType: 'enemy', ...extra });
  const roundEnd = (i, t, dmg, players) => line({ type: 'round_ended', creationTime: t, content: { roundData: { index: i }, damageEvents: dmg, players } });
  const log = [
    line({ type: 'match_started', creationTime: t0, content: { matchId: 'm-1', isRoundBased: true, map: { name: { value: 'CLUBHOUSE' } } } }),
    line(p(1, 'Me', 0, true)), line(p(2, 'Mate', 0, false)), line(p(3, 'Foe', 1, false)),
    line({ type: 'phase_changed', creationTime: t0 + 1000, content: { phase: 'action' } }),
    // A gadget's damage keeps where it went off; a hit between two others is kept too.
    roundEnd(0, t0 + 60000, [hit(1, 3, t0 + 5000, 60), hit(3, 2, t0 + 6000, 60, 'explosive', { damageSourceLocation: { x: 1.234, y: 2, z: 3 } })],
      [{ playerId: 1, finalLifeState: 'alive' }, { playerId: 2, finalLifeState: 'alive' }, { playerId: 3, finalLifeState: 'alive' }]),
    line({ type: 'phase_changed', creationTime: t0 + 70000, content: { phase: 'action' } }),
    line({ type: 'player_died', creationTime: t0 + 80000, content: { playerId: 3, instigatorPlayerId: 2, headshot: false } }),
    roundEnd(1, t0 + 90000, [hit(2, 3, t0 + 80000, 0)], [{ playerId: 1, finalLifeState: 'alive' }, { playerId: 3, finalLifeState: 'dead' }]),
  ].join('\n');
  const files = [{ date: '2026-12-12', file: 'a.log' }];
  const clip = { id: 'c', recordedAt: t0 + 4000, match: { id: 'm-1' } };
  const found = await fillMatches([clip], { files, readFile: async () => log });
  const m = found.get('m-1');
  assert.deepEqual(m.rounds.map((r) => [r.no, r.hits.length, r.deaths.length]), [[1, 2, 0], [2, 1, 1]]);
  assert.deepEqual(m.rounds[0].hits[1].sp, [1.23, 2, 3], 'where the gadget went off');
  assert.equal(m.rounds[0].hits[1].from, 3);
  assert.deepEqual(m.rounds[1].players.map((x) => [x.id, x.alive]), [[1, true], [3, false]]);
  assert.equal(m.rounds[0].actionAt, t0 + 1000);
  assert.equal(m.match.map, 'Clubhouse');
  assert.equal(await fillMatches([clip], { files: [] }), null, 'no logs at all');
  assert.ok(needsRounds(clip, () => false));
  assert.ok(!needsRounds(clip, () => true), 'the match is kept already');
  assert.ok(!needsRounds({ ...clip, roundsLook: 1 }, () => false), 'looked up once');

  // The library keeps the rounds in the match's file; rounds found again replace theirs.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-matches-'));
  try {
    const lib = new Library(dir);
    lib.saveMatch(m.match, [m.rounds[1]]);
    lib.saveMatch(m.match, m.rounds);
    const kept = lib.readMatch('m-1');
    assert.deepEqual(kept.rounds.map((r) => r.no), [1, 2]);
    assert.equal(kept.map, 'Clubhouse');
    assert.deepEqual(lib.readMatch('../m-1'), lib.readMatch('m-1'), 'odd characters cannot leave the folder');
    // A match no clip belongs to goes after a day; one a clip belongs to stays.
    lib.saveMatch({ id: 'm-2' }, [m.rounds[0]]);
    const old = Date.now() / 1000 - 2 * 86400;
    for (const id of ['m-1', 'm-2']) fs.utimesSync(lib.matchFile(id), old, old);
    lib.clips.push({ id: 'c', file: path.join(dir, 'c.mp4'), match: { id: 'm-1' } });
    assert.equal(lib.pruneMatches(), 1);
    assert.ok(lib.hasMatch('m-1') && !lib.hasMatch('m-2'));
    lib.flush();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
