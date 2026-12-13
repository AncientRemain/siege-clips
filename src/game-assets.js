'use strict';
// Siege's weapon and gadget pictures and names, as stats.cc's damage report shows them: the list of
// the game's items from stats.cc's API (kept for a day) and the pictures from its image server
// (kept for good), so a clip's report works offline once its pictures have been seen.
const fs = require('fs');
const path = require('path');
const https = require('https');

const IMAGES = 'https://static.stats.cc/';
const ITEMS = 'https://api.stats.cc/siege/v2/config/objects';
const DAY = 24 * 60 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;

function fetchBytes(url, { accept, maxBytes, timeout = 10000 }) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout, headers: { Accept: accept, 'User-Agent': 'SiegeClips' } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const parts = [];
      let size = 0;
      res.on('data', (d) => {
        size += d.length;
        if (size > maxBytes) { req.destroy(new Error('Too big')); return; }
        parts.push(d);
      });
      res.on('end', () => resolve(Buffer.concat(parts)));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', reject);
  });
}

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

const failed = new Map(); // picture -> when it last failed
const pending = new Map(); // picture -> promise

// A picture by its name: an item picture's id in upper-case hex (as stats.cc writes them), or
// "question_mark", stats.cc's picture for an item it has none for. Resolves to the file on disk, or
// null when there is none.
async function gameAsset(dir, name) {
  if (!/^([0-9A-F]{4,16}|question_mark)$/.test(name)) return null;
  const file = path.join(dir, `${name}.webp`);
  if (fs.existsSync(file)) return file;
  const when = failed.get(name);
  if (when && Date.now() - when < RETRY_MS) return null;
  if (pending.has(name)) return pending.get(name);
  const job = (async () => {
    try {
      const url = name === 'question_mark' ? `${IMAGES}question_mark.webp` : `${IMAGES}siege/game-assets/${name}.webp`;
      const img = await fetchBytes(url, { accept: 'image/webp', maxBytes: 1024 * 1024 });
      if (img.length < 16 || img.toString('ascii', 0, 4) !== 'RIFF' || img.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Not a WebP picture');
      writeAtomic(file, img);
      return file;
    } catch {
      failed.set(name, Date.now());
      return null;
    } finally {
      pending.delete(name);
    }
  })();
  pending.set(name, job);
  return job;
}

// The game's weapons and gadgets by item id: { weapons: { id: { name, icon } }, gadgets: { ... } },
// where icon is the picture's name for gameAsset (a weapon's small picture, a gadget's kill feed one,
// the pictures stats.cc's damage report uses).
const hex = (n) => (Number.isSafeInteger(n) && n > 0 ? n.toString(16).toUpperCase() : null);
function trimItems(raw) {
  const out = { weapons: {}, gadgets: {} };
  for (const [id, w] of Object.entries((raw && raw.weapons) || {})) {
    if (w && typeof w === 'object') out.weapons[id] = { name: typeof w.name === 'string' ? w.name : null, icon: hex(w.small_icon) };
  }
  for (const [id, g] of Object.entries((raw && raw.gadgets) || {})) {
    if (g && typeof g === 'object') out.gadgets[id] = { name: typeof g.name === 'string' ? g.name : null, icon: hex(g.killfeed_icon) };
  }
  return out;
}

let items = null; // { at, data }
let itemsJob = null;
let itemsFailedAt = 0;
async function gameItems(dir) {
  const file = path.join(dir, 'items.json');
  if (!items) {
    try { items = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { items = null; }
  }
  if (items && Date.now() - items.at < DAY) return items.data;
  // After a failed fetch, the copy kept (or none) for a while rather than asking again each time.
  if (Date.now() - itemsFailedAt < RETRY_MS) return items ? items.data : { weapons: {}, gadgets: {} };
  if (!itemsJob) {
    itemsJob = (async () => {
      try {
        const raw = JSON.parse((await fetchBytes(ITEMS, { accept: 'application/json', maxBytes: 8 * 1024 * 1024 })).toString('utf8'));
        const data = trimItems(raw);
        if (!Object.keys(data.weapons).length) throw new Error('No weapons in the list');
        items = { at: Date.now(), data };
        writeAtomic(file, JSON.stringify(items));
      } catch {
        itemsFailedAt = Date.now();
      } finally {
        itemsJob = null;
      }
    })();
  }
  await itemsJob;
  return items ? items.data : { weapons: {}, gadgets: {} };
}

module.exports = { gameAsset, gameItems, trimItems };
