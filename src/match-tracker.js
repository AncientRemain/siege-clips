'use strict';
// Follows a Siege match from the overlay's events and decides what is worth clipping.
//
// Round-based modes are judged when the round ends, when everything about the round is known
// (kill count, ace, clutch, win). Modes without rounds (deathmatch and the like) are judged per
// kill streak, once no kill has followed for a while.
const { EventEmitter } = require('events');
const { titleCase, cleanRoom, fixText, roomText, weaponName } = require('./util');

// round_teams.ending_state from the overlay's own database: 2 and 8 lose, 3-6 win.
const WIN_STATES = new Set([3, 4, 5, 6, 7]);

const DEFAULT_RULES = {
  triggers: {
    kill: true, headshot: true, multikill: true, ace: true, clutch: true, objective: false, death: false,
    // Per kill, judged from the round's damage log (rounds only, except weapons and named players).
    melee: true, gadget: true, weapons: false, longshot: false, opening: false, named: false,
  },
  multikillMin: 2,
  weaponList: [], // weapon or gadget names for the weapons trigger (as the game names them)
  names: [], // player names for the named trigger
  namedBy: 'anyone', // anyone | me: who has to kill them
  longshotMin: 30, // metres
  clutchMin: 1,
  preRoll: 8,
  postRoll: 3,
  mergeGap: 8,
  skipAiMatches: false,
};

const SLOT_TO_LOADOUT = {
  primary_weapon: (l) => l.primaryWeapon && l.primaryWeapon.name && l.primaryWeapon.name.value,
  secondary_weapon: (l) => l.secondaryWeapon && l.secondaryWeapon.name && l.secondaryWeapon.name.value,
  primary_gadget: (l) => l.primaryGadget && l.primaryGadget.value,
  secondary_gadget: (l) => l.secondaryGadget && l.secondaryGadget.value,
};

function weaponOf(p) {
  if (!p || !p.loadout) return null;
  const pick = SLOT_TO_LOADOUT[p.slot || 'primary_weapon'];
  return weaponName(pick && pick(p.loadout)) || null;
}

// Kill events are occasionally missing from the overlay's feed while the kill counter still goes up.
// Each counter increase with no kill event within 3 s becomes a kill with an unknown victim.
function inferredKills(kills, counterTimes) {
  const used = new Set();
  const extra = [];
  for (const ct of counterTimes) {
    let best = -1;
    let bestD = 3001;
    kills.forEach((k, i) => {
      if (used.has(i)) return;
      const d = Math.abs(k.t - ct);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) used.add(best);
    else extra.push({ t: ct - 300, victim: null, victimId: null, victimOperator: null, headshot: false, weapon: null, inferred: true });
  }
  return extra;
}

const MELEE_TYPES = new Set(['melee', 'melee-pushback', 'melee_gadget']);
// Damage that is not a gadget's, as stats.cc's damage report tells them apart: only these get a
// distance and a height between the two players (a grenade's or a trap's would mean nothing).
const OWN_DAMAGE = new Set(['bullet', 'supressive-fire', 'melee', 'melee_gadget', 'melee-finisher', 'melee-pushback', 'taser-shield', 'blowtorch', 'breach-kick', 'body-contact', 'interrogation', 'falling', 'downed', 'regeneration', 'cleanup', 'reverse-friendly-fire', 'unknown', 'invalid']);
const spot = (p) => (p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) ? p : null);
const roomOf = (p) => (p && p.roomName && p.roomName.value ? roomText(p.roomName.value) : null);
// A player's two guns with their attachments, for the weapon names in the damage report.
const SLOTS = [['Sight', 'sight'], ['Barrel', 'barrel'], ['Grip', 'grip'], ['Under barrel', 'underbarrel']];
// Who killed whom in a round, by player id, as a clip keeps it.
const deathList = (r) => (r.deaths || []).map((d) => ({ t: d.t, victim: d.victimId, killer: d.killerId, hs: !!d.headshot }));
function gunsOf(loadout) {
  if (!loadout) return [];
  return [loadout.primaryWeapon, loadout.secondaryWeapon]
    .filter((w) => w && w.name && w.name.value)
    .map((w) => ({ name: fixText(w.name.value), att: SLOTS.filter(([, k]) => w[k] && w[k].value).map(([slot, k]) => [slot, fixText(w[k].value)]) }));
}
const NOT_GADGET_TYPES = new Set(['bullet', 'melee', 'melee-pushback', 'melee_gadget', 'falling', 'invalid', 'break-wall']);
const THROWN = /FRAG|IMPACT|CLAYMORE|NITRO|BREACH CHARGE|SMOKE GRENADE|STUN|EMP|GAS GRENADE|BARBED|PROXIMITY/i;

// What a kill was made with: 'gun', 'melee' or 'gadget' (explosions, fire, gas, launchers, lasers...).
function killKind(damageType) {
  if (!damageType) return null;
  if (MELEE_TYPES.has(damageType)) return 'melee';
  if (damageType === 'bullet') return 'gun';
  return NOT_GADGET_TYPES.has(damageType) ? null : 'gadget';
}

// Bullets come from the gun even when a gadget slot is selected (Glaz's flip sight, for one), and a
// grenade can go off after the gun is back out.
function weaponForKill(k, loadout) {
  const gadgetSlot = k.slot === 'primary_gadget' || k.slot === 'secondary_gadget' || k.slot === 'team_gadget';
  if (k.damageType === 'bullet' && gadgetSlot && loadout) return weaponName(SLOT_TO_LOADOUT.primary_weapon(loadout)) || k.weapon;
  if (MELEE_TYPES.has(k.damageType)) return 'Melee';
  if (killKind(k.damageType) === 'gadget' && loadout) {
    if (gadgetSlot && k.slot !== 'team_gadget') return weaponName(SLOT_TO_LOADOUT[k.slot](loadout)) || k.weapon;
    const second = SLOT_TO_LOADOUT.secondary_gadget(loadout);
    if (k.damageType === 'explosive' && second && THROWN.test(second)) return weaponName(second);
    return weaponName(SLOT_TO_LOADOUT.primary_gadget(loadout)) || k.weapon;
  }
  return k.weapon;
}

const norm = (x) => String(x || '').trim().toLowerCase();

function mergeWindows(wins, gapMs) {
  const sorted = wins.filter((w) => w[1] > w[0]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const w of sorted) {
    const last = out[out.length - 1];
    if (last && w[0] - last[1] <= gapMs) last[1] = Math.max(last[1], w[1]);
    else out.push([w[0], w[1]]);
  }
  return out;
}

function highlightTitle({ kills, headshots, ace, clutch, objectives, death, reasons = [], picked = [], named = [] }) {
  const parts = [];
  if (clutch) parts.push(`Clutch 1v${clutch.vs}`);
  if (ace) parts.push('Ace');
  else if (kills >= 2) parts.push(`${kills}K`);
  const one = picked.length === 1 ? picked[0] : null;
  if (!parts.length && reasons.includes('melee')) parts.push(picked.filter((k) => k.kind === 'melee').length > 1 ? 'Knife kills' : 'Knife kill');
  else if (!parts.length && reasons.includes('gadget')) parts.push(one && one.weapon ? `${one.weapon} kill` : 'Gadget kill');
  else if (!parts.length && reasons.includes('weapon')) parts.push(one && one.weapon ? `${one.weapon} kill` : 'Weapon kills');
  else if (!parts.length && reasons.includes('longshot')) parts.push(one && one.distance != null ? `Long shot, ${Math.round(one.distance)} m` : 'Long shots');
  else if (!parts.length && reasons.includes('opening')) parts.push('Opening kill');
  if (!parts.length && named.length) parts.push(named[0].byMe ? `Killed ${named[0].victim}` : `${named[0].victim} died`);
  if (!parts.length) {
    if (kills === 1) parts.push(headshots ? 'Headshot' : 'Kill');
    else if (objectives && objectives.length) parts.push(objectives[0].type === 'defuse' ? 'Defuse' : 'Plant');
    else if (death) parts.push('Death');
    else parts.push('Highlight');
  }
  return parts.join(' · ');
}

class MatchTracker extends EventEmitter {
  constructor(rules = {}) {
    super();
    this.setRules(rules);
    this.resetMatch();
  }

  setRules(rules) {
    this.rules = {
      ...DEFAULT_RULES,
      ...rules,
      triggers: { ...DEFAULT_RULES.triggers, ...(rules.triggers || {}) },
    };
  }

  resetMatch() {
    this.match = null;
    this.players = new Map();
    this.localId = null;
    this.round = null;
    this.roundCount = 0;
    this.phase = null;
    this.streak = null;
    this.localKills = null;
  }

  local() {
    return this.localId == null ? null : this.players.get(this.localId) || null;
  }

  isEnemy(p) {
    const me = this.local();
    if (me && p.team != null && me.team != null) return p.team !== me.team;
    return !!p.isEnemy;
  }

  // One overlay event. `live` is false while catching up on a match that started before the app.
  handle(ev, live = true) {
    const c = ev.content || {};
    const t = ev.creationTime || Date.now();
    switch (ev.type) {
      case 'match_started': this.onMatchStarted(c, t); break;
      case 'match_ended': this.onMatchEnded(t, live); break;
      case 'map_changed': if (this.match && c.map) this.match.map = titleCase(c.map.name && c.map.name.value); break;
      case 'player_joined': this.onJoined(c); break;
      case 'player_left': this.onLeft(c); break;
      case 'player_operator_changed': this.setPlayer(c.playerId, { operator: c.operatorName && c.operatorName.value ? titleCase(c.operatorName.value) : null }); break;
      case 'player_loadout_changed': this.setPlayer(c.playerId, { loadout: c.loadout || null }); break;
      case 'player_equipped_item_changed': this.setPlayer(c.playerId, { slot: c.slot }); break;
      case 'player_location_changed': this.setPlayer(c.playerId, { location: c.locationName || null }); break;
      case 'player_side_changed': this.setPlayer(c.playerId, { side: c.side }); break;
      case 'player_team_changed': if (c.team != null) this.setPlayer(c.playerId, { team: c.team }); break;
      case 'phase_changed': this.onPhase(c.phase, t); break;
      case 'player_died': this.onDied(c, t, live); break;
      case 'player_kills_changed': this.onKillsChanged(c, t); break;
      case 'player_downed': this.onDowned(c, t); break;
      case 'defuser_planted': this.onPlant(t); this.onObjective('plant', c, t); break;
      case 'defuser_sabotaged': this.onObjective('defuse', c, t); break;
      case 'round_ended': this.onRoundEnded(c, t, live); break;
      default: break;
    }
    if (this.match && this.match.isRoundBased === false) this.tick(t, live);
    if (live) this.emit('changed');
  }

  onMatchStarted(c, t) {
    this.resetMatch();
    this.match = {
      id: c.matchId || null,
      map: titleCase(c.map && c.map.name && c.map.name.value),
      mode: titleCase(c.gameMode),
      type: titleCase(c.gameType && c.gameType.value),
      isRoundBased: c.isRoundBased !== false,
      startedAt: t,
    };
    this.roundCount = Number.isInteger(c.currentRoundIndex) ? c.currentRoundIndex : 0;
  }

  onMatchEnded(t, live) {
    const roundBased = !this.match || this.match.isRoundBased !== false;
    if (roundBased && this.round && !this.round.ended && (this.round.kills.length || this.round.counter.length || this.round.objectives.length)) {
      // The match ended (or we left) mid-round: judge what we have.
      this.round.ended = true;
      this.round.endedAt = t;
      if (live) this.judgeRound(this.round);
    }
    this.finishStreak(live);
    if (this.match) this.emit('match-ended', { ...this.match });
    this.resetMatch();
  }

  onJoined(c) {
    // Ids are sometimes reassigned; drop the old entry for the same profile.
    for (const [id, p] of this.players) {
      if (id !== c.playerId && p.profileId && p.profileId === c.profileId) {
        this.players.delete(id);
        if (this.round) this.round.alive.delete(id);
        if (this.localId === id) this.localId = null;
      }
    }
    const prev = this.players.get(c.playerId) || {};
    const p = {
      ...prev,
      id: c.playerId,
      name: c.username || c.pcUsername || prev.name || `Player ${c.playerId}`,
      profileId: c.profileId || prev.profileId || null,
      team: c.team != null ? c.team : prev.team,
      side: c.side || prev.side || null,
      isEnemy: !!c.isEnemy,
      isLocal: !!c.isLocalPlayer,
      isBot: !!c.isBot,
      left: false,
    };
    this.players.set(c.playerId, p);
    if (p.isLocal) {
      this.localId = c.playerId;
      if (this.localKills == null) this.localKills = (c.matchStats && c.matchStats.kills) || 0;
    }
  }

  onKillsChanged(c, t) {
    if (!this.match || c.playerId !== this.localId || !Number.isFinite(c.kills)) return;
    const prev = this.localKills == null ? c.kills : this.localKills;
    this.localKills = c.kills;
    const inc = c.kills - prev;
    if (inc <= 0 || inc > 5 || this.match.isRoundBased === false) return;
    const r = this.ensureRound(t);
    for (let i = 0; i < inc; i++) r.counter.push(t);
  }

  onLeft(c) {
    const p = this.players.get(c.playerId);
    if (p) p.left = true;
    if (this.round && !this.round.ended) {
      this.round.alive.delete(c.playerId);
    }
  }

  setPlayer(id, patch) {
    if (id == null) return;
    const p = this.players.get(id) || { id, name: `Player ${id}` };
    Object.assign(p, patch);
    this.players.set(id, p);
  }

  onPhase(phase, t) {
    this.phase = phase;
    if ((phase === 'prep' || phase === 'action') && (!this.round || this.round.ended)) this.startRound(t);
    // When the action phase began, for the round clock (3:00 down, or 0:45 once the defuser is in).
    if (phase === 'action' && this.round && !this.round.ended && this.round.actionAt == null) this.round.actionAt = t;
  }

  // The round's first defuser plant, by anyone: the round clock then counts the defuser's time.
  onPlant(t) {
    if (!this.match) return;
    const r = this.ensureRound(t);
    if (r.plantAt == null) r.plantAt = t;
  }

  startRound(t) {
    const me = this.local();
    const alive = new Set();
    let mates = 0;
    let enemies = 0;
    for (const [id, p] of this.players) {
      if (p.left || (p.team !== 0 && p.team !== 1)) continue;
      alive.add(id);
      if (id === this.localId) continue;
      if (this.isEnemy(p)) enemies++;
      else mates++;
    }
    this.roundCount++;
    this.round = {
      no: this.roundCount,
      startedAt: t,
      alive,
      matesAtStart: mates,
      enemiesAtStart: enemies,
      kills: [],
      deaths: [], // every death in the round: {t, victim, victimOperator, killer, byMe, enemy, headshot}
      hits: [], // the round's damage to enemies and to you, filled when the round ends
      counter: [],
      downs: [],
      objectives: [],
      death: null,
      clutch: null,
      ended: false,
      endedAt: null,
      won: null,
      side: me ? me.side : null,
      operator: me ? me.operator : null,
    };
    this.emit('round-started', { no: this.round.no });
  }

  ensureRound(t) {
    if (!this.round || this.round.ended) this.startRound(t);
    return this.round;
  }

  onDied(c, t, live) {
    if (!this.match) return;
    const r = this.ensureRound(t);
    const victim = this.players.get(c.playerId);
    const killer = this.players.get(c.instigatorPlayerId);
    r.alive.delete(c.playerId);
    r.deaths.push({
      t,
      victimId: c.playerId,
      killerId: c.instigatorPlayerId != null ? c.instigatorPlayerId : null,
      victim: victim ? victim.name : null,
      victimOperator: victim ? victim.operator || null : null,
      killer: killer ? killer.name : null,
      byMe: c.instigatorPlayerId === this.localId && c.playerId !== this.localId,
      enemy: victim ? this.isEnemy(victim) : null,
      headshot: !!c.headshot,
    });
    if (this.match.isRoundBased === false) this.namedDeathOutsideRounds(r.deaths[r.deaths.length - 1], live);
    if (c.playerId === this.localId) {
      r.death = { t, by: killer ? killer.name : null, byOperator: killer ? killer.operator : null, headshot: !!c.headshot };
      this.emit('death', r.death);
    } else if (c.instigatorPlayerId === this.localId && victim && this.isEnemy(victim)) {
      const me = this.local();
      const kill = {
        t,
        victim: victim.name,
        victimId: victim.id,
        victimOperator: victim.operator || null,
        victimBot: !!victim.isBot,
        headshot: !!c.headshot,
        weapon: weaponOf(me),
        slot: me ? me.slot || null : null,
        operator: me ? me.operator || null : null,
        location: me && me.location ? me.location : null,
        opening: r.deaths.length === 1,
      };
      r.kills.push(kill);
      this.emit('kill', kill);
      if (this.match.isRoundBased === false) this.addToStreak(kill, live);
    }
    this.checkClutch(t);
  }

  onDowned(c, t) {
    if (!this.match) return;
    const r = this.ensureRound(t);
    if (c.instigatorPlayerId === this.localId) r.downs.push({ t, victimId: c.playerId });
  }

  onObjective(type, c, t) {
    if (!this.match || c.playerId !== this.localId) return;
    const r = this.ensureRound(t);
    r.objectives.push({ t, type });
    this.emit('objective', { t, type });
  }

  checkClutch(t) {
    const r = this.round;
    if (!r || r.clutch || this.localId == null || !r.alive.has(this.localId) || r.matesAtStart < 1) return;
    let mates = 0;
    let enemies = 0;
    for (const id of r.alive) {
      if (id === this.localId) continue;
      const p = this.players.get(id);
      if (!p) continue;
      if (this.isEnemy(p)) enemies++;
      else mates++;
    }
    if (mates === 0 && enemies >= 1) r.clutch = { t, vs: enemies };
  }

  onRoundEnded(c, t, live) {
    if (!this.match) return;
    const r = this.round && !this.round.ended ? this.round : null;
    if (!r) return;
    r.ended = true;
    r.endedAt = t;
    const rd = c.roundData || {};
    if (Number.isInteger(rd.index)) r.no = rd.index + 1;
    const me = this.local();
    if (me && me.team != null && rd['team' + me.team]) {
      const team = rd['team' + me.team];
      r.won = WIN_STATES.has(team.state);
      r.side = team.role || r.side;
    }
    for (const pl of c.players || []) {
      const p = this.players.get(pl.playerId);
      if (!p) continue;
      if (pl.operatorName && pl.operatorName.value) p.operator = titleCase(pl.operatorName.value);
      if (pl.loadout) p.loadout = pl.loadout;
    }
    // The round's players, for the names, operators and guns in the damage report.
    const ids = (c.players || []).map((pl) => pl.playerId).filter((id) => this.players.has(id));
    if (!ids.length) for (const [id, p] of this.players) if (!p.left && (p.team === 0 || p.team === 1)) ids.push(id);
    const lived = new Map((c.players || []).map((pl) => [pl.playerId, pl.finalLifeState ? pl.finalLifeState !== 'dead' : null]));
    r.players = ids.map((id) => {
      const p = this.players.get(id);
      return { id, name: p.name || null, op: p.operator || null, enemy: id === this.localId ? false : this.isEnemy(p), me: id === this.localId, guns: gunsOf(p.loadout), alive: lived.has(id) ? lived.get(id) : null };
    });
    if (me) r.operator = me.operator || r.operator;
    // Hit details for each kill from the round's damage log.
    const dmg = Array.isArray(c.damageEvents) ? c.damageEvents : [];
    let dealt = 0;
    for (const d of dmg) if (d.instigatorPlayerId === this.localId && d.damageTeamType === 'enemy') dealt += d.damageAmount || 0;
    r.damage = dealt;
    // Which of your items (gun, gadget) made each kill, to name the rest of your hits with them.
    const itemWeapon = new Map();
    for (const k of r.kills) {
      const hits = dmg.filter((d) => d.instigatorPlayerId === this.localId && d.receiverPlayerId === k.victimId && (d.damageTime || 0) <= k.t + 1000);
      const last = hits[hits.length - 1];
      k.hits = hits.length;
      if (last) {
        k.hitZone = last.damageHitZone || null;
        k.damageType = last.damageType || null;
        const a = last.damageSourceLocation;
        const b = last.damageHitLocation;
        if (k.damageType === 'bullet' && a && b && Number.isFinite(a.x) && Number.isFinite(b.x)) k.distance = Math.round(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 10) / 10;
        const room = b && b.roomName && b.roomName.value;
        if (room) k.room = cleanRoom(room);
      }
      if (!k.weapon && me) k.weapon = weaponOf(me);
      k.weapon = weaponForKill(k, me && me.loadout);
      k.kind = killKind(k.damageType) || (k.weapon ? 'gun' : null);
      if (!k.operator) k.operator = r.operator || null;
      if (last && last.damageItemId != null && k.weapon) itemWeapon.set(String(last.damageItemId), k.weapon);
    }
    // Your hits, hits on you and hits on enemies (anyone's): the damage report's fights, the credit
    // for kills and the health counter in the clip.
    r.hits = [];
    const all = [];
    for (const d of dmg) {
      const to = this.players.get(d.receiverPlayerId);
      const toMe = d.receiverPlayerId === this.localId;
      const toEnemy = toMe ? false : to ? this.isEnemy(to) : null;
      if (!Number.isFinite(d.damageTime) || !Number.isFinite(d.remainingHealth)) continue;
      const from = this.players.get(d.instigatorPlayerId);
      const a = spot(d.damageSourceLocation);
      const b = spot(d.damageHitLocation);
      const direct = OWN_DAMAGE.has(d.damageType) && a && b;
      const item = d.damageItemId != null ? String(d.damageItemId) : null;
      const hit = {
        t: d.damageTime,
        to: d.receiverPlayerId,
        toName: to ? to.name : null,
        toOperator: to ? to.operator || null : null,
        from: d.instigatorPlayerId,
        fromName: from ? from.name : null,
        fromOperator: from ? from.operator || null : null,
        byMe: d.instigatorPlayerId === this.localId,
        fromEnemy: from ? this.isEnemy(from) : null,
        toMe,
        toEnemy,
        tt: d.damageTeamType || null,
        amount: d.damageAmount || 0,
        pre: Number.isFinite(d.preDamageHealth) ? d.preDamageHealth : null,
        hp: Math.max(0, d.remainingHealth),
        max: d.maxHealth || 100,
        state: d.healthState || null,
        zone: d.damageHitZone || null,
        type: d.damageType || null,
        // Where it happened: the room each player was in, how far apart and who was higher.
        room: roomOf(d.damageHitLocation),
        fromRoom: roomOf(d.damageSourceLocation),
        dist: direct ? Math.round(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 100) / 100 : null,
        elev: direct && a.z - b.z > 2.5 ? 'above' : direct && b.z - a.z > 2.5 ? 'below' : null,
        item,
        src: d.damageSourceId != null ? String(d.damageSourceId) : null,
        weapon: (d.instigatorPlayerId === this.localId && item && itemWeapon.get(item)) || null,
      };
      // Where a gadget went off, to tell one gadget from another (stats.cc's Round view).
      if (!OWN_DAMAGE.has(d.damageType) && a) hit.sp = [a.x, a.y, a.z].map((v) => Math.round(v * 100) / 100);
      all.push(hit);
      if (toMe || toEnemy || d.instigatorPlayerId === this.localId) r.hits.push(hit);
    }
    // The whole round for the match's file, so a clip can show every round of its match (stats.cc's
    // round picker, Whole lobby and Round views): all its damage, the players, deaths and clock.
    if (this.match && this.match.id) {
      this.emit('round-data', {
        match: { id: this.match.id, map: this.match.map, mode: this.match.mode, type: this.match.type, startedAt: this.match.startedAt },
        round: {
          no: r.no, startedAt: r.startedAt, actionAt: r.actionAt != null ? r.actionAt : null, plantAt: r.plantAt != null ? r.plantAt : null,
          endedAt: t, won: r.won, side: r.side, players: r.players, deaths: deathList(r), hits: all,
        },
      });
    }
    this.emit('round-ended', { no: r.no, won: r.won, kills: r.kills.length });
    if (live && this.match.isRoundBased !== false) this.judgeRound(r);
  }

  // Decides whether a finished round becomes a clip, and which moments it covers.
  judgeRound(r) {
    const R = this.rules;
    const T = R.triggers;
    if (R.skipAiMatches && this.isAiMatch()) return;
    const kills = r.kills.concat(inferredKills(r.kills, r.counter)).sort((a, b) => a.t - b.t);
    const headshots = kills.filter((k) => k.headshot).length;
    const ace = kills.length >= 5 || (r.enemiesAtStart >= 3 && kills.length >= r.enemiesAtStart);
    const clutch = r.clutch && r.won ? r.clutch : null;

    const reasons = [];
    if (T.ace && ace) reasons.push('ace');
    if (T.clutch && clutch && clutch.vs >= R.clutchMin) reasons.push('clutch');
    if (T.multikill && kills.length >= Math.max(2, R.multikillMin)) reasons.push('multikill');
    if (T.headshot && headshots > 0) reasons.push('headshot');
    if (T.kill && kills.length > 0) reasons.push('kill');
    if (T.objective && r.objectives.length) reasons.push('objective');
    if (T.death && r.death) reasons.push('death');
    // Per-kill triggers: when only these apply, the clip covers just the kills that match them.
    const wanted = new Set((R.weaponList || []).map(norm).filter(Boolean));
    const perKill = [
      ['melee', T.melee, (k) => k.kind === 'melee'],
      ['gadget', T.gadget, (k) => k.kind === 'gadget'],
      ['weapon', T.weapons && wanted.size > 0, (k) => wanted.has(norm(k.weapon))],
      ['longshot', T.longshot, (k) => k.distance != null && k.distance >= (R.longshotMin || 30)],
      ['opening', T.opening, (k) => !!k.opening],
    ];
    const roundWide = reasons.length > 0;
    const picked = new Set();
    for (const [name, on, test] of perKill) {
      if (!on) continue;
      const hit = kills.filter(test);
      if (!hit.length) continue;
      reasons.push(name);
      for (const k of hit) picked.add(k);
    }
    const names = new Set((R.names || []).map(norm).filter(Boolean));
    const named = T.named && names.size ? r.deaths.filter((d) => names.has(norm(d.victim)) && (R.namedBy !== 'me' || d.byMe)) : [];
    if (named.length) reasons.push('named');
    if (!reasons.length) return;
    const pre = R.preRoll * 1000;
    const post = R.postRoll * 1000;
    const shown = roundWide ? kills : kills.filter((k) => picked.has(k));
    const moments = shown.map((k) => ({ t: k.t, type: k.headshot ? 'headshot' : 'kill', kill: k }));
    for (const d of named) if (!d.byMe || !shown.some((k) => Math.abs(k.t - d.t) < 50)) moments.push({ t: d.t, type: 'named', victim: d.victim, by: d.killer });
    if (T.objective) for (const o of r.objectives) moments.push({ t: o.t, type: o.type });
    const wins = moments.map((m) => [m.t - pre, m.t + post]);
    if (reasons.includes('death')) wins.push([r.death.t - pre, r.death.t + 2000]);
    if (reasons.includes('clutch')) {
      const lastAfter = Math.max(clutch.t, ...moments.filter((m) => m.t >= clutch.t).map((m) => m.t));
      const end = Math.min(Math.max(lastAfter + post, Math.min(r.endedAt || lastAfter, lastAfter + 30000)), clutch.t + 120000);
      wins.push([clutch.t - 2000, end]);
    }
    // Your death shows on the timeline when it falls inside the clip.
    const markers = moments.slice();
    if (r.death) markers.push({ t: r.death.t, type: 'death', by: r.death.by });
    if (clutch) markers.push({ t: clutch.t, type: 'clutch', vs: clutch.vs });

    const spans = mergeWindows(wins, R.mergeGap * 1000).map(([start, end]) => ({ start, end }));
    if (!spans.length) return;
    const me = this.local();
    this.emit('highlight', {
      kind: 'round',
      reasons,
      title: highlightTitle({ kills: kills.length, headshots, ace, clutch, objectives: r.objectives, death: reasons.includes('death') && !kills.length, reasons, picked: shown, named }),
      spans,
      markers: markers.sort((a, b) => a.t - b.t),
      tags: {
        kills: kills.length,
        headshots,
        ace,
        clutch: clutch ? `1v${clutch.vs}` : null,
        objective: r.objectives.map((o) => o.type),
        death: !!r.death,
        won: r.won,
        melee: kills.filter((k) => k.kind === 'melee').length,
        gadget: kills.filter((k) => k.kind === 'gadget').length,
        longest: kills.reduce((m, k) => (k.distance != null && k.distance > m ? k.distance : m), 0) || null,
        opening: kills.some((k) => k.opening),
        named: named.map((d) => d.victim),
      },
      match: this.match ? { ...this.match } : null,
      round: { no: r.no, side: r.side, won: r.won, damage: r.damage || 0, actionAt: r.actionAt != null ? r.actionAt : null, plantAt: r.plantAt != null ? r.plantAt : null },
      // The whole round's fights, as stats.cc's damage report shows them.
      hits: r.hits.slice(),
      players: r.players || [],
      deaths: deathList(r),
      player: { name: me ? me.name : null, operator: r.operator || (me && me.operator) || null, weapon: (kills[0] && kills[0].weapon) || weaponOf(me) },
      kills: kills.map((k) => ({ ...k })),
    });
  }

  isAiMatch() {
    const t = `${(this.match && this.match.type) || ''} ${(this.match && this.match.mode) || ''}`.toLowerCase();
    return /\bai\b|versus ai|training/.test(t);
  }

  // Named players in modes without rounds: a short clip around each death you did not cause
  // (your own kills come with the streak).
  namedDeathOutsideRounds(d, live) {
    const R = this.rules;
    if (!live || !R.triggers.named || !d.victim || d.byMe || R.namedBy === 'me') return;
    const names = new Set((R.names || []).map(norm).filter(Boolean));
    if (!names.has(norm(d.victim))) return;
    const me = this.local();
    this.emit('highlight', {
      kind: 'streak',
      reasons: ['named'],
      title: `${d.victim} died`,
      spans: [{ start: d.t - R.preRoll * 1000, end: d.t + R.postRoll * 1000 }],
      markers: [{ t: d.t, type: 'named', victim: d.victim, by: d.killer }],
      tags: { kills: 0, headshots: 0, ace: false, clutch: null, objective: [], death: false, won: null, named: [d.victim] },
      match: this.match ? { ...this.match } : null,
      round: null,
      player: { name: me ? me.name : null, operator: me ? me.operator : null, weapon: null },
      kills: [],
    });
  }

  // ---- modes without rounds: clip kill streaks
  addToStreak(kill, live) {
    const gap = this.rules.mergeGap * 1000;
    if (this.streak && kill.t - this.streak.last <= gap) {
      this.streak.kills.push(kill);
      this.streak.last = kill.t;
    } else {
      this.finishStreak(live);
      this.streak = { kills: [kill], last: kill.t };
    }
  }

  tick(now, live = true) {
    if (!this.streak) return;
    const wait = Math.max(this.rules.mergeGap, this.rules.postRoll) * 1000 + 500;
    if (now - this.streak.last > wait) this.finishStreak(live);
  }

  finishStreak(live) {
    const s = this.streak;
    this.streak = null;
    if (!s || !live) return;
    const R = this.rules;
    const T = R.triggers;
    if (R.skipAiMatches && this.isAiMatch()) return;
    const kills = s.kills;
    const headshots = kills.filter((k) => k.headshot).length;
    const reasons = [];
    if (T.multikill && kills.length >= Math.max(2, R.multikillMin)) reasons.push('multikill');
    if (T.headshot && headshots) reasons.push('headshot');
    if (T.kill) reasons.push('kill');
    const wanted = new Set((R.weaponList || []).map(norm).filter(Boolean));
    if (T.weapons && kills.some((k) => wanted.has(norm(k.weapon)))) reasons.push('weapon');
    const names = new Set((R.names || []).map(norm).filter(Boolean));
    if (T.named && kills.some((k) => names.has(norm(k.victim)))) reasons.push('named');
    if (!reasons.length) return;
    const wins = kills.map((k) => [k.t - R.preRoll * 1000, k.t + R.postRoll * 1000]);
    const spans = mergeWindows(wins, R.mergeGap * 1000).map(([start, end]) => ({ start, end }));
    const me = this.local();
    this.emit('highlight', {
      kind: 'streak',
      reasons,
      title: highlightTitle({ kills: kills.length, headshots }),
      spans,
      markers: kills.map((k) => ({ t: k.t, type: k.headshot ? 'headshot' : 'kill', kill: k })),
      tags: { kills: kills.length, headshots, ace: false, clutch: null, objective: [], death: false, won: null },
      match: this.match ? { ...this.match } : null,
      round: null,
      player: { name: me ? me.name : null, operator: me ? me.operator : null, weapon: kills[0].weapon },
      kills: kills.map((k) => ({ ...k })),
    });
  }

  // For the status screen.
  snapshot() {
    const me = this.local();
    const r = this.round;
    let mates = null;
    let enemies = null;
    if (r && !r.ended) {
      mates = 0;
      enemies = 0;
      for (const id of r.alive) {
        const p = this.players.get(id);
        if (!p) continue;
        if (id === this.localId) continue;
        if (this.isEnemy(p)) enemies++;
        else mates++;
      }
    }
    return {
      match: this.match,
      phase: this.phase,
      me: me ? { name: me.name, operator: me.operator || null, side: me.side || null, weapon: weaponOf(me), alive: r && !r.ended ? r.alive.has(this.localId) : null } : null,
      round: r
        ? { no: r.no, ended: r.ended, kills: r.kills.length, headshots: r.kills.filter((k) => k.headshot).length, clutch: r.clutch, won: r.won, matesAlive: mates, enemiesAlive: enemies }
        : null,
      players: this.players.size,
    };
  }
}

module.exports = { MatchTracker, DEFAULT_RULES, mergeWindows, highlightTitle, WIN_STATES, killKind, weaponForKill, deathList };
