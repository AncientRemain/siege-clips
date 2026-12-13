'use strict';
// Local HTTP server for the app window: the UI, a JSON API, clip streaming and live updates (SSE).
// Listens on 127.0.0.1 only; everything except the static UI needs the per-run token.
const fs = require('fs');
const path = require('path');
const http = require('http');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.mp4': 'video/mp4',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp',
};

function send(res, code, body, type = 'application/json; charset=utf-8') {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const parts = [];
    req.on('data', (d) => {
      size += d.length;
      if (size > 1e6) { reject(new Error('Body too large')); req.destroy(); return; }
      parts.push(d);
    });
    req.on('end', () => {
      if (!parts.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch { reject(new Error('Bad JSON')); }
    });
    req.on('error', reject);
  });
}

function sendFile(req, res, file, type) {
  let st;
  try { st = fs.statSync(file); } catch { return send(res, 404, { error: 'Not found' }); }
  const range = req.headers.range;
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m && m[1] ? Number(m[1]) : 0;
    let end = m && m[2] ? Number(m[2]) : st.size - 1;
    if (m && !m[1] && m[2]) { start = Math.max(0, st.size - Number(m[2])); end = st.size - 1; }
    if (start >= st.size || end < start) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
      return res.end();
    }
    end = Math.min(end, st.size - 1);
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    fs.createReadStream(file).pipe(res);
  }
}

function createServer({ uiDir, token, api, port = 0 }) {
  const clients = new Set();
  let address = null;

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const host = String(req.headers.host || '');
      if (address && host !== `127.0.0.1:${address.port}` && host !== `localhost:${address.port}`) return send(res, 403, { error: 'Bad host' });
      const p = url.pathname;

      if (p === '/' || p === '/index.html') return sendFile(req, res, path.join(uiDir, 'index.html'), MIME['.html']);
      if (p.startsWith('/ui/')) {
        const file = path.normalize(path.join(uiDir, p.slice(4)));
        if (!file.startsWith(uiDir)) return send(res, 403, { error: 'No' });
        return sendFile(req, res, file, MIME[path.extname(file)] || 'application/octet-stream');
      }

      const given = req.headers['x-token'] || url.searchParams.get('t');
      if (given !== token) return send(res, 401, { error: 'Missing token' });

      if (p === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        res.write('retry: 1500\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return undefined;
      }

      let m;
      if ((m = /^\/media\/([\w-]+)$/.exec(p))) {
        const file = api.clipFile(m[1]);
        return file ? sendFile(req, res, file, MIME['.mp4']) : send(res, 404, { error: 'No such clip' });
      }
      if ((m = /^\/opicon\/([a-z0-9-]{1,40})\.svg$/.exec(p))) {
        const file = api.operatorIcon ? await api.operatorIcon(m[1]) : null;
        if (!file) return send(res, 404, { error: 'No icon' });
        res.writeHead(200, { 'Content-Type': MIME['.svg'], 'Cache-Control': 'max-age=604800', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
        return res.end(fs.readFileSync(file));
      }
      // Siege's weapon and gadget pictures for the damage report, from stats.cc's image server.
      if ((m = /^\/gameasset\/([0-9A-F]{4,16}|question_mark)\.webp$/.exec(p))) {
        const file = api.gameAsset ? await api.gameAsset(m[1]) : null;
        if (!file) return send(res, 404, { error: 'No picture' });
        res.writeHead(200, { 'Content-Type': MIME['.webp'], 'Cache-Control': 'max-age=604800' });
        return res.end(fs.readFileSync(file));
      }
      if ((m = /^\/thumb\/([\w-]+)$/.exec(p))) {
        const file = api.thumbFile(m[1]);
        return file ? sendFile(req, res, file, MIME['.jpg']) : send(res, 404, { error: 'No thumbnail' });
      }

      const method = req.method;
      if (method !== 'GET' && method !== 'HEAD') {
        // Mutations only from our own page.
        const origin = req.headers.origin;
        if (origin && origin !== `http://127.0.0.1:${address.port}` && origin !== `http://localhost:${address.port}`) return send(res, 403, { error: 'Bad origin' });
      }
      const body = method === 'POST' || method === 'PUT' || method === 'PATCH' ? await readBody(req) : {};

      if (p === '/api/state' && method === 'GET') return send(res, 200, api.state());
      if (p === '/api/clips' && method === 'GET') return send(res, 200, api.clips());
      if ((m = /^\/api\/matches\/([\w-]{1,80})$/.exec(p)) && method === 'GET') {
        const data = api.matchData ? api.matchData(m[1]) : null;
        return data ? send(res, 200, data) : send(res, 404, { error: 'No such match' });
      }
      if (p === '/api/game-items' && method === 'GET') return send(res, 200, api.gameItems ? await api.gameItems() : { weapons: {}, gadgets: {} });
      if ((m = /^\/api\/clips\/([\w-]+)$/.exec(p))) {
        if (method === 'PATCH') return send(res, 200, api.updateClip(m[1], body) || { error: 'No such clip' });
        if (method === 'DELETE') return send(res, 200, { ok: await api.removeClip(m[1]) });
      }
      if ((m = /^\/api\/clips\/([\w-]+)\/reveal$/.exec(p)) && method === 'POST') return send(res, 200, { ok: api.reveal(m[1]) });
      if (p === '/api/export' && method === 'POST') return send(res, 200, api.startExport(body));
      if (p === '/api/settings' && method === 'GET') return send(res, 200, api.settings());
      if (p === '/api/settings' && method === 'PUT') return send(res, 200, api.updateSettings(body));
      if (p === '/api/clip-now' && method === 'POST') return send(res, 200, api.clipNow());
      if (p === '/api/recorder' && method === 'POST') return send(res, 200, api.recorder(body.action));
      if (p === '/api/pick-folder' && method === 'POST') return send(res, 200, await api.pickFolder(body.which));
      if (p === '/api/open-folder' && method === 'POST') return send(res, 200, { ok: api.openFolder(body.which) });
      if (p === '/api/statscc-restart' && method === 'POST') return send(res, 200, api.restartStatscc());
      if (p === '/api/update-check' && method === 'POST') return send(res, 200, await api.checkUpdate());
      if (p === '/api/update-install' && method === 'POST') return send(res, 200, api.installUpdate());
      if (p === '/api/update-page' && method === 'POST') return send(res, 200, { ok: api.openUpdatePage() });
      if (p === '/api/compat-report' && method === 'GET') return send(res, 200, api.compatText());
      return send(res, 404, { error: 'Not found' });
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
  });

  function broadcast(type, data) {
    const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of clients) { try { c.write(msg); } catch {} }
  }

  // Keeps SSE connections open through idle periods.
  setInterval(() => { for (const c of clients) { try { c.write(': ping\n\n'); } catch {} } }, 20000).unref();

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      address = server.address();
      resolve({ server, port: address.port, broadcast });
    });
  });
}

module.exports = { createServer };
