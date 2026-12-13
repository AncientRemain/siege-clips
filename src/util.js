'use strict';
// Small shared helpers: names, files, processes.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// "PRESIDENTIAL PLANE" -> "Presidential Plane", "JÄGER" -> "Jäger". Weapon names stay as they are.
function titleCase(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/(^|[\s\-'(/.])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
    .replace(/\bVs\b/g, 'vs')
    .replace(/\bAi\b/g, 'AI');
}

// Room names arrive as "2F\nMaster\nBedroom".
function cleanRoom(s) {
  return String(s || '').replace(/\s*\n\s*/g, ' ').trim();
}

// Game text sometimes arrives as UTF-8 bytes kept in the U+FF80-U+FFFF range; stats.cc turns it back
// into the letters it was, and so does this.
function fixText(s) {
  const text = String(s == null ? '' : s);
  if (!/[ﾀ-￿]/.test(text)) return text;
  const bytes = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp >= 0xff80 && cp <= 0xffff) bytes.push(cp - 0xff00);
    else bytes.push(...Buffer.from(ch, 'utf8'));
  }
  return Buffer.from(bytes).toString('utf8');
}

// A room as stats.cc's damage report shows it: "2F\nMaster Bedroom" when the first line is a floor
// (2F, B, B1, RF, EXT), else the name on one line.
const FLOOR = /^(EXT|RF|B\d?|\d+F)$/i;
function roomText(s) {
  const lines = fixText(s).split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  return lines.length > 1 && FLOOR.test(lines[0]) ? `${lines[0].toUpperCase()}\n${lines.slice(1).join(' ')}` : lines.join(' ');
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Writes JSON through a temp file so a crash never leaves half a file.
function writeJsonAtomic(file, data) {
  ensureDir(path.dirname(file));
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, file);
}

// The overlay sends weapon names in capitals ("FRAG GRENADE", "BOSG.12.2"). Plain words get
// normal case; model names with digits or no vowels ("ITA12L", "CSRX 300", "ACP") stay as they are.
function weaponName(raw) {
  if (!raw) return raw || null;
  return String(raw).trim().split(/\s+/).map((w) => (/^[A-Z]{4,}$/.test(w) && /[AEIOU]/.test(w) ? w[0] + w.slice(1).toLowerCase() : w)).join(' ');
}

// Moves a file, also across drives (rename fails with EXDEV there).
function moveFile(src, dst) {
  try {
    fs.renameSync(src, dst);
  } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    fs.copyFileSync(src, dst);
    fs.rmSync(src, { force: true });
  }
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

// Characters Windows does not allow in file names.
function safeName(s) {
  return String(s || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

// Local "2026-12-11 21-03-15" for file names.
function stamp(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}-${pad2(d.getMinutes())}-${pad2(d.getSeconds())}`;
}

// The FFmpeg to run: the one set in Settings, else the one installed with Siege Clips, else the one
// on PATH.
let bundled;
function ffmpegExe(s) {
  if (s && s.ffmpegPath) return s.ffmpegPath;
  if (bundled === undefined) {
    const f = process.resourcesPath ? path.join(process.resourcesPath, 'ffmpeg', 'ffmpeg.exe') : null;
    bundled = f && fs.existsSync(f) ? f : null;
  }
  return bundled || 'ffmpeg';
}

// Below-normal priority: the game's threads always go first when the CPU is busy.
function lowerPriority(pid) {
  try { os.setPriority(pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
}

// Runs a program and collects its output. Rejects on a non-zero exit with the last stderr lines.
// lowPriority: runs it below normal priority (FFmpeg work while the game may be running).
function run(cmd, args, { onStdout, timeoutMs, lowPriority } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true });
    if (lowPriority && p.pid) lowerPriority(p.pid);
    let out = '';
    let err = '';
    let timer = null;
    if (timeoutMs) timer = setTimeout(() => { try { p.kill(); } catch {} }, timeoutMs);
    p.stdout.on('data', (d) => {
      out += d;
      if (onStdout) onStdout(String(d));
      if (out.length > 1e6) out = out.slice(-5e5);
    });
    p.stderr.on('data', (d) => {
      err += d;
      if (err.length > 2e5) err = err.slice(-1e5);
    });
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ out, err });
      else reject(new Error(`${path.basename(cmd)} exited with ${code}: ${err.trim().split(/\r?\n/).slice(-4).join(' | ')}`));
    });
  });
}

// Lists running process names (lower case) with one tasklist call.
async function runningProcesses() {
  try {
    const { out } = await run('tasklist', ['/FO', 'CSV', '/NH'], { timeoutMs: 8000 });
    const names = new Set();
    for (const line of out.split(/\r?\n/)) {
      const m = line.match(/^"([^"]+)"/);
      if (m) names.add(m[1].toLowerCase());
    }
    return names;
  } catch {
    return null;
  }
}

function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const m = Math.floor(sec / 60);
  return `${m}:${pad2(sec % 60)}`;
}

// What a clip's saved hits hold (the clip's hitsV): 1 = zone, damage and health left; 2 = also the
// health before, both players' rooms, their distance and height, and your weapon; 3 = every hit of
// the round with its time and source, the round's players (with their guns), its deaths and its
// clock, all that stats.cc's damage report uses. Older clips are brought up to date from the
// stats.cc logs while those still have their round (src/backfill.js).
const HIT_DETAILS = 3;

module.exports = {
  sleep, titleCase, cleanRoom, fixText, roomText, ensureDir, writeJsonAtomic, readJson, moveFile, weaponName, safeName, stamp, run, runningProcesses, fmtDuration, pad2,
  lowerPriority, ffmpegExe, HIT_DETAILS,
};
