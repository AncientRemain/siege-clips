'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { placeMarkers, markerLabel } = require('../src/clipper');
const { Settings, defaults } = require('../src/settings');
const { parseLine, currentMatchEvents } = require('../src/overlay-feed');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('markers land at their place in the cut clip', () => {
  const spans = [{ start: 1000, end: 6000 }, { start: 20000, end: 25000 }];
  const out = placeMarkers([{ t: 4000, type: 'kill' }, { t: 10000, type: 'kill' }, { t: 22000, type: 'headshot' }], spans);
  assert.deepEqual(out.map((m) => [m.type, m.at]), [['kill', 3], ['headshot', 7]]);
});

test('marker labels', () => {
  assert.equal(markerLabel({ type: 'headshot', kill: { victim: 'A', headshot: true, weapon: 'R4-C', distance: 12.5 } }), 'A · R4-C · 12.5 m');
  assert.equal(markerLabel({ type: 'kill', kill: { victim: null } }), 'Kill');
  assert.equal(markerLabel({ type: 'death', by: 'B' }), 'Died to B');
  assert.equal(markerLabel({ type: 'clutch', vs: 2 }), 'Clutch started, 1v2');
});

test('settings keep only sane values', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-test-'));
  try {
    const st = new Settings(path.join(dir, 'settings.json'));
    const { after } = st.update({ preRoll: 99, fps: 'x', encoder: 'nope', triggers: { ace: false, bogus: true }, extra: 1, recordWhen: 'always' });
    assert.equal(after.preRoll, 30);
    assert.equal(after.fps, defaults().fps);
    assert.equal(after.encoder, 'auto');
    assert.equal(after.triggers.ace, false);
    assert.equal(after.triggers.kill, true);
    assert.equal('bogus' in after.triggers, false);
    assert.equal('extra' in after, false);
    assert.equal(after.recordWhen, 'always');
    const again = new Settings(path.join(dir, 'settings.json'));
    assert.equal(again.get().triggers.ace, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay log lines parse', () => {
  const line = '[2026-12-10 00:10:47.897] [info] [SetupPipeServer] {"type":"player_died","game":"siege","content":{"playerId":4,"instigatorPlayerId":1,"headshot":true},"creationTime":1796861447745}';
  const ev = parseLine(line);
  assert.equal(ev.type, 'player_died');
  assert.equal(ev.content.headshot, true);
  assert.equal(ev.creationTime, 1796861447745);
  assert.equal(parseLine('[2026-12-10 00:10:47.897] [info] something else'), null);
});

test('catch-up starts at the last match that has not ended', () => {
  const line = (type, t) => `[2026-12-10 00:00:00.000] [info] [SetupPipeServer] {"type":"${type}","game":"siege","content":{},"creationTime":${t}}`;
  const lines = [line('match_started', 1), line('player_died', 2), line('match_ended', 3), line('match_started', 4), line('player_died', 5)];
  assert.deepEqual(currentMatchEvents(lines.join('\n')).map((e) => e.creationTime), [4, 5]);
  assert.deepEqual(currentMatchEvents(lines.slice(0, 3).join('\r\n')), []);
});
