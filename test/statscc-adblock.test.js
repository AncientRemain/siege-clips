'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const {
  AdBlock, resolverRules, blockSwitch, isBlocked, ownArgs, cleanEnv, MARK, AD_DOMAINS, PAGE_FAILED, PAGE_OK,
} = require('../src/statscc-adblock');

// A stats.cc folder with an exe file (its time stamp tells versions apart) and a logs folder.
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-adblock-'));
  const exe = path.join(dir, 'stats.cc.exe');
  fs.writeFileSync(exe, 'x');
  const logs = path.join(dir, 'logs');
  fs.mkdirSync(logs);
  fs.writeFileSync(path.join(logs, 'browser-windows-2026-12-12.log'), 'earlier lines\n');
  const launched = [];
  const killed = [];
  let nextPid = 500;
  const ab = new AdBlock({
    stateFile: path.join(dir, 'state.json'),
    logsDir: () => logs,
    spawnImpl: (file, args, opts) => {
      const child = new EventEmitter();
      child.pid = nextPid++;
      child.unref = () => {};
      launched.push({ file, args, opts, child });
      return child;
    },
    killImpl: async (pid) => { killed.push(pid); return true; },
  });
  ab.enabled = true;
  return { dir, exe, logs, ab, launched, killed };
}

const tick = () => new Promise((r) => setImmediate(r));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('the rules block each ad service and its servers, and leave stats.cc alone', () => {
  const rules = resolverRules().split(',');
  assert.equal(rules[0], `MAP ${MARK} ~NOTFOUND`);
  assert.ok(rules.includes('MAP doubleclick.net ~NOTFOUND'));
  assert.ok(rules.includes('MAP *.doubleclick.net ~NOTFOUND'));
  assert.ok(rules.includes('MAP imasdk.googleapis.com ~NOTFOUND'));
  for (const keep of ['stats.cc', 'secretstats.net', 'htlbid.com', 'googleapis.com', 'gstatic.com', 'cloudflare.com']) {
    assert.ok(!AD_DOMAINS.includes(keep), keep);
    assert.ok(!rules.some((r) => r === `MAP ${keep} ~NOTFOUND` || r === `MAP *.${keep} ~NOTFOUND`), keep);
  }
  for (const r of rules) assert.match(r, /^MAP [*a-z0-9.-]+ ~NOTFOUND$/);
  assert.equal(new Set(AD_DOMAINS).size, AD_DOMAINS.length);
  // Windows command lines stop at 32767 characters.
  assert.ok(blockSwitch().length < 20000);
});

test('start arguments', () => {
  assert.ok(isBlocked(['--hidden', blockSwitch()]));
  assert.ok(!isBlocked(['--hidden']));
  assert.deepEqual(ownArgs(['--updated', '--host-resolver-rules=MAP a ~NOTFOUND', '--hidden']), ['--updated', '--hidden']);
  const env = cleanEnv({ PATH: 'p', ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: 'x', APPDATA: 'a' });
  assert.deepEqual(env, { PATH: 'p', APPDATA: 'a' });
});

test('a stats.cc that just opened with ads is started again with the block and its own arguments', async () => {
  const { ab, exe, launched, killed } = setup();
  ab.onProc({ pid: 42, ageMs: 1500, path: exe, args: ['--updated'] });
  await tick();
  await tick();
  assert.deepEqual(killed, [42]);
  assert.equal(launched.length, 1);
  assert.equal(launched[0].file, exe);
  assert.equal(launched[0].args[0], '--updated');
  assert.ok(isBlocked(launched[0].args));
  assert.equal(launched[0].opts.detached, true);
  // The new one is blocked, so it stays.
  ab.onExit(42);
  ab.onProc({ pid: 500, ageMs: 600, path: exe, args: launched[0].args });
  await tick();
  assert.equal(launched.length, 1);
  assert.equal(ab.status().blocked, true);
});

test('a stats.cc open for a while is left until the user restarts it', async () => {
  const { ab, exe, launched } = setup();
  ab.onProc({ pid: 7, ageMs: 600000, path: exe, args: [] });
  await tick();
  assert.equal(launched.length, 0);
  assert.deepEqual(ab.status(), { enabled: true, running: true, blocked: false, refused: false, busy: false });
  assert.equal(ab.restartNow(), true);
  await tick();
  await tick();
  assert.equal(launched.length, 1);
  assert.ok(isBlocked(launched[0].args));
});

test('turned off, nothing is restarted; turning it off restarts a blocked stats.cc with its ads', async () => {
  const { ab, exe, launched } = setup();
  ab.enabled = false;
  ab.onProc({ pid: 9, ageMs: 100, path: exe, args: [] });
  await tick();
  assert.equal(launched.length, 0);
  ab.onProc({ pid: 9, ageMs: 100, path: exe, args: [blockSwitch()] });
  ab.enabled = true;
  ab.setEnabled(false, { now: true });
  await tick();
  await tick();
  assert.equal(launched.length, 1);
  assert.deepEqual(launched[0].args, []);
});

test('a stats.cc that closes straight away with the block is started normally and then left alone', async () => {
  const { ab, exe, launched, dir } = setup();
  ab.onProc({ pid: 11, ageMs: 100, path: exe, args: ['--hidden'] });
  await tick();
  await tick();
  assert.equal(launched.length, 1);
  launched[0].child.emit('exit', 1);
  await tick();
  await tick();
  assert.equal(launched.length, 2);
  assert.deepEqual(launched[1].args, ['--hidden']);
  assert.equal(ab.status().refused, true);
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).refusedFor.startsWith(exe));
  // Its next start is not touched.
  ab.onProc({ pid: 501, ageMs: 300, path: exe, args: ['--hidden'] });
  await tick();
  assert.equal(launched.length, 2);
  // An update (new exe) is tried again.
  const later = new Date(Date.now() + 60000);
  fs.utimesSync(exe, later, later);
  ab.onProc({ pid: 502, ageMs: 300, path: exe, args: [] });
  await tick();
  await tick();
  assert.equal(launched.length, 3);
  assert.ok(isBlocked(launched[2].args));
});

test('a page that reports its ad loader failed stands the block down', async () => {
  const { ab, exe, logs, launched, killed } = setup();
  ab.onProc({ pid: 13, ageMs: 100, path: exe, args: [] });
  await tick();
  await tick();
  assert.equal(launched.length, 1);
  fs.appendFileSync(path.join(logs, 'browser-windows-2026-12-12.log'), `[x] [error] [Overlayed] ${PAGE_FAILED}: https://example/ads.js\n`);
  await wait(1300);
  await tick();
  assert.deepEqual(killed, [13, launched[0].child.pid]);
  assert.equal(launched.length, 2);
  assert.ok(!isBlocked(launched[1].args));
  assert.equal(ab.status().refused, true);
});

test('a page that loads its ad loader keeps the block', async () => {
  const { ab, exe, logs, launched } = setup();
  ab.onProc({ pid: 15, ageMs: 100, path: exe, args: [] });
  await tick();
  await tick();
  fs.appendFileSync(path.join(logs, 'browser-windows-2026-12-12.log'), `[x] [info] [Overlayed] ${PAGE_OK}\n`);
  await wait(1300);
  fs.appendFileSync(path.join(logs, 'browser-windows-2026-12-12.log'), `[x] [error] [Overlayed] ${PAGE_FAILED}\n`);
  await wait(1300);
  assert.equal(launched.length, 1);
  assert.equal(ab.status().refused, false);
});
