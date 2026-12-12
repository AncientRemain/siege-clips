'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { Compat, validRules, cleanVersion } = require('../src/compat');
const { seal, publicKeyOf } = require('../src/trust');
const { resolverRules } = require('../src/statscc-adblock');

const { privateKey } = crypto.generateKeyPairSync('ed25519');
const PUB = publicKeyOf(privateKey);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sc-compat-'));

function served(rules, key = privateKey) {
  const text = JSON.stringify(seal(rules, key));
  return async () => ({ ok: true, status: 200, text: async () => text });
}

test('stats.cc versions are cleaned and updates noticed', () => {
  assert.strictEqual(cleanVersion('0.16.2.0'), '0.16.2');
  assert.strictEqual(cleanVersion('0.17.0.1'), '0.17.0.1');
  const dir = tmp();
  const c = new Compat({ dataDir: dir, publicKey: PUB });
  const seen = [];
  c.on('statscc-updated', (x) => seen.push(x));
  c.onStatsccProc({ version: '0.16.2.0', path: 'C:\\stats.cc.exe' });
  assert.deepStrictEqual(seen, [], 'the first version seen is not an update');
  c.onStatsccProc({ version: '0.16.2.0' });
  c.onStatsccProc({ version: '0.17.0.0' });
  assert.deepStrictEqual(seen, [{ from: '0.16.2', to: '0.17.0' }]);
  // remembered across runs
  const again = new Compat({ dataDir: dir, publicKey: PUB });
  assert.strictEqual(again.version(), '0.17.0');
  assert.strictEqual(again.report().updated.from, '0.16.2');
});

test('the fixes file may only hold domains, switches and notes', () => {
  assert.strictEqual(validRules({ v: 1, adDomains: ['ads.example.com', '*.track.example.net'], statscc: [{ match: '0.17.', tab: false }] }), null);
  assert.ok(validRules({ v: 2 }));
  assert.ok(validRules({ v: 1, adDomains: ['evil.com 1.2.3.4'] }));
  assert.ok(validRules({ v: 1, adDomains: ['a.com,MAP b.com 1.2.3.4'] }));
  assert.ok(validRules({ v: 1, adDomains: ['localhost'] }));
  assert.ok(validRules({ v: 1, statscc: [{ match: '0.17.', tab: 'no' }] }));
  assert.ok(validRules({ v: 1, note: 'x'.repeat(500) }));
});

test('signed fixes apply to the stats.cc version they name', async () => {
  const c = new Compat({ dataDir: tmp(), publicKey: PUB, fetchImpl: served({
    v: 1, date: '2026-12-12T00:00:00Z', adDomains: ['newads.example.com'], allowDomains: ['openx.net'],
    statscc: [{ match: '0.17.', tab: false, note: 'The Clips tab is off for stats.cc 0.17 for now.' }], note: '',
  }) });
  c.onStatsccProc({ version: '0.16.2.0' });
  assert.ok(await c.refresh());
  assert.strictEqual(c.allowsTab(), true);
  c.onStatsccProc({ version: '0.17.1.0' });
  assert.strictEqual(c.allowsTab(), false);
  assert.strictEqual(c.allowsAdblock(), true);
  assert.deepStrictEqual(c.effective().notes, ['The Clips tab is off for stats.cc 0.17 for now.']);
  const rules = resolverRules(c.effective()).split(',');
  assert.ok(rules.includes('MAP newads.example.com ~NOTFOUND') && rules.includes('MAP *.newads.example.com ~NOTFOUND'));
  assert.ok(!rules.includes('MAP openx.net ~NOTFOUND'), 'allowed domain no longer blocked');
  assert.ok(rules.includes('MAP doubleclick.net ~NOTFOUND'));
  assert.strictEqual(c.report().checks.find((x) => x.id === 'tab').state, 'off');
});

test('unsigned, foreign-signed or older fixes are refused', async () => {
  const other = crypto.generateKeyPairSync('ed25519').privateKey;
  const c = new Compat({ dataDir: tmp(), publicKey: PUB, fetchImpl: served({ v: 1, date: '2026-12-12T00:00:00Z' }, other) });
  assert.strictEqual(await c.refresh(), false);
  assert.match(c.report().fixes.error, /signature/);

  c.fetchImpl = served({ v: 1, date: '2026-12-12T00:00:00Z', note: 'new' });
  assert.ok(await c.refresh());
  c.fetchImpl = served({ v: 1, date: '2026-12-01T00:00:00Z', note: 'old' });
  assert.strictEqual(await c.refresh(), false);
  assert.deepStrictEqual(c.effective().notes, ['new']);

  c.fetchImpl = async () => ({ ok: true, status: 200, text: async () => '{"payload":"{\\"v\\":1}","sig":""}' });
  assert.strictEqual(await c.refresh(), false);
});

test('a field that stops coming in game events is reported', () => {
  const c = new Compat({ publicKey: PUB });
  const died = (content) => ({ type: 'player_died', content });
  c.onEvent(died({ playerId: 1, instigatorPlayerId: 2, headshot: false }));
  assert.strictEqual(c.report({ overlayRunning: true }).checks.find((x) => x.id === 'format').state, 'ok');
  for (let i = 0; i < 3; i++) c.onEvent(died({ playerId: 1, killerId: 2, headshot: true }));
  const f = c.report({ overlayRunning: true }).checks.find((x) => x.id === 'format');
  assert.strictEqual(f.state, 'bad');
  assert.match(f.text, /player_died\.instigatorPlayerId/);
  c.onEvent(died({ playerId: 1, instigatorPlayerId: 2, headshot: true }));
  assert.strictEqual(c.report({ overlayRunning: true }).checks.find((x) => x.id === 'format').state, 'ok');
});

test('a match where no player is you is reported', () => {
  const c = new Compat({ publicKey: PUB });
  c.onEvent({ type: 'match_started', content: { matchId: 'm', isRoundBased: true } });
  for (let i = 0; i < 10; i++) c.onEvent({ type: 'player_joined', content: { playerId: i, username: `p${i}`, team: i % 2 } });
  assert.strictEqual(c.report({ overlayRunning: true }).checks.find((x) => x.id === 'format').state, 'bad');
});

test('no game events while Siege runs for a while is reported', () => {
  let now = 1e12;
  const c = new Compat({ publicKey: PUB, now: () => now });
  const ctx = { overlayRunning: true, gameRunning: true, gameRunningSince: now, feed: { lastEventAt: 0 } };
  assert.strictEqual(c.report(ctx).checks.find((x) => x.id === 'events').state, 'wait');
  now += 5 * 60000;
  assert.strictEqual(c.report(ctx).checks.find((x) => x.id === 'events').state, 'bad');
  assert.strictEqual(c.report({ ...ctx, feed: { lastEventAt: now - 1000 } }).checks.find((x) => x.id === 'events').state, 'ok');
  assert.strictEqual(c.report({ ...ctx, overlayRunning: false }).checks.find((x) => x.id === 'events').state, 'off');
});

test('the Clips tab and ad block checks read the dock and ad block state', () => {
  const c = new Compat({ publicKey: PUB });
  const get = (ctx, id) => c.report(ctx).checks.find((x) => x.id === id);
  assert.strictEqual(get({ tab: { on: true, found: true, ok: false, why: 'tab bar not found' } }, 'tab').state, 'bad');
  assert.strictEqual(get({ tab: { on: true, found: true, ok: true } }, 'tab').state, 'ok');
  assert.strictEqual(get({ tab: { on: false } }, 'tab').state, 'off');
  assert.strictEqual(get({ adblock: { enabled: true, running: true, blocked: true } }, 'adblock').state, 'ok');
  assert.strictEqual(get({ adblock: { enabled: true, refused: true } }, 'adblock').state, 'bad');
});

test('the published fixes file opens with the app key', () => {
  const { openSigned } = require('../src/trust');
  const text = fs.readFileSync(path.join(__dirname, '..', 'compat', 'compat.json'), 'utf8');
  const r = openSigned(text);
  assert.strictEqual(validRules(r), null);
});
