'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { MatchTracker, mergeWindows, highlightTitle } = require('../src/match-tracker');

const T0 = 1800000000000;
const s = (sec) => T0 + sec * 1000;
const ev = (type, content, t) => ({ type, game: 'siege', content, creationTime: t });

// Local player 1 on team 0; mates 2.. on team 0; enemies 10.. on team 1.
function startMatch(tr, { mates = 4, enemies = 5, roundBased = true, gameType = 'RANKED' } = {}) {
  tr.handle(ev('match_started', { matchId: 'm1', gameMode: 'BOMB', gameType: { value: gameType }, map: { name: { value: 'BANK' } }, isRoundBased: roundBased, currentRoundIndex: 0 }, s(0)));
  tr.handle(ev('player_joined', { playerId: 1, username: 'Me', profileId: 'p1', isLocalPlayer: true, team: 0, side: 'attacker', matchStats: { kills: 0 } }, s(0)));
  for (let i = 0; i < mates; i++) tr.handle(ev('player_joined', { playerId: 2 + i, username: `Mate${i}`, profileId: `pm${i}`, team: 0 }, s(0)));
  for (let i = 0; i < enemies; i++) tr.handle(ev('player_joined', { playerId: 10 + i, username: `Enemy${i}`, profileId: `pe${i}`, team: 1, isEnemy: true }, s(0)));
  tr.handle(ev('player_operator_changed', { playerId: 1, operatorName: { value: 'ASH' } }, s(0)));
  tr.handle(ev('player_loadout_changed', {
    playerId: 1,
    loadout: { primaryWeapon: { name: { value: 'R4-C' } }, secondaryWeapon: { name: { value: '5.7 USG' } }, primaryGadget: { value: 'BREACHING ROUND' } },
  }, s(0)));
  tr.handle(ev('phase_changed', { phase: 'action' }, s(0)));
}
const kill = (tr, victim, sec, headshot = false, by = 1) => tr.handle(ev('player_died', { playerId: victim, instigatorPlayerId: by, headshot }, s(sec)));
const endRound = (tr, sec, won, extra = {}) => tr.handle(ev('round_ended', {
  roundData: { index: 0, team0: { role: 'attacker', state: won ? 3 : 2 }, team1: { role: 'defender', state: won ? 2 : 3 } },
  damageEvents: [], players: [], ...extra,
}, s(sec)));
function collect(tr) {
  const out = [];
  tr.on('highlight', (h) => out.push(h));
  return out;
}

test('one headshot kill becomes a Headshot clip at round end', () => {
  const tr = new MatchTracker();
  const got = collect(tr);
  startMatch(tr);
  kill(tr, 10, 20, true);
  assert.equal(got.length, 0, 'nothing before the round ends');
  endRound(tr, 30, true);
  assert.equal(got.length, 1);
  const h = got[0];
  assert.equal(h.title, 'Headshot');
  assert.deepEqual(h.reasons, ['headshot', 'kill']);
  assert.deepEqual(h.spans, [{ start: s(12), end: s(23) }]);
  assert.equal(h.tags.kills, 1);
  assert.equal(h.tags.headshots, 1);
  assert.equal(h.round.no, 1);
  assert.equal(h.round.won, true);
  assert.equal(h.match.map, 'Bank');
  assert.equal(h.player.operator, 'Ash');
  assert.equal(h.player.weapon, 'R4-C');
  assert.equal(h.kills[0].victim, 'Enemy0');
});

test('kills far apart become separate parts of one clip', () => {
  const tr = new MatchTracker();
  const got = collect(tr);
  startMatch(tr);
  kill(tr, 10, 10);
  kill(tr, 11, 14);
  kill(tr, 12, 40);
  endRound(tr, 45, false);
  assert.equal(got.length, 1);
  assert.equal(got[0].title, '3K');
  assert.ok(got[0].reasons.includes('multikill'));
  assert.deepEqual(got[0].spans, [{ start: s(2), end: s(17) }, { start: s(32), end: s(43) }]);
});

test('team kills and kills by others are not yours', () => {
  const tr = new MatchTracker();
  const got = collect(tr);
  startMatch(tr);
  kill(tr, 2, 10); // teammate
  kill(tr, 11, 12, false, 3); // a teammate's kill
  endRound(tr, 30, true);
  assert.equal(got.length, 0);
});

test('a won 1v3 clutch is titled and spans to the end of the clutch', () => {
  const tr = new MatchTracker();
  const got = collect(tr);
  startMatch(tr, { mates: 1, enemies: 5 });
  kill(tr, 10, 5);
  kill(tr, 11, 8, false, 2); // mate's kill
  kill(tr, 2, 9, false, 12); // mate dies: 1v3
  kill(tr, 12, 20);
  kill(tr, 13, 24, true);
  kill(tr, 14, 30);
  endRound(tr, 31, true);
  assert.equal(got.length, 1);
  const h = got[0];
  assert.equal(h.title, 'Clutch 1v3 · 4K');
  assert.equal(h.tags.clutch, '1v3');
  assert.ok(h.reasons.includes('clutch'));
  assert.equal(h.tags.ace, false);
  assert.deepEqual(h.spans, [{ start: s(-3), end: s(33) }]);
  assert.ok(h.markers.some((m) => m.type === 'clutch' && m.vs === 3));
});

test('a lost clutch is not a clutch', () => {
  const tr = new MatchTracker();
  const got = collect(tr);
  startMatch(tr, { mates: 1, enemies: 5 });
  kill(tr, 2, 9, false, 12);
  kill(tr, 12, 20);
  kill(tr, 1, 25, false, 13);
  endRound(tr, 26, false);
  assert.equal(got.length, 1);
  assert.equal(got[0].tags.clutch, null);
  assert.equal(got[0].title, 'Kill');
  assert.ok(got[0].markers.some((m) => m.type === 'death'));
});

test('killing the whole enemy team is an ace', () => {
  const tr = new MatchTracker();
  const got = collect(tr);
  startMatch(tr);
  for (let i = 0; i < 5; i++) kill(tr, 10 + i, 10 + i * 6, i % 2 === 0);
  endRound(tr, 45, true);
  assert.equal(got[0].title, 'Ace');
  assert.equal(got[0].tags.ace, true);
  assert.equal(got[0].tags.headshots, 3);
});

test('a kill counter increase without a kill event still counts', () => {
  const tr = new MatchTracker();
  const got = collect(tr);
  startMatch(tr);
  tr.handle(ev('player_kills_changed', { playerId: 1, kills: 1 }, s(20)));
  endRound(tr, 30, true);
  assert.equal(got.length, 1);
  assert.equal(got[0].title, 'Kill');
  assert.equal(got[0].kills[0].inferred, true);
  assert.equal(got[0].kills[0].victim, null);
});

test('a counter increase next to a kill event is not counted twice', () => {
  const tr = new MatchTracker();
  const got = collect(tr);
  startMatch(tr);
  kill(tr, 10, 20);
  tr.handle(ev('player_kills_changed', { playerId: 1, kills: 1 }, s(20.2)));
  endRound(tr, 30, true);
  assert.equal(got[0].tags.kills, 1);
});

test('turned-off triggers do not clip', () => {
  const tr = new MatchTracker({ triggers: { kill: false, headshot: false } });
  const got = collect(tr);
  startMatch(tr);
  kill(tr, 10, 20, true);
  endRound(tr, 30, true);
  assert.equal(got.length, 0);
  // but a multi-kill still does
  tr.handle(ev('phase_changed', { phase: 'action' }, s(35)));
  kill(tr, 11, 40);
  kill(tr, 12, 42);
  endRound(tr, 50, true);
  assert.equal(got.length, 1);
  assert.equal(got[0].title, '2K');
});

test('events replayed on catch-up never clip', () => {
  const tr = new MatchTracker();
  const got = collect(tr);
  startMatch(tr);
  tr.handle(ev('player_died', { playerId: 10, instigatorPlayerId: 1, headshot: true }, s(20)), false);
  tr.handle(ev('round_ended', { roundData: { index: 0, team0: { state: 3 }, team1: { state: 2 } } }, s(30)), false);
  assert.equal(got.length, 0);
});

test('Versus AI matches are skipped when asked', () => {
  const tr = new MatchTracker({ skipAiMatches: true });
  const got = collect(tr);
  startMatch(tr, { gameType: 'VERSUS AI' });
  kill(tr, 10, 20);
  endRound(tr, 30, true);
  assert.equal(got.length, 0);
});

test('modes without rounds clip kill streaks', () => {
  const tr = new MatchTracker();
  const got = collect(tr);
  startMatch(tr, { roundBased: false });
  kill(tr, 10, 10);
  kill(tr, 11, 14, true);
  assert.equal(got.length, 0);
  tr.tick(s(14) + 8600);
  assert.equal(got.length, 1);
  assert.equal(got[0].kind, 'streak');
  assert.equal(got[0].title, '2K');
  assert.deepEqual(got[0].spans, [{ start: s(2), end: s(17) }]);
  // round_ended in such modes is not judged as a round
  endRound(tr, 60, true);
  assert.equal(got.length, 1);
});

test('hit details come from the damage log; bullets from a gadget slot count as the gun', () => {
  const tr = new MatchTracker();
  const got = collect(tr);
  startMatch(tr);
  tr.handle(ev('player_equipped_item_changed', { playerId: 1, slot: 'primary_gadget' }, s(5)));
  kill(tr, 10, 20, true);
  endRound(tr, 30, true, {
    damageEvents: [{
      instigatorPlayerId: 1, receiverPlayerId: 10, damageAmount: 120, damageType: 'bullet', damageTeamType: 'enemy', damageHitZone: 'head',
      damageTime: s(20), damageSourceLocation: { x: 0, y: 0, z: 0 }, damageHitLocation: { x: 3, y: 4, z: 0, roomName: { value: '2F\nOffice' } },
    }],
  });
  const k = got[0].kills[0];
  assert.equal(k.weapon, 'R4-C');
  assert.equal(k.distance, 5);
  assert.equal(k.room, '2F Office');
  assert.equal(k.hitZone, 'head');
  assert.equal(got[0].round.damage, 120);
});

test('mergeWindows joins close windows only', () => {
  assert.deepEqual(mergeWindows([[0, 10], [15, 20], [40, 50]], 5), [[0, 20], [40, 50]]);
  assert.deepEqual(mergeWindows([[30, 40], [0, 10]], 0), [[0, 10], [30, 40]]);
  assert.deepEqual(mergeWindows([[5, 5]], 10), []);
});

test('titles', () => {
  assert.equal(highlightTitle({ kills: 1, headshots: 0 }), 'Kill');
  assert.equal(highlightTitle({ kills: 2, headshots: 2 }), '2K');
  assert.equal(highlightTitle({ kills: 5, ace: true }), 'Ace');
  assert.equal(highlightTitle({ kills: 0, objectives: [{ type: 'defuse' }] }), 'Defuse');
  assert.equal(highlightTitle({ kills: 1, clutch: { vs: 2 } }), 'Clutch 1v2');
});
