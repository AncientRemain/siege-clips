'use strict';
// Runs saved overlay logs through the match tracker and prints what would have been clipped.
//   node tools/replay-logs.js [log files or folder]   (default: every overlayed-*.log of the stats.cc overlay)
const fs = require('fs');
const path = require('path');
const { parseLine } = require('../src/overlay-feed');
const { MatchTracker } = require('../src/match-tracker');

function logFiles(args) {
  const out = [];
  const roots = args.length ? args : [path.join(process.env.APPDATA, 'overlayed', 'apps')];
  for (const root of roots) {
    const st = fs.statSync(root);
    if (st.isFile()) { out.push(root); continue; }
    const walk = (d) => {
      for (const n of fs.readdirSync(d)) {
        const f = path.join(d, n);
        if (fs.statSync(f).isDirectory()) walk(f);
        else if (/^overlayed-\d{4}-\d{2}-\d{2}\.log$/.test(n)) out.push(f);
      }
    };
    walk(root);
  }
  return out.sort();
}

const files = logFiles(process.argv.slice(2));
const tracker = new MatchTracker();
let match = null;
const totals = { matches: 0, highlights: 0, kills: 0, aces: 0, clutches: 0, multi: 0, seconds: 0, killsSeen: 0, killsCounter: 0 };
let lastKillsCounter = 0;

tracker.on('kill', () => { totals.killsSeen++; });
tracker.on('highlight', (h) => {
  const secs = h.spans.reduce((s, x) => s + (x.end - x.start) / 1000, 0);
  totals.highlights++;
  totals.seconds += secs;
  totals.kills += h.tags.kills;
  if (h.tags.ace) totals.aces++;
  if (h.tags.clutch) totals.clutches++;
  if (h.tags.kills >= 2) totals.multi++;
  const ks = h.kills.map((k) => `${k.headshot ? 'HS ' : ''}${k.weapon || '?'}${k.distance != null ? ` ${k.distance}m` : ''}`).join(', ');
  console.log(`   R${h.round ? h.round.no : '-'} ${h.title.padEnd(18)} ${String(h.spans.length).padStart(1)} span ${secs.toFixed(1).padStart(5)}s  ${h.player.operator || '?'}  [${ks}]${h.round && h.round.won != null ? (h.round.won ? '  won' : '  lost') : ''}`);
});

for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const ev = parseLine(line);
    if (!ev) continue;
    if (ev.type === 'match_started') {
      totals.matches++;
      const c = ev.content;
      match = `${c.map && c.map.name && c.map.name.value} / ${c.gameMode} / ${c.gameType && c.gameType.value}`;
      console.log(`\n${path.basename(f)}  ${new Date(ev.creationTime).toISOString().slice(0, 16)}  ${match}`);
      lastKillsCounter = 0;
    }
    if (ev.type === 'player_kills_changed' && ev.content.playerId === tracker.localId) lastKillsCounter = ev.content.kills;
    if (ev.type === 'match_ended') totals.killsCounter += lastKillsCounter;
    tracker.handle(ev, true);
  }
}
console.log('\nTOTALS', totals);
