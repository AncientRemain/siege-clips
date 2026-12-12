'use strict';
// Prints what the tracker sees from the overlay's live log, without recording anything.
//   node tools/watch-live.js
const { OverlayFeed } = require('../src/overlay-feed');
const { MatchTracker } = require('../src/match-tracker');

const feed = new OverlayFeed();
const tracker = new MatchTracker();
const ts = () => new Date().toLocaleTimeString();
const lag = (t) => `${Date.now() - t} ms after the game event`;

feed.on('file', (f) => console.log(ts(), 'reading', f));
feed.on('caught-up', (n) => console.log(ts(), `caught up on ${n} events of the match in progress`, JSON.stringify(tracker.snapshot())));
feed.on('error', (e) => console.log(ts(), 'feed error', e.message));
feed.on('event', (ev, live) => {
  tracker.handle(ev, live);
  if (!live) return;
  if (['match_started', 'match_ended', 'round_ended', 'map_changed'].includes(ev.type)) console.log(ts(), ev.type, lag(ev.creationTime));
  if (ev.type === 'phase_changed') console.log(ts(), 'phase', ev.content.phase);
});
tracker.on('kill', (k) => console.log(ts(), 'KILL', k.headshot ? 'headshot' : '', k.weapon || '', lag(k.t)));
tracker.on('death', (d) => console.log(ts(), 'death', lag(d.t)));
tracker.on('highlight', (h) => console.log(ts(), 'HIGHLIGHT', h.title, h.reasons.join(','), h.spans.map((s) => `${((s.end - s.start) / 1000).toFixed(1)}s`).join('+'), JSON.stringify(h.kills.map((k) => [k.weapon, k.headshot, k.distance, k.room]))));
feed.start();
setInterval(() => tracker.tick(Date.now()), 1000);
