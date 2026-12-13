'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { MatchTracker } = require('../src/match-tracker');
const { placeHits } = require('../src/clipper');

const ev = (type, content, t) => ({ type, game: 'siege', content, creationTime: t });
const join = (id, name, team, local = false) => ev('player_joined', { playerId: id, username: name, team, isEnemy: team === 1, isLocalPlayer: local, profileId: `p${id}`, matchStats: { kills: 0 } }, 1000);
const hit = (from, to, t, type, hp, max = 100) => ({ instigatorPlayerId: from, receiverPlayerId: to, damageAmount: 20, remainingHealth: hp, maxHealth: max, healthState: hp ? 'wounded' : 'dead', damageType: type, damageTeamType: 'enemy', damageHitZone: 'upper_torso', damageTime: t });

function round(tracker, damage, deaths) {
  const events = [
    ev('match_started', { gameMode: 'BOMB', gameType: { value: 'RANKED' }, map: { name: { value: 'CLUBHOUSE' } }, isRoundBased: true, currentRoundIndex: 0 }, 900),
    join(1, 'Me', 0, true), join(2, 'Mate', 0), join(3, 'Enemy One', 1), join(4, 'Target', 1),
    ev('player_operator_changed', { playerId: 1, operatorName: { value: 'ASH' } }, 1100),
    ev('player_loadout_changed', { playerId: 1, loadout: { primaryWeapon: { name: { value: 'R4-C' } }, secondaryWeapon: { name: { value: 'M45 MEUSOC' } }, primaryGadget: { value: 'BREACHING ROUND' }, secondaryGadget: { value: 'FRAG GRENADE' } } }, 1100),
    ev('phase_changed', { phase: 'action' }, 2000),
    ev('player_equipped_item_changed', { playerId: 1, slot: 'primary_weapon' }, 2100),
    ...deaths.map(([victim, killer, t]) => ev('player_died', { playerId: victim, instigatorPlayerId: killer, headshot: false }, t)),
    ev('round_ended', { roundData: { index: 0, team0: { role: 'Attacker', state: 3 }, team1: { role: 'Defender', state: 2 } }, damageEvents: damage, players: [] }, 40000),
  ];
  const out = [];
  tracker.on('highlight', (h) => out.push(h));
  for (const e of events) tracker.handle(e, true);
  return out;
}

const OFF = { kill: false, headshot: false, multikill: false, ace: false, clutch: false, melee: false, gadget: false };
const only = (extra) => ({ ...extra, triggers: { ...OFF, ...extra.triggers } });

test('a knife kill is clipped on its own, with the round\'s hits', () => {
  const t = new MatchTracker(only({ triggers: { melee: true } }));
  const [h] = round(t, [hit(1, 3, 9000, 'bullet', 60), hit(1, 3, 10000, 'melee', 0), hit(2, 4, 20000, 'bullet', 0)], [[3, 1, 10000], [4, 2, 20000]]);
  assert.ok(h, 'a highlight');
  assert.deepEqual(h.reasons, ['melee']);
  assert.equal(h.title, 'Knife kill');
  assert.equal(h.kills[0].weapon, 'Melee');
  assert.equal(h.kills[0].kind, 'melee');
  assert.equal(h.kills[0].operator, 'Ash');
  // The whole round for the damage report: its hits, deaths, players with their guns and its clock.
  assert.equal(h.hits.length, 3);
  assert.deepEqual(h.deaths.map((d) => [d.victim, d.killer]), [[3, 1], [4, 2]]);
  assert.deepEqual(h.players.map((p) => [p.id, p.enemy, p.me]), [[1, false, true], [2, false, false], [3, true, false], [4, true, false]]);
  assert.deepEqual(h.players[0].guns, [{ name: 'R4-C', att: [] }, { name: 'M45 MEUSOC', att: [] }]);
  assert.equal(h.round.actionAt, 2000);
  assert.equal(h.round.plantAt, null);
});

test('gadget kills are named after the gadget', () => {
  const t = new MatchTracker(only({ triggers: { gadget: true } }));
  const [h] = round(t, [hit(1, 3, 10000, 'explosive', 0)], [[3, 1, 10000]]);
  assert.deepEqual(h.reasons, ['gadget']);
  assert.equal(h.kills[0].weapon, 'Frag Grenade');
  assert.equal(h.title, 'Frag Grenade kill');
});

test('a chosen weapon, and a named player killed by someone else', () => {
  const t = new MatchTracker(only({ triggers: { weapons: true, named: true }, weaponList: ['r4-c'], names: ['TARGET'] }));
  const [h] = round(t, [hit(1, 3, 10000, 'bullet', 0), hit(2, 4, 20000, 'bullet', 0)], [[3, 1, 10000], [4, 2, 20000]]);
  assert.deepEqual(h.reasons, ['weapon', 'named']);
  assert.equal(h.markers.filter((m) => m.type === 'named').length, 1);
  assert.equal(h.markers.find((m) => m.type === 'named').by, 'Mate');
  assert.deepEqual(h.tags.named, ['Target']);
});

test('named players only count when you kill them, if asked', () => {
  const t = new MatchTracker(only({ triggers: { named: true }, names: ['Target'], namedBy: 'me' }));
  assert.equal(round(t, [hit(2, 4, 20000, 'bullet', 0)], [[4, 2, 20000]]).length, 0);
});

test('hits before the clip start before zero, hits in a cut land on the cut, later ones go past the end', () => {
  const spans = [{ start: 10000, end: 15000 }, { start: 30000, end: 35000 }];
  const out = placeHits([{ t: 8000, hp: 80 }, { t: 12000, hp: 50 }, { t: 20000, hp: 30 }, { t: 31000, hp: 0 }, { t: 40000, hp: 0 }], spans);
  assert.deepEqual(out.map((x) => x.at), [-2, 2, 5, 6, 15]);
  assert.deepEqual(out.map((x) => x.t), [8000, 12000, 20000, 31000, 40000], 'each hit keeps its game time for the damage report');
});
