'use strict';
// Hit details for clips saved before they were kept (where each hit landed, the enemy health for
// the health counter). The stats.cc overlay's logs keep about a week of games, so a clip from that
// week gets them from there: the logs around the day it was recorded are replayed through a match
// tracker, and the clip's round is found by its kills (same victims, at the same time). The logs
// are only read.
const fs = require('fs');
const path = require('path');
const { MatchTracker, deathList } = require('./match-tracker');
const { parseLine } = require('./overlay-feed');
const { HIT_DETAILS } = require('./util');

const DAY = 86400000;
// Event types the tracker does not use: skipped before parsing, they are most of the log.
const SKIP = /"type":"(player_ping_updated|player_score_changed|player_stats_changed|player_observation_tool_changed|chat_message)"/;

// Clips with kills to find their round by whose hits are missing or hold less than the app keeps
// now (hitsV, see util.js). Each clip is looked up once for each version (hitsLook; hitsChecked
// was the first). An export keeps the hits it was made with: its times may be retimed or sped up.
function needsHits(c) {
  if (!Array.isArray(c.kills) || !c.kills.length || !Number.isFinite(c.recordedAt)) return false;
  const have = Array.isArray(c.hits) ? c.hitsV || 1 : 0;
  const looked = c.hitsLook || (c.hitsChecked ? 1 : 0);
  if (have >= HIT_DETAILS || looked >= HIT_DETAILS) return false;
  if (have && c.kind !== 'auto' && c.kind !== 'manual') return false;
  return true;
}

// overlayed-<UTC date>.log files in every overlayed app folder (or the one set in the settings).
function logFiles(override) {
  const dirs = [];
  if (override) dirs.push(override);
  else {
    const apps = path.join(process.env.APPDATA || '', 'overlayed', 'apps');
    let names = [];
    try { names = fs.readdirSync(apps); } catch {}
    for (const n of names) dirs.push(path.join(apps, n, 'logs'));
  }
  const out = [];
  for (const dir of dirs) {
    let files = [];
    try { files = fs.readdirSync(dir); } catch { continue; }
    for (const f of files) {
      const m = /^overlayed-(\d{4}-\d{2}-\d{2})\.log$/.exec(f);
      if (m) out.push({ date: m[1], file: path.join(dir, f) });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

// Every finished round in the given log texts (in order): its kills and hits, with their times.
function roundsIn(texts) {
  const tracker = new MatchTracker();
  const rounds = [];
  tracker.on('round-ended', () => { if (tracker.round) rounds.push(tracker.round); });
  for (const text of texts) {
    for (const line of text.split('\n')) {
      if (SKIP.test(line)) continue;
      const ev = parseLine(line);
      if (!ev) continue;
      try { tracker.handle(ev, false); } catch {}
    }
  }
  return rounds;
}

const isKillMarker = (m) => m.type === 'kill' || m.type === 'headshot';

// The clip's kills with their time in the clip (older clips keep it only on the kill markers).
function clipKills(c) {
  const marks = (c.markers || []).filter(isKillMarker);
  return (c.kills || []).map((k, i) => ({ k, at: k.at != null ? k.at : marks[i] ? marks[i].at : null })).filter((x) => x.at != null);
}

// The round a clip came from. Its first part starts at recordedAt, so its first kill is at
// recordedAt + its time in the clip; failing that (a clip that starts on something else), the round
// in the next minutes with all of the clip's victims.
function findRound(c, rounds) {
  const ks = clipKills(c);
  if (!ks.length) return null;
  const first = ks[0];
  const t0 = c.recordedAt + first.at * 1000;
  let best = null;
  for (const r of rounds) {
    for (const k of r.kills) {
      if (first.k.victim && k.victim !== first.k.victim) continue;
      const d = Math.abs(k.t - t0);
      if (d <= 3000 && (!best || d < best.d)) best = { r, d };
    }
  }
  if (best) return best.r;
  const names = ks.map((x) => x.k.victim).filter(Boolean);
  if (names.length !== ks.length) return null;
  return rounds.find((r) => r.kills.length && r.kills[0].t >= c.recordedAt - 5000 && r.kills[0].t <= c.recordedAt + 15 * 60000
    && names.every((n) => r.kills.some((k) => k.victim === n))) || null;
}

// The clip's hits and kills from its round, with the round's players, deaths and clock for the damage
// report. Times in the clip come from the kills, whose times are known both in the clip and in the
// game. Between two kills the clip may have a cut: a hit then
// belongs to the part around the kill before (it ends postRoll seconds after that kill) or the one
// around the kill after, and a hit in the cut-out time goes on the cut, as the clipper places them.
function hitsFrom(c, r, { postRoll = 3 } = {}) {
  const pairs = [];
  const used = new Set();
  for (const x of clipKills(c)) {
    const rk = r.kills.find((k) => !used.has(k) && (!x.k.victim || k.victim === x.k.victim));
    if (!rk) continue;
    used.add(rk);
    pairs.push({ x, rk, off: rk.t - x.at * 1000 });
  }
  if (!pairs.length) return null;
  pairs.sort((a, b) => a.rk.t - b.rk.t);
  const clipTime = (t) => {
    for (let i = 0; i < pairs.length - 1; i++) {
      const a = pairs[i];
      const b = pairs[i + 1];
      if (t <= a.rk.t) break;
      if (t > b.rk.t) continue;
      const atA = (t - a.off) / 1000;
      const atB = (t - b.off) / 1000;
      if (atA <= atB + 0.25) return atA; // no cut between these kills
      const cut = Math.min(b.x.at, a.x.at + postRoll);
      if (atA <= cut) return atA;
      if (atB >= cut) return atB;
      return cut;
    }
    const p = t <= pairs[0].rk.t ? pairs[0] : pairs[pairs.length - 1];
    return (t - p.off) / 1000;
  };
  const hits = (r.hits || []).map((hit) => ({ ...hit, at: Math.round(clipTime(hit.t) * 100) / 100 }));
  hits.sort((a, b) => a.at - b.at || a.t - b.t);
  const kills = c.kills.map((k) => {
    const p = pairs.find((pp) => pp.x.k === k);
    if (!p) return k;
    const rk = p.rk;
    return {
      ...k,
      at: k.at != null ? k.at : p.x.at,
      hitZone: k.hitZone || rk.hitZone || null,
      hits: k.hits || rk.hits || null,
      damageType: k.damageType || rk.damageType || null,
      kind: k.kind || rk.kind || null,
    };
  });
  return {
    hits,
    kills,
    players: r.players || null,
    deaths: deathList(r),
    round: { actionAt: r.actionAt != null ? r.actionAt : null, plantAt: r.plantAt != null ? r.plantAt : null },
  };
}

const utcDate = (ms) => new Date(ms).toISOString().slice(0, 10);

// Finds hit details for the given clips. Returns { found: [{id, hits, kills}], missed: [ids] }:
// missed are clips whose day's logs were read without finding them (or are gone), so they are not
// looked for again; clips are left out of both when no overlay logs were found at all.
async function fillHits(clips, { logDir = '', postRoll = 3, readFile = (f) => fs.promises.readFile(f, 'utf8'), files = null } = {}) {
  const logs = files || logFiles(logDir);
  const found = [];
  const missed = [];
  if (!logs.length) return { found, missed };
  // Clips by day; each day reads its log with the day before (a match that began before midnight UTC).
  const byDay = new Map();
  for (const c of clips) {
    const d = utcDate(c.recordedAt);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(c);
  }
  for (const [day, list] of byDay) {
    const prev = utcDate(Date.parse(day) - DAY);
    const next = utcDate(Date.parse(day) + DAY);
    const use = logs.filter((l) => l.date === prev || l.date === day || l.date === next);
    if (!use.some((l) => l.date === day || l.date === next)) { for (const c of list) missed.push(c.id); continue; }
    const texts = [];
    for (const l of use) { try { texts.push(await readFile(l.file)); } catch {} }
    await new Promise((r) => setImmediate(r));
    const rounds = roundsIn(texts);
    for (const c of list) {
      const r = findRound(c, rounds);
      const got = r && hitsFrom(c, r, { postRoll });
      if (got) found.push({ id: c.id, ...got });
      else missed.push(c.id);
    }
  }
  return { found, missed };
}

// Clips whose match's rounds are not kept yet (the match files began in 1.5.1): looked up once.
const needsRounds = (c, hasMatch) => !!(c.match && c.match.id) && Number.isFinite(c.recordedAt) && !c.roundsLook && !hasMatch(c.match.id);

// Every round of the given clips' matches, from the logs of the days around them. Returns a Map of
// match id -> { match, rounds }, or null when there are no overlay logs at all.
async function fillMatches(clips, { logDir = '', readFile = (f) => fs.promises.readFile(f, 'utf8'), files = null } = {}) {
  const logs = files || logFiles(logDir);
  if (!logs.length) return null;
  const wanted = new Set(clips.map((c) => c.match.id));
  const days = new Set();
  for (const c of clips) {
    const d = utcDate(c.recordedAt);
    for (const x of [utcDate(Date.parse(d) - DAY), d, utcDate(Date.parse(d) + DAY)]) days.add(x);
  }
  const found = new Map();
  const tracker = new MatchTracker();
  tracker.on('round-data', ({ match, round }) => {
    if (!wanted.has(match.id)) return;
    if (!found.has(match.id)) found.set(match.id, { match, rounds: new Map() });
    found.get(match.id).rounds.set(round.no, round);
  });
  for (const l of logs.filter((x) => days.has(x.date))) {
    let text = '';
    try { text = await readFile(l.file); } catch { continue; }
    for (const line of text.split('\n')) {
      if (SKIP.test(line)) continue;
      const ev = parseLine(line);
      if (!ev) continue;
      try { tracker.handle(ev, false); } catch {}
    }
    await new Promise((r) => setImmediate(r));
  }
  const out = new Map();
  for (const [id, m] of found) out.set(id, { match: m.match, rounds: [...m.rounds.values()].sort((a, b) => a.no - b.no) });
  return out;
}

module.exports = { fillHits, needsHits, findRound, hitsFrom, roundsIn, logFiles, fillMatches, needsRounds };
