'use strict';
// Operator icons, the same pictures stats.cc shows. Fetched once from stats.cc's image server and kept
// on disk, so the library works offline after that.
const fs = require('fs');
const path = require('path');
const https = require('https');

const SOURCE = 'https://static.stats.cc/siege/operators/';
const MAX_BYTES = 400 * 1024;
const RETRY_MS = 10 * 60 * 1000;

const failed = new Map(); // slug -> when it last failed
const pending = new Map(); // slug -> promise

function fetchSvg(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 8000, headers: { Accept: 'image/svg+xml' } }, (res) => {
      if (res.statusCode !== 200 || !/svg/i.test(String(res.headers['content-type'] || ''))) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const parts = [];
      let size = 0;
      res.on('data', (d) => {
        size += d.length;
        if (size > MAX_BYTES) { req.destroy(new Error('Too big')); return; }
        parts.push(d);
      });
      res.on('end', () => resolve(Buffer.concat(parts)));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', reject);
  });
}

// Resolves to the icon's file on disk, or null when there is none.
async function operatorIcon(dir, slug) {
  if (!/^[a-z0-9-]{1,40}$/.test(slug)) return null;
  const file = path.join(dir, `${slug}.svg`);
  if (fs.existsSync(file)) return file;
  const when = failed.get(slug);
  if (when && Date.now() - when < RETRY_MS) return null;
  if (pending.has(slug)) return pending.get(slug);
  const job = (async () => {
    try {
      const svg = await fetchSvg(`${SOURCE}${slug}.svg`);
      if (!/<svg[\s>]/i.test(svg.toString('utf8', 0, Math.min(svg.length, 2000)))) throw new Error('Not an SVG');
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, svg);
      fs.renameSync(tmp, file);
      return file;
    } catch {
      failed.set(slug, Date.now());
      return null;
    } finally {
      pending.delete(slug);
    }
  })();
  pending.set(slug, job);
  return job;
}

module.exports = { operatorIcon };
