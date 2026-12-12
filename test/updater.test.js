'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { Updater, cmpVersions, badInfo } = require('../src/updater');
const { seal, publicKeyOf, openSigned } = require('../src/trust');

const { privateKey } = crypto.generateKeyPairSync('ed25519');
const PUB = publicKeyOf(privateKey);
const BLOB = crypto.randomBytes(1200000); // stands in for an installer
const SHA = crypto.createHash('sha256').update(BLOB).digest('hex');

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'sc-upd-')); }

// A feed server: /update.json and the installer next to it.
async function server({ info, body = BLOB, signWith = privateKey, status = 200 }) {
  const srv = http.createServer((req, res) => {
    if (req.url === '/update.json') {
      if (status !== 200) { res.writeHead(status); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(seal(info, signWith)));
    } else if (info && req.url === `/${info.file}`) {
      res.writeHead(200, { 'Content-Length': body.length });
      res.end(body);
    } else { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}/update.json`, close: () => new Promise((r) => srv.close(r)) };
}

function info(version = '1.4.0', extra = {}) {
  return { version, file: `Siege-Clips-Setup-${version}.exe`, size: BLOB.length, sha256: SHA, date: '2026-12-12T00:00:00Z', notes: 'Fixes.', ...extra };
}

function make(feedUrl, opts = {}) {
  const dir = tmp();
  const spawned = [];
  let quit = 0;
  const u = new Updater({
    version: '1.3.0', dir, installDir: 'C:\\Apps\\Siege Clips', stateFile: path.join(dir, 'state.json'),
    publicKey: PUB, feedUrl, getMode: () => opts.mode || 'auto', canInstall: opts.canInstall || (() => 'Siege is running'),
    spawnImpl: (file, args, o) => { spawned.push({ file, args, o }); return { unref() {} }; },
    quit: () => { quit++; },
    ...opts.extra,
  });
  return { u, dir, spawned, quits: () => quit };
}

const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 20)); } };

test('versions compare by number', () => {
  assert.strictEqual(cmpVersions('1.3.0', '1.3.0'), 0);
  assert.strictEqual(cmpVersions('1.10.0', '1.9.9'), 1);
  assert.strictEqual(cmpVersions('1.2.9', '1.3.0'), -1);
  assert.strictEqual(cmpVersions('2.0', '1.99.99'), 1);
});

test('the update notice must name a matching installer', () => {
  assert.strictEqual(badInfo(info()), null);
  assert.ok(badInfo(info('1.4.0', { file: 'Siege-Clips-Setup-1.5.0.exe' })));
  assert.ok(badInfo(info('1.4.0', { file: '../evil.exe' })));
  assert.ok(badInfo(info('1.4.0', { sha256: 'abc' })));
  assert.ok(badInfo(info('1.4.0', { size: 10 })));
  assert.ok(badInfo({ ...info(), version: 'x' }));
});

test('an older or equal release means up to date; nothing released yet is fine', async () => {
  const s = await server({ info: info('1.3.0') });
  const { u } = make(s.url);
  const st = await u.check({ manual: true });
  assert.strictEqual(st.state, 'current');
  await s.close();
  const s404 = await server({ info: null, status: 404 });
  const b = make(s404.url).u;
  assert.strictEqual((await b.check({ manual: true })).state, 'current');
  await s404.close();
});

test('a newer release is downloaded, checked, then waits until nothing is in the way', async () => {
  const s = await server({ info: info() });
  let blocker = 'Siege is running';
  const { u, dir, spawned, quits } = make(s.url, { canInstall: () => blocker });
  const states = [];
  u.on('status', (x) => states.push(x.state));
  await u.check();
  await until(() => u.state === 'ready');
  assert.ok(states.includes('downloading'));
  const file = path.join(dir, 'Siege-Clips-Setup-1.4.0.exe');
  assert.ok(fs.readFileSync(file).equals(BLOB));
  assert.strictEqual(u.status().waitingFor, 'Siege is running');
  assert.strictEqual(spawned.length, 0);

  blocker = null;
  assert.ok(u.maybeInstall());
  assert.strictEqual(spawned.length, 1);
  const { args, o } = spawned[0];
  assert.strictEqual(spawned[0].file, file);
  assert.deepStrictEqual(args.slice(0, 4), ['--quiet', '--update', '--dir', 'C:\\Apps\\Siege Clips']);
  assert.ok(args.includes('--relaunch') && !args.includes('--show'));
  assert.strictEqual(args[args.indexOf('--wait-pid') + 1], String(process.pid));
  assert.strictEqual(o.cwd, dir, 'not started in the install folder');
  assert.ok(o.detached);
  await until(() => quits() === 1);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.strictEqual(saved.pending.version, '1.4.0');
  assert.strictEqual(saved.pending.from, '1.3.0');
  await s.close();
});

test('a download that does not match the signed checksum is thrown away', async () => {
  const bad = Buffer.from(BLOB);
  bad[1000] ^= 0xff;
  const s = await server({ info: info(), body: bad });
  const { u, dir } = make(s.url);
  await u.check();
  await until(() => u.state === 'available');
  assert.match(u.status().error, /does not match/);
  assert.deepStrictEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.exe') || f.endsWith('.part')), []);
  await s.close();
});

test('an update notice signed with another key is refused', async () => {
  const other = crypto.generateKeyPairSync('ed25519').privateKey;
  const s = await server({ info: info(), signWith: other });
  const { u } = make(s.url);
  const st = await u.check({ manual: true });
  assert.notStrictEqual(st.state, 'downloading');
  assert.match(st.error, /signature/);
  await s.close();
});

test('ask mode downloads, says so once, and installs only when asked', async () => {
  const s = await server({ info: info() });
  const { u, spawned } = make(s.url, { mode: 'ask', canInstall: () => null });
  let told = 0;
  u.on('ready-to-install', () => told++);
  await u.check();
  await until(() => u.state === 'ready');
  assert.strictEqual(told, 1);
  assert.strictEqual(u.maybeInstall(), false);
  assert.strictEqual(u.onQuit(), false, 'not installed behind the user\'s back on quit');
  assert.strictEqual(spawned.length, 0);
  const r = u.install({ show: true });
  assert.ok(r.ok);
  assert.ok(spawned[0].args.includes('--show'));
  await s.close();
});

test('auto mode installs on quit without starting again', async () => {
  const s = await server({ info: info() });
  const { u, spawned, quits } = make(s.url, { mode: 'auto', canInstall: () => 'Siege is running' });
  await u.check();
  await until(() => u.state === 'ready');
  assert.ok(u.onQuit());
  assert.ok(!spawned[0].args.includes('--relaunch'));
  await new Promise((r) => setTimeout(r, 600));
  assert.strictEqual(quits(), 0, 'already quitting: not asked to quit again');
  await s.close();
});

test('off mode does not download on its own, but a manual check does', async () => {
  const s = await server({ info: info() });
  const { u } = make(s.url, { mode: 'off' });
  await u.check();
  assert.strictEqual(u.state, 'available');
  await u.check({ manual: true });
  await until(() => u.state === 'ready');
  await s.close();
});

test('a changed installer on disk is not run', async () => {
  const s = await server({ info: info() });
  const { u, spawned } = make(s.url, { mode: 'ask' });
  await u.check();
  await until(() => u.state === 'ready');
  fs.appendFileSync(u.file, 'x');
  assert.strictEqual(u.install({}).ok, false);
  assert.strictEqual(spawned.length, 0);
  await s.close();
});

test('after a restart: a finished update is reported, a failed one remembered', () => {
  const dir = tmp();
  const stateFile = path.join(dir, 'state.json');
  fs.writeFileSync(stateFile, JSON.stringify({ pending: { version: '1.4.0', from: '1.3.0', at: Date.now() - 5000 } }));
  fs.writeFileSync(path.join(dir, 'Siege-Clips-Setup-1.4.0.exe'), 'old');
  const ok = new Updater({ version: '1.4.0', dir, stateFile, publicKey: PUB });
  let updated = null;
  ok.on('updated', (x) => { updated = x; });
  ok.afterStart();
  assert.deepStrictEqual(updated, { from: '1.3.0', to: '1.4.0' });
  assert.ok(!fs.existsSync(path.join(dir, 'Siege-Clips-Setup-1.4.0.exe')), 'used installer cleared');

  const log = path.join(dir, 'install.log');
  fs.writeFileSync(log, '  0% Closing Siege Clips\nFAILED: Some files in C:\\x are in use. Close Siege Clips and try again.\n');
  fs.writeFileSync(stateFile, JSON.stringify({ pending: { version: '1.5.0', from: '1.4.0', at: Date.now() - 5000, log } }));
  const bad = new Updater({ version: '1.4.0', dir, stateFile, publicKey: PUB });
  bad.afterStart();
  assert.strictEqual(bad.status().failed.version, '1.5.0');
  assert.match(bad.status().failed.error, /in use/);
});

test('the app\'s own key opens what the release tool signs', () => {
  const { PUBLIC_KEY } = require('../src/trust');
  assert.ok(PUBLIC_KEY.length > 40 && !PUBLIC_KEY.includes('@@'), 'src/trust.js has a public key');
  assert.throws(() => openSigned(JSON.stringify(seal({ a: 1 }, privateKey))), /signature/);
});
