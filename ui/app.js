'use strict';
/* Siege Clips pages. Plain DOM; data comes from the local server (src/server.js). The same pages
   show in the Siege Clips window and, with ?embed=1, as the Clips page over the stats.cc window. */

// ---------------------------------------------------------------- basics
const qs = new URLSearchParams(location.search);
const TOKEN = qs.get('t') || sessionStorage.getItem('sc-token') || '';
const EMBED = qs.get('embed') === '1';
if (qs.get('t')) {
  sessionStorage.setItem('sc-token', TOKEN);
  history.replaceState(null, '', `/${EMBED ? '?embed=1' : ''}${location.hash}`);
}
document.body.classList.toggle('embed', EMBED);

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: { 'x-token': TOKEN, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error || res.statusText);
  return data;
}
const mediaUrl = (c) => `/media/${c.id}?t=${TOKEN}`;
const thumbUrl = (c) => (c.thumb ? `/thumb/${c.id}?t=${TOKEN}&v=${c.createdAt}` : null);

const ICONS = {
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  folder: '<path d="M3 7.5A2 2 0 0 1 5 5.5h4l2 2h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6 7l1 12.5h10L18 7M10 11v5M14 11v5"/>',
  play: '<path d="M7.5 5v14l11.5-7z"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14"/>',
  back: '<path d="M14.5 6l-6 6 6 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  layers: '<path d="M12 4l9 5-9 5-9-5z"/><path d="M3 14l9 5 9-5"/>',
  dot: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>',
  bookmark: '<path d="M7 4h10v16l-5-3.5L7 20z"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  export: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 14v5h14v-5"/>',
  up: '<path d="M6 14l6-6 6 6"/>',
  down: '<path d="M6 10l6 6 6-6"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  repeat: '<path d="M17 3l3 3-3 3"/><path d="M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3"/><path d="M20 13v2a3 3 0 0 1-3 3H4"/>',
  heart: '<path d="M12 19.5s-7.5-4.6-7.5-10.2A4.1 4.1 0 0 1 12 7a4.1 4.1 0 0 1 7.5 2.3c0 5.6-7.5 10.2-7.5 10.2z"/>',
  fwd: '<path d="M9.5 6l6 6-6 6"/>',
  prev: '<path d="M6.5 5.5v13"/><path d="M18 6.5v11l-8-5.5z"/>',
  next: '<path d="M17.5 5.5v13"/><path d="M6 6.5v11l8-5.5z"/>',
  volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.6a7.7 7.7 0 0 1 0 10.8"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  team: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.6-3.2 2.7-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.5" cy="9.5" r="2.5"/><path d="M16.2 14.2c2.4.1 3.9 1.7 4.4 4.3"/>',
};
const iconHtml = (name) => `<svg class="i" viewBox="0 0 24 24">${ICONS[name] || ''}</svg>`;
function ic(name) {
  const t = document.createElement('template');
  t.innerHTML = iconHtml(name);
  return t.content.firstChild;
}

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (['value', 'checked', 'disabled', 'selected'].includes(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

// replaceChildren would print null as text.
function fill(el, ...kids) {
  el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
  return el;
}

const pad = (n, w = 2) => String(n).padStart(w, '0');
function fmtDur(s) {
  s = Math.max(0, Math.round(s || 0));
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
function fmtTime(s) {
  s = Math.max(0, s || 0);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}
function parseTime(str) {
  const t = String(str).trim();
  if (!t) return NaN;
  const parts = t.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return NaN;
  return parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0];
}
const GIB = 1024 ** 3;
// Sizes as Windows shows them (1024-based), the same units as the storage limit.
const fmtSize = (b) => (b >= 1024 * GIB ? `${(b / (1024 * GIB)).toFixed(2)} TB` : b >= GIB ? `${(b / GIB).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`);
function fmtClock(ms) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function dayLabel(ms) {
  const [big, small] = dayParts(ms);
  return big === 'Today' || big === 'Yesterday' ? big : `${big}, ${small}`;
}
// ['Wednesday', 'Dec 9'] or ['Today', 'Dec 11'], for stats.cc-style day headings.
function dayParts(ms) {
  const d = new Date(ms);
  const today = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86400000);
  const small = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
  if (diff === 0) return ['Today', small];
  if (diff === 1) return ['Yesterday', small];
  return [d.toLocaleDateString(undefined, { weekday: 'long' }), small];
}
function fmtWhen(ms) {
  const label = dayLabel(ms);
  return label === 'Today' ? fmtClock(ms) : `${new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${fmtClock(ms)}`;
}
function ago(ms) {
  if (!ms) return 'never';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

function clipMeta(c) {
  if (c.kind === 'montage') return `Montage of ${(c.sourceIds || []).length} clips`;
  const bits = [];
  if (c.match && c.match.map) bits.push(c.match.map);
  if (c.round && c.round.no) bits.push(`Round ${c.round.no}`);
  if (c.player && c.player.operator) bits.push(c.player.operator);
  if (c.player && c.player.weapon) bits.push(c.player.weapon);
  if (c.kind === 'export') bits.unshift('Edit');
  return bits.join(' · ') || (c.kind === 'manual' ? 'Manual clip' : '');
}

// ---------------------------------------------------------------- operators and weapons
const A = window.Arsenal;
function glyph(cls) {
  if (!cls || !A.GLYPHS[cls]) return null;
  const t = document.createElement('template');
  t.innerHTML = `<svg class="gl" viewBox="0 0 48 20" aria-hidden="true">${A.GLYPHS[cls].map((d) => `<path d="${d}" fill-rule="evenodd"/>`).join('')}</svg>`;
  return t.content.firstChild;
}
const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M5 20.5c.8-3.8 3.6-5.8 7-5.8s6.2 2 7 5.8z"/></svg>';
// The operator's icon from stats.cc, or their first letters when there is none.
function opIcon(name, size = 's') {
  const none = () => h('span', { class: `op ${size} none`, title: name || 'Unknown operator', html: name ? null : PERSON }, name ? name.slice(0, 2) : null);
  const slug = name ? A.opSlug(name) : '';
  if (!slug) return none();
  const img = h('img', { class: `op ${size}`, src: `/opicon/${slug}.svg?t=${TOKEN}`, alt: name, title: name, draggable: 'false' });
  img.addEventListener('error', () => img.replaceWith(none()), { once: true });
  return img;
}
const ZONES = { head: 'Head', neck: 'Neck', upper_torso: 'Chest', lower_torso: 'Stomach', crotch: 'Hip' };
function zoneName(z) {
  if (!z || z === 'invalid') return null;
  return ZONES[z] || (/arm|hand/.test(z) ? 'Arm' : /thigh|calf|foot/.test(z) ? 'Leg' : null);
}
// Like the game's kill feed: your operator, what you used, who you killed.
function killFeed(k, mine) {
  const g = A.glyphFor(k);
  return h('span', { class: `feed${k.headshot ? ' hs' : ''}` },
    opIcon(k.operator || mine),
    g ? h('span', { class: 'gl-w', title: k.weapon || A.CLASS_NAMES[g] }, glyph(g)) : null,
    opIcon(k.victimOperator));
}
function cardMeta(c) {
  if (c.kind === 'montage') return `Montage of ${(c.sourceIds || []).length} clips`;
  const bits = [];
  if (c.kind === 'export') bits.push('Edit');
  if (c.match && c.match.map) bits.push(c.match.map);
  if (c.round && c.round.no) bits.push(`Round ${c.round.no}`);
  if (c.round && c.round.won != null) bits.push(h('span', { class: c.round.won ? 'good' : 'bad' }, c.round.won ? 'Won' : 'Lost'));
  if (!bits.length && c.kind === 'manual') bits.push('Manual clip');
  return bits.flatMap((b, i) => (i ? [' · ', b] : [b]));
}
// Bottom of a library card: your operator and weapon, then the operators you killed.
function cardStrip(c) {
  const kills = c.kills || [];
  const mine = c.player && c.player.operator;
  if (!kills.length && !mine) return null;
  const count = new Map();
  for (const k of kills) if (k.weapon) count.set(k.weapon, (count.get(k.weapon) || 0) + 1);
  const top = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  const topKill = top ? kills.find((k) => k.weapon === top[0]) : null;
  const weapon = top ? top[0] : c.player && c.player.weapon;
  const g = topKill ? A.glyphFor(topKill) : weapon ? A.glyphFor({ weapon }) : null;
  const shown = kills.slice(0, 5);
  return h('div', { class: 'strip' },
    mine ? opIcon(mine) : null,
    g ? glyph(g) : null,
    weapon ? h('span', { class: 'wname' }, weapon, count.size > 1 ? h('span', { class: 'faint' }, ` +${count.size - 1}`) : null) : null,
    h('span', { class: 'spacer' }),
    shown.length ? h('span', { class: 'victims' }, shown.map((k) => h('span', { class: `v${k.headshot ? ' hs' : ''}`, title: `${k.victimOperator || 'Unknown'}${k.headshot ? ', headshot' : ''}` }, opIcon(k.victimOperator)))) : null,
    kills.length > shown.length ? h('span', { class: 'more' }, `+${kills.length - shown.length}`) : null);
}
function matchHead(run) {
  const m = run.match || {};
  const kills = run.items.reduce((a, c) => a + ((c.kind === 'auto' && c.tags && c.tags.kills) || 0), 0);
  const ops = [...new Set(run.items.map((c) => c.player && c.player.operator).filter(Boolean))];
  return h('div', { class: 'match-head' },
    h('b', null, m.map || 'Match'),
    h('span', { class: 'sub' }, [m.type, m.mode].filter(Boolean).join(' · ')),
    m.startedAt ? h('span', { class: 'sub' }, `Started ${fmtClock(m.startedAt)}`) : null,
    h('span', { class: 'spacer' }),
    ops.length ? h('span', { class: 'ops' }, ops.slice(0, 6).map((o) => opIcon(o))) : null,
    h('span', { class: 'sub' }, `${run.items.length} clip${run.items.length === 1 ? '' : 's'}${kills ? ` · ${kills} kill${kills === 1 ? '' : 's'}` : ''}`));
}

// ---------------------------------------------------------------- state
const S = {
  state: null,
  settings: null,
  clips: [],
  filter: 'all',
  q: '',
  map: '',
  op: '',
  weapon: '',
  sort: 'new',
  period: 'all',
  selected: new Set(),
  jobs: new Map(),
  montage: [],
};
const main = document.getElementById('main');
const scroller = document.getElementById('scroll');
let cleanup = null; // called when leaving a view

const FILTERS = [
  ['all', 'All', () => true],
  ['fav', 'Favorites', (c) => c.favorite],
  ['ace', 'Aces', (c) => c.tags && c.tags.ace],
  ['clutch', 'Clutches', (c) => c.tags && !!c.tags.clutch],
  ['multi', 'Multi-kills', (c) => c.kind === 'auto' && c.tags && c.tags.kills >= 2],
  ['hs', 'Headshots', (c) => c.tags && c.tags.headshots > 0],
  ['knife', 'Knife', (c) => c.tags && c.tags.melee > 0],
  ['gadget', 'Gadget', (c) => c.tags && c.tags.gadget > 0],
  ['long', 'Long shots', (c) => (c.reasons || []).includes('longshot') || (c.tags && c.tags.longest >= 30)],
  ['opening', 'Opening kills', (c) => c.tags && c.tags.opening],
  ['named', 'Players', (c) => c.tags && c.tags.named && c.tags.named.length > 0],
  ['manual', 'Manual', (c) => c.kind === 'manual'],
  ['edits', 'Edits', (c) => c.kind === 'export' || c.kind === 'montage'],
];

function route() {
  const parts = (location.hash || '#/').replace(/^#\/?/, '').split('/');
  return { view: parts[0] || 'clips', arg: parts[1] ? decodeURIComponent(parts[1]) : null };
}

// ---------------------------------------------------------------- header card: page tabs and status
const VIEWS = [['clips', 'Library', '#/'], ['live', 'Live', '#/live'], ['settings', 'Settings', '#/settings']];

function renderHead() {
  const r = route();
  const cur = r.view === 'clip' || r.view === 'montage' ? 'clips' : r.view;
  fill(document.getElementById('head'),
    h('nav', { class: 'tabs' }, VIEWS.map(([view, label, href]) => h('button', {
      class: view === cur ? 'on' : '',
      onclick: () => { if (r.view !== view) location.hash = href; },
    }, label, view === 'clips' ? h('span', { class: 'count' }, S.clips.length) : null))),
    h('div', { class: 'status', id: 'status' }));
  renderStatus();
}

function recorderLine(st) {
  const r = st.recorder;
  if (r.state === 'recording') return ['on', `Recording · ${r.bufferedSec >= 60 ? `${Math.floor(r.bufferedSec / 60)} min` : `${Math.round(r.bufferedSec)} s`} buffered`];
  if (r.state === 'starting') return ['wait', 'Recorder starting'];
  if (r.state === 'error') return ['err', 'Recorder error'];
  return ['', st.gameRunning ? 'Not recording' : 'Waiting for Siege'];
}

function renderStatus() {
  const el = document.getElementById('status');
  const st = S.state;
  if (!el) return;
  if (!st) { fill(el, h('span', { class: 'faint' }, 'Connecting')); return; }
  const [rc, rt] = recorderLine(st);
  const live = st.feed.lastEventAt && Date.now() - st.feed.lastEventAt < 120000;
  const ov = st.overlayRunning ? (live ? ['on', 'Overlay live'] : ['on', 'Overlay running']) : ['err', 'Overlay not running'];
  fill(el,
    st.pending ? h('div', { class: 'state-line' }, h('span', { class: 'dot wait' }), `Saving ${st.pending} clip${st.pending > 1 ? 's' : ''}`) : null,
    h('div', { class: 'state-line' }, h('span', { class: `dot ${rc}` }), rt),
    h('div', { class: 'state-line', title: 'The stats.cc overlay, where kills come from' }, h('span', { class: `dot ${ov[0]}` }), ov[1]),
  );
  const ver = document.getElementById('ver');
  if (ver && st.version && !ver.textContent) ver.textContent = st.version;
}

// ---------------------------------------------------------------- render
// The library keeps its place: coming back from a clip scrolls to where you left it.
let lastView = null;
let libraryScroll = 0;
function render() {
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  if (stopPreview) stopPreview();
  hideTip();
  const r = route();
  if (lastView === 'clips') libraryScroll = scroller.scrollTop;
  renderHead();
  scroller.scrollTop = 0;
  if (r.view === 'clip') renderClip(r.arg);
  else if (r.view === 'montage') renderMontage();
  else if (r.view === 'live') renderLive();
  else if (r.view === 'settings') renderSettings();
  else {
    renderLibrary();
    if (lastView === 'clip' || lastView === 'montage') scroller.scrollTop = libraryScroll;
  }
  lastView = r.view;
}

function statusBanner() {
  const st = S.state;
  if (!st) return null;
  let text = null;
  let action = null;
  const c = st.compat;
  const bad = c ? c.checks.find((x) => x.state === 'bad' && (x.id === 'events' || x.id === 'format')) : null;
  const u = st.update;
  if (!st.overlayRunning) text = 'The stats.cc overlay is not running. Automatic clips come from its live match events, so start it before you play.';
  else if (st.recorder.state === 'error') text = `The recorder stopped: ${st.recorder.error || 'unknown error'}. It retries on its own; check Settings > Recording if this stays.`;
  else if (bad) text = `stats.cc ${c.version || ''}: ${bad.text}`;
  if (!text && u && u.failed && u.failed.version === u.latest && u.state !== 'installing') {
    text = `The update to Siege Clips ${u.failed.version} did not install: ${u.failed.error}`;
    action = ['Settings', () => { location.hash = '#/settings'; }];
  } else if (!text && u && u.state === 'ready' && (u.mode !== 'auto' || !u.canInstall)) {
    text = `Siege Clips ${u.latest} is ready to install.`;
    action = ['Settings', () => { location.hash = '#/settings'; }];
  } else if (!text && c && c.notes && c.notes.length) text = c.notes.join(' ');
  if (!text) return null;
  return h('div', { class: 'banner card' }, ic('alert'), h('span', null, text), action ? h('button', { class: 'btn', style: { marginLeft: 'auto' }, onclick: action[1] }, action[0]) : null);
}

// ---------------------------------------------------------------- library
// The period picked in the first tile of the library's numbers, as stats.cc's "Past 7 days".
const PERIODS = [['all', 'All time'], ['today', 'Today'], ['7', 'Past 7 days'], ['30', 'Past 30 days']];
function inPeriod(c) {
  if (!S.period || S.period === 'all') return true;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const from = S.period === 'today' ? today : today - (Number(S.period) - 1) * 86400000;
  return (c.recordedAt || c.createdAt) >= from;
}
function filteredClips() {
  const fn = (FILTERS.find((f) => f[0] === S.filter) || FILTERS[0])[2];
  const q = S.q.trim().toLowerCase();
  let list = S.clips.filter((c) => inPeriod(c) && fn(c));
  if (S.map) list = list.filter((c) => c.match && c.match.map === S.map);
  if (S.op) list = list.filter((c) => c.player && c.player.operator === S.op);
  if (S.weapon) list = list.filter((c) => (c.kills || []).some((k) => k.weapon === S.weapon));
  if (q) {
    list = list.filter((c) => {
      const hay = [c.title, clipMeta(c), ...(c.kills || []).map((k) => `${k.victim || ''} ${k.victimOperator || ''} ${k.weapon || ''} ${k.room || ''}`), ...((c.tags && c.tags.named) || [])].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }
  const by = {
    new: (a, b) => (b.recordedAt || b.createdAt) - (a.recordedAt || a.createdAt),
    old: (a, b) => (a.recordedAt || a.createdAt) - (b.recordedAt || b.createdAt),
    kills: (a, b) => ((b.tags && b.tags.kills) || 0) - ((a.tags && a.tags.kills) || 0) || b.createdAt - a.createdAt,
    long: (a, b) => b.duration - a.duration,
  }[S.sort];
  return list.sort(by);
}

function renderLibrary() {
  const maps = [...new Set(S.clips.map((c) => c.match && c.match.map).filter(Boolean))].sort();
  const ops = [...new Set(S.clips.map((c) => c.player && c.player.operator).filter(Boolean))].sort();
  const search = h('input', { type: 'search', placeholder: 'Search clips', value: S.q, oninput: (e) => { S.q = e.target.value; drawGrid(); } });
  const weapons = [...new Set(S.clips.flatMap((c) => (c.kills || []).map((k) => k.weapon)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  fill(main,
    statusBanner(),
    h('div', { class: 'toolbar card' },
      h('div', { class: 'tb-row' }, h('div', { class: 'chips', id: 'filter-seg' })),
      h('div', { class: 'tb-row' },
      h('label', { class: 'search' }, ic('search'), search),
      select(S.map, [['', 'All maps'], ...maps.map((m) => [m, m])], (v) => { S.map = v; drawGrid(); }),
      select(S.op, [['', 'All operators'], ...ops.map((o) => [o, o])], (v) => { S.op = v; drawGrid(); }),
      select(S.weapon, [['', 'All weapons'], ...weapons.map((w) => [w, w])], (v) => { S.weapon = v; drawGrid(); }),
      h('div', { class: 'spacer' }),
      h('span', { class: 'lib-usage num', id: 'lib-usage', title: 'Space your clips take' }),
      select(S.sort, [['new', 'Newest first'], ['old', 'Oldest first'], ['kills', 'Most kills'], ['long', 'Longest']], (v) => { S.sort = v; drawGrid(); }),
      h('button', { class: 'btn icon', title: 'Open the clips folder', onclick: () => api('/api/open-folder', { method: 'POST', body: { which: 'clips' } }).catch(toastError) }, ic('folder')))),
    h('div', { class: 'stat-row', id: 'lib-stats' }),
    h('div', { id: 'selbar-slot' }),
    h('div', { id: 'grid-slot' }),
  );
  drawGrid();
  const onKey = (e) => {
    if (e.key === 'Escape' && S.selected.size) { S.selected.clear(); drawGrid(); }
  };
  window.addEventListener('keydown', onKey);
  cleanup = () => window.removeEventListener('keydown', onKey);
}

function select(value, options, onchange) {
  return h('select', { onchange: (e) => onchange(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
}

function drawFilters() {
  const seg = document.getElementById('filter-seg');
  if (!seg) return;
  fill(seg, FILTERS.map(([key, label, fn]) => {
    const n = S.clips.filter((c) => inPeriod(c) && fn(c)).length;
    if (!n && key !== 'all' && key !== S.filter) return null;
    return h('button', { class: S.filter === key ? 'on' : '', onclick: () => { S.filter = key; S.selected.clear(); drawGrid(); } }, label, h('span', { class: 'count' }, n));
  }));
}

// Space the clips take, and the limit when one is set ("1.42 GB of 20 GB").
function clipsBytes() { return S.clips.reduce((a, c) => a + (c.size || 0), 0); }
function limitBytes() {
  const gb = S.settings ? S.settings.storageLimitGB : null;
  if (gb != null) return gb > 0 ? gb * GIB : 0;
  return (S.state && S.state.storage && S.state.storage.limitBytes) || 0;
}
function drawUsage() {
  const el = document.getElementById('lib-usage');
  if (!el) return;
  const lim = limitBytes();
  el.textContent = `${fmtSize(clipsBytes())}${lim ? ` of ${lim / GIB} GB` : ''}`;
}

// The numbers of the clips shown, in stats.cc's row of tiles: the period first, then counts. A tile
// is tinted green or red as stats.cc tints a good or bad number.
function drawStats(list) {
  const el = document.getElementById('lib-stats');
  if (!el) return;
  const rounds = list.filter((c) => c.kind === 'auto');
  const sum = (fn) => rounds.reduce((a, c) => a + (fn(c) || 0), 0);
  const kills = sum((c) => c.tags && c.tags.kills);
  const hs = sum((c) => c.tags && c.tags.headshots);
  const aces = rounds.filter((c) => c.tags && c.tags.ace).length;
  const clutches = rounds.filter((c) => c.tags && c.tags.clutch).length;
  const longest = Math.max(0, ...rounds.map((c) => (c.tags && c.tags.longest) || 0));
  const won = rounds.filter((c) => c.round && c.round.won === true).length;
  const lost = rounds.filter((c) => c.round && c.round.won === false).length;
  const tile = (label, value, tint, tip) => tipOn(h('div', { class: `stile${tint ? ` ${tint}` : ''}` }, h('span', { class: 'stile-label' }, label), h('b', { class: 'stile-value' }, value)), tip);
  fill(el,
    // The whole box opens the list, as stats.cc's period button does.
    h('div', { class: 'stile pick', onclick: (e) => { const s = e.currentTarget.querySelector('select'); if (s && e.target !== s && s.showPicker) s.showPicker(); } },
      select(S.period, PERIODS, (v) => { S.period = v; S.selected.clear(); drawGrid(); })),
    tile('Clips', list.length),
    tile('Kills', kills),
    tile('HS%', kills ? `${Math.round((hs / kills) * 100)}%` : '-', null, 'Headshot kills out of all kills in these clips'),
    tile('Aces', aces, aces ? 'good' : null),
    tile('Clutches', clutches, clutches ? 'good' : null),
    tile('Longest kill', longest ? `${Math.round(longest)} m` : '-'),
    tile('Rounds', won || lost ? [h('span', { class: 'good' }, `${won}W`), ' ', h('span', { class: 'bad' }, `${lost}L`)] : '-',
      won > lost ? 'good' : lost > won ? 'bad' : null, 'Rounds won and lost in these clips'));
}

// A muted look at a clip while the pointer rests on its card, from just before its first kill.
let stopPreview = null;
function firstMomentAt(c) {
  const m = (c.markers || []).find((x) => x.type === 'kill' || x.type === 'headshot') || (c.markers || [])[0];
  return m ? m.at : 0;
}
function hoverPreview(card, c) {
  const thumb = card.querySelector('.thumb');
  let timer = 0;
  let raf = 0;
  let v = null;
  const bar = h('span', { class: 'pv-bar' });
  const stop = () => {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    if (v) { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); v = null; }
    bar.remove();
    thumb.classList.remove('previewing');
    if (stopPreview === stop) stopPreview = null;
  };
  card.addEventListener('mouseenter', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (stopPreview) stopPreview();
      stopPreview = stop;
      v = h('video', { preload: 'auto', playsinline: true });
      v.muted = true;
      v.loop = true;
      v.addEventListener('loadedmetadata', () => {
        v.currentTime = Math.max(0, Math.min(firstMomentAt(c) - 1.5, v.duration - 1));
        v.play().catch(() => {});
      }, { once: true });
      v.addEventListener('playing', () => thumb.classList.add('previewing'), { once: true });
      v.src = mediaUrl(c);
      const img = thumb.querySelector('img');
      if (img) img.after(v); else thumb.prepend(v);
      thumb.append(bar);
      const tick = () => {
        if (!v) return;
        bar.style.width = `${(v.currentTime / (v.duration || c.duration || 1)) * 100}%`;
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, 350);
  });
  card.addEventListener('mouseleave', stop);
}

function drawGrid() {
  const slot = document.getElementById('grid-slot');
  if (!slot) return;
  if (stopPreview) stopPreview();
  drawFilters();
  drawUsage();
  const list = filteredClips();
  drawStats(list);
  // selection bar
  const bar = document.getElementById('selbar-slot');
  for (const id of [...S.selected]) if (!S.clips.some((c) => c.id === id)) S.selected.delete(id);
  bar.replaceChildren(S.selected.size ? h('div', { class: 'selbar card' },
    h('b', null, `${S.selected.size} selected`),
    h('div', { class: 'spacer' }),
    h('button', { class: 'btn primary', onclick: startMontage }, ic('layers'), 'Make montage'),
    h('button', { class: 'btn danger', onclick: deleteSelected }, ic('trash'), 'Delete'),
    h('button', { class: 'btn ghost', onclick: () => { S.selected.clear(); drawGrid(); } }, 'Clear')) : '');

  if (!list.length) {
    slot.replaceChildren(S.clips.length
      ? h('div', { class: 'empty card' }, h('h3', null, 'No clips match'), h('p', null, 'Change the filter or the search.'))
      : h('div', { class: 'empty card' },
        h('h3', null, 'No clips yet'),
        h('p', null, 'Play a match with the stats.cc overlay running. Kills, multi-kills, aces and clutches are saved here when the round ends.'),
        h('p', { class: 'faint' }, `Press ${S.state ? S.state.hotkey || 'the hotkey' : 'the hotkey'} in game to save the last ${S.state ? S.state.manualSeconds : 30} seconds yourself.`)));
    return;
  }
  const picking = S.selected.size > 0;
  const card = (c) => {
    const sel = S.selected.has(c.id);
    const t = thumbUrl(c);
    const el = h('div', {
      class: `clip${sel ? ' sel' : ''}`, tabindex: 0, draggable: 'true', title: c.title,
      ondragstart: (e) => { if (window.native) { e.preventDefault(); window.native.dragClip(c.id); } },
      onclick: (e) => {
        if (picking || e.ctrlKey || e.shiftKey) { toggleSel(c.id); return; }
        location.hash = `#/clip/${c.id}`;
      },
      onkeydown: (e) => { if (e.key === 'Enter') location.hash = `#/clip/${c.id}`; if (e.key === ' ') { e.preventDefault(); toggleSel(c.id); } },
    },
    h('div', { class: 'thumb' },
      t ? h('img', { src: t, loading: 'lazy', alt: '' }) : null,
      h('span', { class: 'dur' }, fmtDur(c.duration)),
      c.favorite ? h('span', { class: 'fav', html: iconHtml('star') }) : null,
      h('span', { class: 'pick', html: sel ? iconHtml('check') : '', title: 'Select', onclick: (e) => { e.stopPropagation(); toggleSel(c.id); } })),
    h('div', { class: 'clip-body' },
      h('div', { class: 'clip-title' }, h('b', null, c.title), h('span', { class: 'when' }, fmtClock(c.recordedAt || c.createdAt))),
      h('div', { class: 'card-meta' }, cardMeta(c) || '\u00a0')),
    cardStrip(c));
    hoverPreview(el, c);
    return el;
  };
  const grouped = S.sort === 'new' || S.sort === 'old';
  if (!grouped) {
    slot.replaceChildren(h('div', { class: `grid${picking ? ' picking' : ''}` }, list.map(card)));
    return;
  }
  const groups = [];
  for (const c of list) {
    const [big, small] = dayParts(c.recordedAt || c.createdAt);
    const key = `${big} ${small}`;
    if (!groups.length || groups[groups.length - 1].key !== key) groups.push({ key, big, small, items: [] });
    groups[groups.length - 1].items.push(c);
  }
  const matchKey = (c) => (c.match && (c.match.id || c.match.startedAt)) || null;
  slot.replaceChildren(...groups.flatMap((g) => {
    const kills = g.items.reduce((a, c) => a + ((c.kind === 'auto' && c.tags && c.tags.kills) || 0), 0);
    const runs = [];
    for (const c of g.items) {
      const k = matchKey(c);
      if (!runs.length || runs[runs.length - 1].key !== k) runs.push({ key: k, match: c.match, items: [] });
      runs[runs.length - 1].items.push(c);
    }
    const matches = new Set(g.items.map(matchKey).filter(Boolean)).size;
    const won = g.items.filter((c) => c.kind === 'auto' && c.round && c.round.won === true).length;
    const lost = g.items.filter((c) => c.kind === 'auto' && c.round && c.round.won === false).length;
    return [
      h('div', { class: 'day' }, h('b', null, g.big), h('span', { class: 'date' }, g.small), h('span', { class: 'rule' }),
        h('span', { class: 'n' }, [matches ? `${matches} match${matches === 1 ? '' : 'es'}` : null, `${g.items.length} clip${g.items.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')),
        won || lost ? tipOn(h('span', { class: 'wl' }, h('b', { class: 'good' }, `${won}W`), h('b', { class: 'bad' }, `${lost}L`)), 'Rounds won and lost in these clips') : null,
        kills ? h('span', { class: 'kbox' }, `${kills} kill${kills === 1 ? '' : 's'}`) : null),
      ...runs.flatMap((run) => [
        run.key ? matchHead(run) : runs.length > 1 ? h('div', { class: 'match-head' }, h('b', null, 'Other clips')) : null,
        h('div', { class: `grid${picking ? ' picking' : ''}` }, run.items.map(card)),
      ]),
    ];
  }));
}

function toggleSel(id) {
  if (S.selected.has(id)) S.selected.delete(id);
  else S.selected.add(id);
  drawGrid();
}

function startMontage() {
  const order = filteredClips().filter((c) => S.selected.has(c.id)).sort((a, b) => (a.recordedAt || a.createdAt) - (b.recordedAt || b.createdAt));
  S.montage = order.map((c) => ({ id: c.id, in: 0, out: c.duration }));
  location.hash = '#/montage';
}

async function deleteSelected() {
  const n = S.selected.size;
  const ok = await confirmBox(`Delete ${n} clip${n > 1 ? 's' : ''}?`, 'The files go to the Recycle Bin.', 'Delete');
  if (!ok) return;
  for (const id of [...S.selected]) await api(`/api/clips/${id}`, { method: 'DELETE' }).catch(toastError);
  S.selected.clear();
  await loadClips();
}

// ---------------------------------------------------------------- clip view and editor
// ---- damage report: stats.cc's in-game Damage Report window ("Your fights"), copied
// One row for each player you fought in the clip's round, with the damage both ways, where it
// landed and who died. Pointing at a row opens its breakdown beside it: the duel's health chart and
// every hit with the gun or gadget, its attachments, the rooms, the distance and the height.
// Each part below copies the stats.cc component named over it: its layout, its wording and the way
// it works out each number. The figure and the icons are stats.cc's; the weapon and gadget pictures
// and names come from stats.cc through the app (src/game-assets.js).

function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, String(v));
  return el;
}
// A tooltip on an element: text, or a function that makes its content.
function tipOn(el, content) {
  if (!content) return el;
  el.addEventListener('mouseenter', (e) => showTip(e, typeof content === 'function' ? content() : content));
  el.addEventListener('mouseleave', hideTip);
  return el;
}

// stats.cc's icons, from Iconify: Phosphor (MIT licence), Material Design Icons and Material Symbols
// (Apache 2.0 licence); the licences are in ui/icons-licenses.txt. [size of the square they are drawn
// in, shape]. Drawn 1em square, as Iconify draws them.
const SC_ICONS = {
  'ph:handshake-fill': [256, 'm254.3 107.91l-25.52-51.06a16 16 0 0 0-21.47-7.15l-24.87 12.43l-52.39-13.86a8.14 8.14 0 0 0-4.1 0L73.56 62.13L48.69 49.7a16 16 0 0 0-21.47 7.15L1.7 107.9a16 16 0 0 0 7.15 21.47l27 13.51l55.49 39.63a8.1 8.1 0 0 0 2.71 1.25l64 16a8 8 0 0 0 7.6-2.1l40-40l15.08-15.08l26.42-13.21a16 16 0 0 0 7.15-21.46m-54.89 33.37L165 113.72a8 8 0 0 0-10.68.61C136.51 132.27 116.66 130 104 122l43.24-42h31.81l27.21 54.41Zm-41.87 41.86l-58.12-14.53l-49.2-35.14l28-56L128 64.28l9.8 2.59l-45 43.68l-.08.09a16 16 0 0 0 2.72 24.81c20.56 13.13 45.37 11 64.91-5L188 152.66Zm-25.72 34.8a8 8 0 0 1-7.75 6.06a8 8 0 0 1-1.95-.24l-41.71-10.43a7.9 7.9 0 0 1-2.71-1.25l-26.35-18.82a8 8 0 0 1 9.3-13l25.11 17.94L126 208.24a8 8 0 0 1 5.82 9.7'],
  'ph:person-simple-run-fill': [256, 'M120 56a32 32 0 1 1 32 32a32 32 0 0 1-32-32m103.28 74.08a8 8 0 0 0-10.6-4c-.25.12-26.71 10.72-72.18-20.19c-52.29-35.54-88-7.77-89.51-6.57a8 8 0 1 0 10 12.48c.26-.21 25.12-19.5 64.07 3.27c-4.25 13.35-12.76 31.82-25.25 47c-18.56 22.48-41.11 32.56-67 30A8 8 0 0 0 31.2 208a92 92 0 0 0 9.34.47c27.38 0 52-12.38 71.63-36.18c.57-.69 1.14-1.4 1.69-2.1C133.31 175.29 168 190.3 168 232a8 8 0 0 0 16 0c0-24.65-10.08-45.35-29.15-59.86a104.3 104.3 0 0 0-31.31-15.81A169.3 169.3 0 0 0 139 124c26.14 16.09 46.84 20 60.69 20c12.18 0 19.06-3 19.67-3.28a8 8 0 0 0 3.92-10.64'],
  'ph:skull-fill': [256, 'M128 16C70.65 16 24 60.86 24 116c0 34.1 18.27 66 48 84.28V216a16 16 0 0 0 16 16h8a4 4 0 0 0 4-4v-27.73a8.17 8.17 0 0 1 7.47-8.25a8 8 0 0 1 8.53 8v28a4 4 0 0 0 4 4h16a4 4 0 0 0 4-4v-27.75a8.17 8.17 0 0 1 7.47-8.25a8 8 0 0 1 8.53 8v28a4 4 0 0 0 4 4h8a16 16 0 0 0 16-16v-15.74C213.73 182 232 150.1 232 116c0-55.14-46.65-100-104-100M92 152a20 20 0 1 1 20-20a20 20 0 0 1-20 20m72 0a20 20 0 1 1 20-20a20 20 0 0 1-20 20'],
  'ph:arrow-fat-up-fill': [256, 'M231.39 123.06A8 8 0 0 1 224 128h-40v80a16 16 0 0 1-16 16H88a16 16 0 0 1-16-16v-80H32a8 8 0 0 1-5.66-13.66l96-96a8 8 0 0 1 11.32 0l96 96a8 8 0 0 1 1.73 8.72'],
  'ph:arrow-fat-down-fill': [256, 'm229.66 141.66l-96 96a8 8 0 0 1-11.32 0l-96-96A8 8 0 0 1 32 128h40V48a16 16 0 0 1 16-16h80a16 16 0 0 1 16 16v80h40a8 8 0 0 1 5.66 13.66'],
  'ph:arrow-right-bold': [256, 'm224.49 136.49l-72 72a12 12 0 0 1-17-17L187 140H40a12 12 0 0 1 0-24h147l-51.49-51.52a12 12 0 0 1 17-17l72 72a12 12 0 0 1-.02 17.01'],
  'ph:caret-down-bold': [256, 'm216.49 104.49l-80 80a12 12 0 0 1-17 0l-80-80a12 12 0 0 1 17-17L128 159l71.51-71.52a12 12 0 0 1 17 17Z'],
  'ph:caret-down': [256, 'm213.66 101.66l-80 80a8 8 0 0 1-11.32 0l-80-80a8 8 0 0 1 11.32-11.32L128 164.69l74.34-74.35a8 8 0 0 1 11.32 11.32'],
  'ph:check': [256, 'm229.66 77.66l-128 128a8 8 0 0 1-11.32 0l-56-56a8 8 0 0 1 11.32-11.32L96 188.69L218.34 66.34a8 8 0 0 1 11.32 11.32'],
  'mdi:pistol': [24, 'M7 5h16v4h-1v1h-6a1 1 0 0 0-1 1v1a2 2 0 0 1-2 2H9.62c-.38 0-.73.22-.9.56l-2.45 4.89c-.17.34-.51.55-.89.55H2s-3 0 1-6c0 0 3-4-1-4V5h1l.5-1h3zm7 7v-1a1 1 0 0 0-1-1h-1s-1 1 0 2a2 2 0 0 1-2-2a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1'],
  'mdi:bomb': [24, 'M11.25 6a3.25 3.25 0 0 1 3.25-3.25A3.25 3.25 0 0 1 17.75 6c0 .42.33.75.75.75s.75-.33.75-.75v-.75h1.5V6a2.25 2.25 0 0 1-2.25 2.25A2.25 2.25 0 0 1 16.25 6a1.75 1.75 0 0 0-1.75-1.75A1.75 1.75 0 0 0 12.75 6H14v1.29c2.89.86 5 3.54 5 6.71a7 7 0 0 1-7 7a7 7 0 0 1-7-7c0-3.17 2.11-5.85 5-6.71V6zM22 6h2v1h-2zm-3-2V2h1v2zm1.91.38l1.42-1.42l.71.71l-1.42 1.42z'],
  'mdi:arrow-projectile': [24, 'm22 2l-2 5l-.97-.97L8 17.06V19l-3 3l-1-2l-2-1l3-3h1.94L17.97 4.97L17 4z'],
  'mdi:fire': [24, 'M17.66 11.2c-.23-.3-.51-.56-.77-.82c-.67-.6-1.43-1.03-2.07-1.66C13.33 7.26 13 4.85 13.95 3c-.95.23-1.78.75-2.49 1.32c-2.59 2.08-3.61 5.75-2.39 8.9c.04.1.08.2.08.33c0 .22-.15.42-.35.5c-.23.1-.47.04-.66-.12a.6.6 0 0 1-.14-.17c-1.13-1.43-1.31-3.48-.55-5.12C5.78 10 4.87 12.3 5 14.47c.06.5.12 1 .29 1.5c.14.6.41 1.2.71 1.73c1.08 1.73 2.95 2.97 4.96 3.22c2.14.27 4.43-.12 6.07-1.6c1.83-1.66 2.47-4.32 1.53-6.6l-.13-.26c-.21-.46-.77-1.26-.77-1.26m-3.16 6.3c-.28.24-.74.5-1.1.6c-1.12.4-2.24-.16-2.9-.82c1.19-.28 1.9-1.16 2.11-2.05c.17-.8-.15-1.46-.28-2.23c-.12-.74-.1-1.37.17-2.06c.19.38.39.76.63 1.06c.77 1 1.98 1.44 2.24 2.8c.04.14.06.28.06.43c.03.82-.33 1.72-.93 2.27'],
  'mdi:skull-crossbones': [24, 'm15.8 18.5l6 1.6l-.4 1.9l-9.4-2.5L2.6 22l-.5-1.9l6-1.6L2 16.9l.5-1.9l9.4 2.5l9.4-2.5l.5 1.9zM18 8c0 1.8-.8 3.3-2 4.4V15h-2v-2h-1v2h-2v-2h-1v2H8v-2.6C6.8 11.3 6 9.8 6 8a6 6 0 0 1 6-6a6 6 0 0 1 6 6m-7-.5c0-.8-.7-1.5-1.5-1.5S8 6.7 8 7.5S8.7 9 9.5 9S11 8.3 11 7.5m2 3.5l-1-2l-1 2zm3-3.5c0-.8-.7-1.5-1.5-1.5S13 6.7 13 7.5S13.7 9 14.5 9S16 8.3 16 7.5'],
  'mdi:flash': [24, 'M7 2v11h3v9l7-12h-4l4-8z'],
  'mdi:head-flash': [24, 'M13 3C9.2 3 6.2 6 6 9.7l-1.9 2.5c-.2.3 0 .8.4.8H6v3c0 1.1.9 2 2 2h1v3h7v-4.7c2.4-1.1 4-3.5 4-6.3c0-3.9-3.1-7-7-7m2 6l-3.1 6l.6-4h-2l2-5H15l-1.5 3z'],
  'mdi:knife-military': [24, 'm22 2l-4.61 1.75l-6.93 6.93L14 14.22l6.92-6.93C22.43 5.78 22 2 22 2M8.33 10l-1.41 1.39l1.41 1.41l-5.65 5.66L6.21 22l5.66-5.66l1.41 1.42l1.42-1.42z'],
  'mdi:saw-blade': [24, 'M20 15s-1.4 1.3 1.1 2l-2.8 2.8h-2.8s-1.9-.1-.5 2.2h-4l-2-2s-1.3-1.4-2 1.1l-2.8-2.8v-2.8s.1-1.9-2.2-.5v-4l2-2s1.4-1.3-1.2-1.9l2.8-2.9h2.9s1.9.1.5-2.2h4l2 2s1.3 1.4 2-1.2l2.8 2.8v2.9s-.1 1.9 2.2.5v4zm-6-3a2 2 0 0 0-2-2a2 2 0 0 0-2 2a2 2 0 0 0 2 2a2 2 0 0 0 2-2'],
  'mdi:stairs-down': [24, 'M15 6h7v3h-4v4h-4v4h-4v4H3v-3h4v-4h4v-4h4zM4.83 8.34l5.51-5.51l1.83 1.83l-5.51 5.51L8.5 12H3V6.5z'],
  'mdi:skull-outline': [24, 'M8 15a2 2 0 0 1-2-2a2 2 0 0 1 2-2a2 2 0 0 1 2 2a2 2 0 0 1-2 2m2.5 2l1.5-3l1.5 3zm5.5-2a2 2 0 0 1-2-2a2 2 0 0 1 2-2a2 2 0 0 1 2 2a2 2 0 0 1-2 2m6-4A10 10 0 0 0 12 1A10 10 0 0 0 2 11c0 2.8 1.2 5.3 3 7.1V22h14v-3.9c1.8-1.8 3-4.3 3-7.1m-5 9h-2v-2h-2v2h-2v-2H9v2H7v-2.8c-1.8-1.5-3-3.7-3-6.2a8 8 0 0 1 8-8a8 8 0 0 1 8 8c0 2.5-1.2 4.8-3 6.2z'],
  'mdi:help': [24, 'M10 19h3v3h-3zm2-17c5.35.22 7.68 5.62 4.5 9.67c-.83 1-2.17 1.66-2.83 2.5C13 15 13 16 13 17h-3c0-1.67 0-3.08.67-4.08c.66-1 2-1.59 2.83-2.25C15.92 8.43 15.32 5.26 12 5a3 3 0 0 0-3 3H6a6 6 0 0 1 6-6'],
  'material-symbols:falling': [24, 'm13.5 22.5l-2-.4l.8-4.3l-3.6-2.7l-1.3-5.7l-2.2 1.9l.8 3.8l-2 .4l-1-4.9l4.45-3.975q.575-.5 1.363-.412t1.512.387q.8.35 1.663.5t1.737.025t1.613-.575t1.412-1L18 7.1q-.75.575-1.55 1.075t-1.725.775q-.825.225-1.662.238T11.4 9l.7 3.1l3.7-.7l5.2 3.7l-1.2 1.6l-4.3-3l-3.6.7l2.7 2zM6.588 4.913Q6 4.325 6 3.5t.588-1.412T8 1.5t1.413.588T10 3.5t-.587 1.413T8 5.5t-1.412-.587'],
};
function sci(name, cls) {
  const [size, d] = SC_ICONS[name] || SC_ICONS['mdi:help'];
  const el = svgEl('svg', { viewBox: `0 0 ${size} ${size}`, width: '1em', height: '1em', class: `sci${cls ? ` ${cls}` : ''}`, 'aria-hidden': 'true' });
  el.append(svgEl('path', { d, fill: 'currentColor' }));
  return el;
}
const has = (o, k) => k != null && Object.prototype.hasOwnProperty.call(o, k);

// SiegeDamageSilhouette: the game's hit zones as the figure's parts, the parts as head, body and legs.
const SC_PART = {
  head: 'head', neck: 'head',
  left_upper_arm: 'left_arm', left_forearm: 'left_arm', left_hand: 'left_arm',
  right_upper_arm: 'right_arm', right_forearm: 'right_arm', right_hand: 'right_arm',
  upper_torso: 'torso', lower_torso: 'torso', crotch: 'torso',
  left_thigh: 'left_leg', left_calf: 'left_leg', left_foot: 'left_leg',
  right_thigh: 'right_leg', right_calf: 'right_leg', right_foot: 'right_leg',
  clothing: 'invalid', invalid: 'invalid',
};
const partOf = (zone) => (has(SC_PART, zone) ? SC_PART[zone] : undefined);
const SC_GROUP = { head: 'head', torso: 'body', left_arm: 'body', right_arm: 'body', left_leg: 'legs', right_leg: 'legs', invalid: 'invalid' };
// The figure (viewBox 0 0 780.42 1796.54), its parts in stats.cc's order.
const SC_FIGURE = [
  ['head', 'M531.14,163.49c0,41.41-63.1,187.15-140.93,187.15s-140.93-146.28-140.93-187.15C249.27,73.2,312.37,0,390.21,0s140.93,73.2,140.93,163.49Z'],
  ['left_leg', 'M222.43,915.91l-103.05,809.83c-4.81,37.63,25.85,70.8,65.43,70.8h0c31.71,0,58.93-21.62,64.78-51.47l162.59-828.35-189.75-.81Z'],
  ['right_leg', 'M557.99,916.72l103.05,809.02c4.81,37.63-25.85,70.8-65.43,70.8h0c-31.71,0-58.93-21.62-64.78-51.47l-162.59-828.35h189.75Z'],
  ['torso', 'M556.39,893.18H227.25c0-113.23-4.63-312.42,5.74-353.4l-14.42-188.05c13.68-1.79,68.81-9.86,85.82-12.24,4.69,8.95,13.88,23.36,27.83,36.46,14.2,13.35,35.18,25.62,57.41,26.75.73.04,1.46.06,2.18.06.72,0,1.45-.03,2.18-.06,22.23-1.13,41.27-12.62,55.47-25.97,13.95-13.1,25.68-27.51,30.37-36.46,17.01,2.38,68.06,8.29,82.01,10.11l-13.45,189.37c10.37,40.97,7.99,240.19,7.99,353.43Z'],
  ['left_arm', 'M201.55,356.67c-12.89,7.87-30.36,20.23-50.49,40.45-68.1,68.4-82.7,154.19-113.45,324.29-6.56,36.28-18.94,104.57-36.75,201.07-5.51,29.88,16.01,57.66,44.38,57.21h0c20.28-.32,37.78-15.27,42.64-36.41,10.78-46.93,30.76-130.57,52.62-204.88,7.71-26.21,16.67-80.29,39.75-127.64,5.13-10.52,31.82-63.94,35.99-68.62-.74-34.6-13.43-153.57-14.7-185.48Z'],
  ['right_arm', 'M578.87,356.67c12.89,7.87,30.36,20.23,50.49,40.45,68.1,68.4,82.7,154.19,113.45,324.29,6.56,36.28,18.94,104.57,36.75,201.07,5.51,29.88-16.01,57.66-44.38,57.21h0c-20.28-.32-37.78-15.27-42.64-36.41-10.78-46.93-30.76-130.57-52.62-204.88-7.71-26.21-16.67-80.29-39.75-127.64-5.13-10.52-31.82-63.94-35.99-68.62.74-34.6,13.43-153.57,14.7-185.48Z'],
];
// Grey, white where hit, red for the killing hit. Grouped, the head, the body or the legs light up as
// a whole and their counts stand beside the figure; one by one, each part lights up by itself and the
// count is the hits in all. With all set (hits from something other than bullets) every part lights.
function silhouette(events, { killZone = null, all = false, mode = 'grouped', size = 40, side = 'right', cls = '' } = {}) {
  const n = { head: 0, torso: 0, left_arm: 0, right_arm: 0, left_leg: 0, right_leg: 0, invalid: 0 };
  for (const x of events) { const p = partOf(x.zone); if (p) n[p]++; }
  const g = { head: n.head, body: n.torso + n.left_arm + n.right_arm, legs: n.left_leg + n.right_leg };
  const total = Object.values(n).reduce((a, b) => a + b, 0);
  const kp = partOf(killZone || 'invalid');
  const killPart = kp === 'invalid' ? undefined : kp;
  const color = (part) => {
    if (all) return killZone ? 'kill' : 'hit';
    if (mode === 'grouped') return SC_GROUP[killPart || 'invalid'] === SC_GROUP[part] ? 'kill' : g[SC_GROUP[part]] > 0 ? 'hit' : null;
    return killPart === part ? 'kill' : n[part] > 0 ? 'hit' : null;
  };
  const svg = svgEl('svg', { width: size, height: size, viewBox: '0 0 780.42 1796.54', class: 'sc-fig' });
  for (const [part, d] of SC_FIGURE) svg.append(svgEl('path', { class: color(part), d }));
  const at = side === 'left' ? (mode === 'individual' ? 'l2' : 'l1') : mode === 'individual' ? 'r2' : 'r1';
  return h('div', { class: `sc-sil${cls ? ` ${cls}` : ''}`, style: { width: `${size}px`, height: `${size}px` } }, svg,
    h('div', { class: `sc-counts ${at}` }, mode === 'grouped' && total > 1
      ? [h('div', null, g.head), h('div', null, g.body), h('div', null, g.legs)]
      : h('div', { class: 'one' }, total)));
}

// SiegeDamageTypeIcon: each kind of damage's name, its icon, and the game's picture for some.
const SC_TYPES = {
  bullet: ['Gunfire', 'mdi:pistol'], 'supressive-fire': ['Suppressive fire', 'mdi:pistol'],
  explosive: ['Explosive', 'mdi:bomb'], frag: ['Frag grenade', 'mdi:bomb'], thermal_explosion: ['Thermal explosion', 'mdi:bomb'],
  'contact-explosion': ['Impact explosion', 'mdi:bomb'], 'toxic-explosion': ['Toxic explosion', 'mdi:bomb'],
  'area-control': ['Area denial', 'mdi:bomb'], 'break-wall': ['Wall breach', 'mdi:bomb'],
  projectile: ['Projectile', 'mdi:arrow-projectile'], pneumatic: ['Pneumatic launcher', 'mdi:arrow-projectile'], 'parasite-spike': ['Parasite spike', 'mdi:arrow-projectile'],
  fire: ['Fire (Capitão, Tachanka)', 'mdi:fire'], 'gas-pipe-fire': ['Gas pipe fire', 'mdi:fire', '6098D49E79'], blowtorch: ['Blowtorch (Maverick)', 'mdi:fire'],
  gas: ['Toxic gas (Smoke)', 'mdi:skull-crossbones'], toxic: ['Toxic', 'mdi:skull-crossbones'],
  electric: ['Electrified (Bandit, Kaid)', 'mdi:flash'], emp: ['EMP', 'mdi:flash'], 'taser-shield': ['Taser shield (Clash)', 'mdi:flash'],
  laser: ['Laser (Twitch, Maestro, Zero, Denari)', 'mdi:flash'],
  flash: ['Flash', 'mdi:head-flash'], concussion: ['Concussion', 'mdi:head-flash'], paralyzed: ['Paralysis', 'mdi:head-flash'],
  melee: ['Melee', 'mdi:knife-military'], melee_gadget: ['Gadget melee', 'mdi:knife-military'], 'melee-finisher': ['Finisher', 'mdi:knife-military', '55231CC83F'],
  'melee-pushback': ['Shield bash', 'mdi:knife-military'], 'breach-kick': ['Breach kick', 'mdi:knife-military'], 'body-contact': ['Body contact', 'mdi:knife-military'],
  interrogation: ['Interrogation (Caveira)', 'mdi:knife-military', '55231CC6F5'],
  barbed_wire: ['Barbed wire', 'mdi:saw-blade', '1F1E397D32'], 'blade-mine': ['Blade mine', 'mdi:saw-blade'],
  falling: ['Fall damage', 'mdi:stairs-down'],
  debris: ['Debris', 'mdi:skull-outline'], reinforcement: ['Reinforcement', 'mdi:skull-outline', '1F1E397D5C'], break: ['Destruction', 'mdi:skull-outline'],
  'self-destroyed': ['Self-destruct', 'mdi:skull-outline'], 'reverse-friendly-fire': ['Reverse friendly fire', 'mdi:skull-outline', '3184FFA2F2'],
  downed: ['Bleed out', 'mdi:help', '55231CC7A9'], regeneration: ['Regeneration', 'mdi:help'], cleanup: ['Cleanup', 'mdi:help'],
};
const typeLabel = (t) => (has(SC_TYPES, t) ? SC_TYPES[t][0] : 'Unknown');
const typePicture = (t) => (has(SC_TYPES, t) && SC_TYPES[t][2] ? gameAssetUrl(SC_TYPES[t][2]) : null);
function typeIcon(t, cls) {
  const pic = typePicture(t);
  if (pic) return h('img', { src: pic, alt: '', class: `sci-img${cls ? ` ${cls}` : ''}` });
  return sci(has(SC_TYPES, t) ? SC_TYPES[t][1] : 'mdi:help', cls);
}
// Damage that is not a gadget's: it has a gun or a hand behind it, so a distance and a height.
const SC_OWN = new Set(['bullet', 'supressive-fire', 'melee', 'melee_gadget', 'melee-finisher', 'melee-pushback', 'taser-shield', 'blowtorch', 'breach-kick', 'body-contact', 'interrogation', 'falling', 'downed', 'regeneration', 'cleanup', 'reverse-friendly-fire', 'unknown', 'invalid']);
const isGadget = (x) => !SC_OWN.has(x.type);
const fmtDist = (d) => (d == null ? null : d < 1 ? '<1 m' : `${Math.round(d)} m`);

// SiegeDamageReportRoom: "2F\nPiano Room" as a floor tag and the room's name. Clips saved before
// 1.5.0 kept "2F Piano Room".
function roomOf(s, legacy) {
  if (!s) return null;
  const lines = String(s).split('\n').map((x) => x.trim()).filter(Boolean);
  if (lines.length > 1 && /^(EXT|RF|B\d?|\d+F)$/i.test(lines[0])) return { floor: lines[0].toUpperCase(), name: lines.slice(1).join(' ') };
  const m = legacy ? /^(EXT|RF|B\d?|\d+F)\s+(.+)$/i.exec(lines.join(' ')) : null;
  if (m) return { floor: m[1].toUpperCase(), name: m[2] };
  return lines.length ? { name: lines.join(' ') } : null;
}
function roomEl(room, cls) {
  if (!room) return null;
  return h('span', { class: `sc-room${cls ? ` ${cls}` : ''}` }, room.floor ? h('span', { class: 'sc-floor' }, room.floor) : null, h('span', { class: 'trunc' }, room.name));
}

// The round's clock at a moment, as the game shows it: the prep phase, then the 3 minutes of the
// action phase, or the 45 seconds left on a planted defuser.
const clockText = (ms) => { const s = Math.max(Math.ceil(ms / 1000), 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function roundClock(R, t) {
  if (R.actionAt == null) return null;
  if (t < R.actionAt) return { text: 'Prep', planted: false };
  const since = R.plantAt != null && t >= R.plantAt ? t - R.plantAt : null;
  return { text: clockText(since != null ? 45000 - since : 180000 - (t - R.actionAt)), planted: since != null };
}

// The game's weapons and gadgets (names and pictures), from stats.cc through the app.
let gameItems = null;
let gameItemsLoad = null;
function loadGameItems() {
  if (gameItems) return Promise.resolve(gameItems);
  if (!gameItemsLoad) {
    gameItemsLoad = api('/api/game-items')
      .then((d) => {
        const got = { weapons: (d && d.weapons) || {}, gadgets: (d && d.gadgets) || {} };
        if (Object.keys(got.weapons).length) gameItems = got;
        return got;
      })
      .catch(() => ({ weapons: {}, gadgets: {} }))
      .finally(() => { gameItemsLoad = null; });
  }
  return gameItemsLoad;
}
const gameAssetUrl = (name) => `/gameasset/${name}.webp?t=${TOKEN}`;
const keyName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// What did a hit: a gadget's name, else a weapon's, else the kind of damage.
function sourceName(x) {
  const it = gameItems || { weapons: {}, gadgets: {} };
  const n = x.item ? (has(it.gadgets, x.item) && it.gadgets[x.item].name) || (has(it.weapons, x.item) && it.weapons[x.item].name) || null : null;
  return n || typeLabel(x.type);
}
// The gun behind a hit, by its name in the player's loadout (with its attachments) when it is one of
// their two guns.
function gunOf(R, x) {
  const it = gameItems || { weapons: {}, gadgets: {} };
  const d = x.item && has(it.weapons, x.item) ? it.weapons[x.item].name : null;
  if (!d) return null;
  const p = R.players.get(x.from);
  const gun = p && (p.guns || []).find((w) => keyName(w.name) === keyName(d));
  return gun ? { name: gun.name, att: gun.att || [] } : { name: d, att: [] };
}

// SiegeDamageReportItemItemImage: the picture of what did the damage, with the name under it. Some
// gadgets' damage has no item: stats.cc knows their pictures by the damage and the operator.
const SC_SPECIAL = {
  'explosive|fuze': '238373638674', 'fire|capitao': '310236838637', 'fire|tachanka': '310236858896', 'explosive|kali': '238373638653',
  'taser-shield|clash': '291373950286', 'gas|smoke': '339570004345', 'laser|maestro': '238373641564', 'laser|twitch': '238373638720',
  'laser|zero': '310236856514', 'break-wall|nomad': '248730225469',
};
function itemPic(id, fallback) {
  const img = h('img', { alt: '' });
  const fail = () => {
    if (!fallback) { img.remove(); return; }
    const q = h('img', { src: gameAssetUrl('question_mark'), alt: String(id), width: 24, height: 24 });
    q.addEventListener('error', () => q.remove(), { once: true });
    img.replaceWith(q);
  };
  img.addEventListener('error', fail, { once: true });
  const set = (it) => {
    const g = has(it.gadgets, id) ? it.gadgets[id] : null;
    const w = !g && has(it.weapons, id) ? it.weapons[id] : null;
    const hex = g ? g.icon : w ? w.icon : null;
    if (hex) img.src = gameAssetUrl(hex); else fail();
  };
  if (gameItems) set(gameItems); else loadGameItems().then(set);
  return img;
}
function itemImage(meta, slot, cls) {
  const box = h('div', { class: `sc-item${cls ? ` ${cls}` : ''}` });
  const special = meta && !meta.item ? SC_SPECIAL[`${meta.type}|${meta.op}`] : null;
  const typePic = meta && !meta.item ? typePicture(meta.type) : null;
  if (special) box.append(itemPic(special, false));
  else if (typePic) box.append(h('img', { src: typePic, alt: '' }));
  else if (meta && !meta.item && meta.type === 'falling') box.append(sci('material-symbols:falling', 's24'));
  else if (meta && meta.type === 'melee') box.append(sci('mdi:knife-military', 's24'));
  else box.append(itemPic(meta && meta.item ? meta.item : '-1', !!(meta && meta.item)));
  if (slot) box.append(slot);
  return box;
}
// An operator's icon (40 px in a row, 26 and 32 in the lobby), or stats.cc's empty square when there
// is none.
function scOp(slug, size = 40, cls = '') {
  const px = { width: `${size}px`, height: `${size}px` };
  const none = () => h('div', { class: `sc-op none${cls ? ` ${cls}` : ''}`, style: px });
  if (!slug) return none();
  const img = h('img', { class: `sc-op${cls ? ` ${cls}` : ''}`, src: `/opicon/${slug}.svg?t=${TOKEN}`, alt: '', width: size, height: size, style: px, draggable: 'false' });
  img.addEventListener('error', () => img.replaceWith(none()), { once: true });
  return img;
}

// The clip's round as stats.cc's report reads a round: every hit with its game time, who played and
// who died, and the round's clock. Clips saved before 1.5.0 kept fewer of the round's hits and no
// players or deaths: those come from the hits they have.
const byT = (a, b) => a.t - b.t;
function roundModel(c) {
  const raw = (c.hits || []).filter((x) => x && Number.isFinite(x.amount));
  const list = Array.isArray(c.players) ? c.players : [];
  let me = list.find((p) => p.me) ? list.find((p) => p.me).id : null;
  for (const x of raw) {
    if (me != null) break;
    if (x.byMe && x.from != null) me = x.from;
    else if (x.toMe && x.to != null) me = x.to;
  }
  if (me == null) me = 'me';
  const idOf = (id, name) => (id != null ? id : name ? `name:${name}` : null);
  const hits = raw.map((x) => {
    const from = x.byMe ? me : idOf(x.from, x.fromName);
    const to = x.toMe ? me : idOf(x.to, x.toName);
    const tt = x.tt || (x.byMe ? (x.toEnemy === false ? 'friendly' : 'enemy')
      : x.toMe ? (x.fromEnemy === false ? 'friendly' : 'enemy')
        : x.fromEnemy === false ? 'enemy' : x.fromEnemy ? 'friendly' : 'unknown');
    return { ...x, from, to, tt, t: Number.isFinite(x.t) ? x.t : Math.round((x.at || 0) * 1000), src: x.src != null ? x.src : String(x.item || x.type) };
  }).filter((x) => x.from != null && x.to != null).sort(byT);
  // Clips saved before the health before each hit was kept: the health the last hit left.
  const left = new Map();
  for (const x of hits) {
    if (x.pre == null) x.pre = x.hp > 0 ? x.hp + x.amount : left.has(x.to) ? left.get(x.to) : Math.min(x.max || 100, x.amount);
    left.set(x.to, x.hp);
  }
  const players = new Map();
  for (const p of list) players.set(p.id, { id: p.id, name: p.name || null, op: p.op || null, enemy: !!p.enemy, me: !!p.me, guns: p.guns || [], alive: p.alive != null ? p.alive : null });
  if (!players.has(me)) {
    const pl = c.player || {};
    players.set(me, { id: me, name: null, op: pl.operator || null, enemy: false, me: true, guns: pl.weapon ? [{ name: pl.weapon, att: [] }] : [] });
  }
  for (const x of hits) {
    if (!players.has(x.to)) players.set(x.to, { id: x.to, name: x.toName || null, op: x.toOperator || null, enemy: x.toEnemy !== false, me: false, guns: [] });
    if (!players.has(x.from)) players.set(x.from, { id: x.from, name: x.fromName || null, op: x.fromOperator || null, enemy: x.fromEnemy === true || (x.toMe && x.fromEnemy !== false), me: false, guns: [] });
  }
  let deaths = Array.isArray(c.deaths) ? c.deaths.map((d) => ({ t: d.t, victim: d.victim, killer: d.killer })) : null;
  if (!deaths) {
    deaths = [];
    const dead = new Set();
    for (const x of hits) {
      if (dead.has(x.to) || !(x.state === 'dead' || (x.hp <= 0 && x.state !== 'downed'))) continue;
      dead.add(x.to);
      deaths.push({ t: x.t, victim: x.to, killer: x.from });
    }
    for (const k of c.kills || []) {
      const p = [...players.values()].find((q) => !q.me && q.name && q.name === k.victim);
      if (p && !dead.has(p.id)) { dead.add(p.id); deaths.push({ t: null, victim: p.id, killer: me }); }
    }
  }
  const round = c.round || {};
  return { me, hits, players, deaths, no: round.no || null, actionAt: round.actionAt != null ? round.actionAt : null, plantAt: round.plantAt != null ? round.plantAt : null, legacy: !(c.hitsV >= 3), duration: c.duration || 0 };
}

// The breakdown beside a report row, as stats.cc's hover card: it opens 175 ms after the pointer
// comes onto the row, left of the row with its top level with the row's (on the right, or moved up,
// when it would not fit there; under the row in a window too narrow for either), stays while the
// pointer is on the row or on it, and closes 175 ms after the pointer has left both. One at a time.
const HC = { el: null, owner: null, openT: 0, closeT: 0 };
function hcCard() {
  if (HC.el) return HC.el;
  HC.el = h('div', { class: 'sc-card', hidden: true });
  HC.el.addEventListener('pointerenter', () => clearTimeout(HC.closeT));
  HC.el.addEventListener('pointerleave', hcCloseSoon);
  document.body.append(HC.el);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hcClose(); });
  document.addEventListener('pointerdown', (e) => { if (HC.owner && !HC.el.contains(e.target) && !HC.owner.contains(e.target)) hcClose(); }, true);
  window.addEventListener('scroll', hcPlace, true);
  window.addEventListener('resize', hcPlace);
  return HC.el;
}
function hcBind(trigger, build, width = 340) {
  trigger.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch') return;
    clearTimeout(HC.openT);
    if (HC.owner === trigger) { clearTimeout(HC.closeT); return; }
    HC.openT = setTimeout(() => hcOpen(trigger, build, width), 175);
  });
  trigger.addEventListener('pointerleave', () => {
    clearTimeout(HC.openT);
    if (HC.owner === trigger) hcCloseSoon();
  });
}
function hcOpen(trigger, build, width) {
  if (!trigger.isConnected) return;
  const el = hcCard();
  el.style.width = `${width}px`;
  clearTimeout(HC.closeT);
  HC.owner = trigger;
  const draw = () => { fill(el, build()); el.hidden = false; hcPlace(); };
  draw();
  if (!gameItems) loadGameItems().then(() => { if (HC.owner === trigger && gameItems) draw(); });
}
function hcCloseSoon() {
  clearTimeout(HC.closeT);
  const owner = HC.owner;
  HC.closeT = setTimeout(() => { if (HC.owner === owner) hcClose(); }, 175);
}
function hcClose() {
  clearTimeout(HC.openT);
  clearTimeout(HC.closeT);
  HC.owner = null;
  if (HC.el) { HC.el.hidden = true; HC.el.replaceChildren(); }
  hideTip();
}
function hcPlace() {
  const el = HC.el;
  const t = HC.owner;
  if (!el || el.hidden || !t) return;
  if (!t.isConnected) { hcClose(); return; }
  const r = t.getBoundingClientRect();
  const w = el.offsetWidth;
  const ht = el.offsetHeight;
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  let x = r.left - 4 - w;
  let y = r.top;
  if (x < 0) {
    if (r.right + 4 + w <= vw) x = r.right + 4;
    else {
      // No room beside the row (the report is as wide as a narrow window): under it, or over it.
      x = Math.max(0, Math.min(r.left, vw - w));
      y = r.bottom + 4 + ht <= vh || r.top - 4 - ht < 0 ? r.bottom + 4 : r.top - 4 - ht;
    }
  }
  y = Math.max(0, Math.min(y, vh - ht));
  el.style.left = `${Math.round(x)}px`;
  el.style.top = `${Math.round(y)}px`;
}

// SiegeDamageReportItemKillSide: an end of a row, red at the edge when that side died.
const killSide = (side, killed, ...kids) => h('div', { class: `sc-kside ${side}` },
  killed ? h('div', { class: `sc-kside-red ${side}` }) : null, h('div', { class: 'sc-kside-in' }, kids));
const dnum = (n, label) => h('div', { class: 'sc-dnum' }, h('div', { class: 'n' }, n), label ? h('div', { class: 'l' }, label) : null);

// SiegeDamageReport, the window's "Your fights": the rows in the order the fights began, with the
// share of your damage that went into enemies who died.
function fightsView(R, playFrom, no) {
  if (!R) return emptyView(no);
  const me = R.me;
  const mine = R.hits.filter((x) => x.from === me || x.to === me);
  const pairs = new Map();
  for (const x of mine) {
    if (!(x.amount > 0)) continue;
    const key = x.from === me ? x.to : x.from;
    if (!pairs.has(key)) pairs.set(key, { mine: null, target: null, theirs: null, meHit: null });
    const p = pairs.get(key);
    if (x.from === me) {
      const a = p.mine || (p.mine = { events: [], total: 0, item: null, type: null });
      a.events.push(x);
      a.total += x.amount;
      a.item = x.item != null ? x.item : a.item;
      a.type = x.type != null ? x.type : a.type;
      const q = R.players.get(x.to);
      p.target = { id: x.to, mate: q ? !q.enemy : undefined, killed: x.hp <= 0 };
    }
    if (x.from !== me || x.to === me) {
      const a = p.theirs || (p.theirs = { id: x.from, events: [], total: 0, item: null, type: null, mate: undefined });
      a.events.push(x);
      a.total += x.amount;
      a.item = x.item != null ? x.item : a.item;
      a.type = x.type != null ? x.type : a.type;
      const q = R.players.get(x.from);
      a.id = x.from;
      a.mate = q ? !q.enemy : undefined;
      p.meHit = { id: x.to, killed: x.hp <= 0 };
    }
  }
  // DMG CONVERTED: your damage into enemies who died this round, whoever got the kill.
  const enemies = new Set([...R.players.values()].filter((p) => p.enemy).map((p) => p.id));
  const into = new Map();
  for (const x of mine) if (x.from === me && enemies.has(x.to)) into.set(x.to, (into.get(x.to) || 0) + x.amount);
  let conv = 0;
  let total = 0;
  for (const [id, d] of into) { total += d; if (R.deaths.some((k) => k.victim === id)) conv += d; }
  const converted = total ? Math.round((conv / total) * 100) : undefined;

  const list = h('div', { class: 'sc-list' });
  const rows = [...pairs.values()].map((p) => fightRow(R, p, playFrom));
  rows.forEach((row, i) => { list.append(row); if (i < rows.length - 1) list.append(h('hr')); });
  const more = h('div', { class: 'sc-more', hidden: true },
    h('button', { class: 'sc-more-btn', onclick: () => list.scrollBy({ top: list.clientHeight * 0.8, behavior: 'smooth' }) }, 'More fights', sci('ph:caret-down-bold')));
  const check = () => { more.hidden = !(list.scrollTop + list.clientHeight < list.scrollHeight - 4); };
  list.addEventListener('scroll', check);
  const ro = new ResizeObserver(check);
  ro.observe(list);

  const el = h('div', { class: 'sc-report' }, h('hr'),
    !mine.length
      ? emptyBox(R.no)
      : [h('div', { class: 'sc-box sc-head' }, h('span', { class: 'grow' }, 'OUTGOING'),
        converted !== undefined
          ? tipOn(h('div', { class: 'sc-conv' }, h('span', { class: 'v' }, `${converted}%`), h('span', { class: 'l' }, 'DMG CONVERTED')),
            'How much of your damage went into enemies who died this round, whoever got the kill')
          : null,
        h('span', { class: 'grow right' }, 'INCOMING')),
      h('hr'),
      h('div', { class: 'sc-listwrap' }, list, more)],
    h('hr'));
  return { el, stop: () => ro.disconnect() };
}
const emptyBox = (no) => h('div', { class: 'sc-box' }, h('span', { class: 'sc-empty' }, no ? `No data recorded for round ${no}.` : 'No data recorded for this clip.'));
const emptyView = (no) => ({ el: h('div', { class: 'sc-report' }, h('hr'), emptyBox(no), h('hr')), stop: () => {} });

// VirtualWindowDamageReport: the window, with stats.cc's round picker and its three views of a
// round (Your fights, Whole lobby, Round). The rounds of the clip's match come from its match file
// (src/library.js); without one, only the clip's own round can be shown, and only Your fights.
// stats.cc's keybind bar under the window is left out: it is about its in-game window.
const SC_TABS = [
  ['you', 'Your fights', 'Hover a fight for the breakdown'],
  ['lobby', 'Whole lobby', 'Hover a player for their round, AVG is across the match'],
  ['round', 'Round', 'Hover a gadget to find its hits on the timeline'],
];
function damageReport(c, { playFrom }) {
  loadGameItems();
  const clipR = roundModel(c);
  const matchId = c.match && c.match.id;
  const st = { tab: 'you', no: clipR.no, store: null, menu: false };
  let view = null;

  // A round of the match's file as the views read a round. In the clip's own round, hits keep their
  // time in the clip (for a click to play them).
  function storeModel(rd) {
    const R = roundModel({ hits: rd.hits || [], players: rd.players || [], deaths: rd.deaths || [], hitsV: 3, duration: c.duration, player: c.player,
      round: { no: rd.no, actionAt: rd.actionAt, plantAt: rd.plantAt } });
    Object.assign(R, { full: true, startedAt: rd.startedAt != null ? rd.startedAt : null, endedAt: rd.endedAt != null ? rd.endedAt : null,
      listed: new Set((rd.players || []).map((p) => p.id)), rounds: st.store.rounds });
    if (rd.no === clipR.no) {
      const key = (x) => `${x.t}|${x.from}|${x.to}|${x.amount}`;
      const at = new Map(clipR.hits.filter((x) => x.at != null).map((x) => [key(x), x.at]));
      for (const x of R.hits) x.at = at.has(key(x)) ? at.get(key(x)) : null;
    }
    return R;
  }
  function modelFor(no) {
    const rd = st.store && st.store.rounds.find((r) => r.no === no);
    if (rd) return storeModel(rd);
    return no === clipR.no && (c.hits || []).length ? clipR : null;
  }

  const pillText = h('span');
  const menu = h('div', { class: 'sc-menu', hidden: true });
  const pill = h('div', { class: 'sc-pill', onclick: () => { st.menu = !st.menu; drawMenu(); } }, pillText, sci('ph:caret-down', 'sc-caret'), menu);
  const tabs = SC_TABS.map(([key, label]) => h('button', { class: 'sc-tab', onclick: () => { st.tab = key; draw(); } }, label));
  const body = h('div', { class: 'sc-wbody' });
  const hint = h('div');
  const el = h('div', { class: 'sc-window' },
    h('div', { class: 'sc-box sc-top' }, h('h1', null, h('span', null, 'Damage Report')), pill),
    h('div', { class: 'sc-box sc-tabs' }, tabs),
    body,
    h('div', { class: 'sc-box sc-hint' }, hint));
  const rounds = () => (st.store ? st.store.rounds.map((r) => r.no) : [clipR.no]).filter((n) => n != null);
  function drawMenu() {
    menu.hidden = !st.menu;
    if (!st.menu) return;
    fill(menu, rounds().map((no) => h('div', { onclick: () => { if (no !== st.no) { st.no = no; draw(); } } },
      h('span', { class: 'nw' }, `Round ${no}`), no === st.no ? sci('ph:check') : null)));
  }
  const outside = (e) => { if (st.menu && !pill.contains(e.target)) { st.menu = false; drawMenu(); } };
  document.addEventListener('pointerdown', outside, true);
  function draw() {
    if (view) view.stop();
    hcClose();
    const R = modelFor(st.no);
    view = st.tab === 'lobby' ? lobbyView(R, st.no) : st.tab === 'round' ? roundView(R, st.no) : fightsView(R, playFrom, st.no);
    fill(body, view.el);
    pillText.textContent = `Round ${st.no}`;
    pill.hidden = st.no == null;
    tabs.forEach((b, i) => b.classList.toggle('on', SC_TABS[i][0] === st.tab));
    hint.textContent = SC_TABS.find((t) => t[0] === st.tab)[2];
    drawMenu();
  }
  draw();
  if (matchId) {
    api(`/api/matches/${encodeURIComponent(matchId)}`).then((store) => {
      if (!store || !Array.isArray(store.rounds) || !store.rounds.length || !el.isConnected) return;
      st.store = store;
      if (st.no == null || !store.rounds.some((r) => r.no === st.no)) st.no = st.no != null ? st.no : store.rounds[store.rounds.length - 1].no;
      draw();
    }).catch(() => {});
  }
  return { el, stop: () => { if (view) view.stop(); hcClose(); document.removeEventListener('pointerdown', outside, true); } };
}

// SiegeDamageReportLobby, the "Whole lobby" view: every player of the round by team, with their
// damage (and its share of their team's), damage taken, kills and average damage per round in the
// match; pointing at one opens their round.
function lobbyView(R, no) {
  if (!R || !R.full) return emptyView(no);
  const ev = R.hits.filter((x) => x.amount > 0);
  const all = (R.rounds || []).flatMap((r) => r.hits || []);
  const played = Math.max((R.rounds || []).length, 1);
  const rows = [...R.players.values()].filter((p) => R.listed.has(p.id)).map((p) => {
    const dealt = ev.filter((x) => x.from === p.id && x.tt === 'enemy').reduce((a, x) => a + x.amount, 0);
    const taken = ev.filter((x) => x.to === p.id).reduce((a, x) => a + x.amount, 0);
    const match = all.filter((x) => x.from === p.id && x.tt === 'enemy').reduce((a, x) => a + (x.amount || 0), 0);
    const kills = R.deaths.filter((d) => d.killer === p.id && (R.players.get(d.victim) || {}).enemy !== p.enemy).length;
    return { p, dealt, taken, kills, alive: p.alive !== false, avg: Math.round(match / played) };
  });
  const team = (enemy) => {
    const list = rows.filter((r) => r.p.enemy === enemy).sort((a, b) => b.dealt - a.dealt);
    const sum = list.reduce((a, r) => a + r.dealt, 0);
    return list.map((r) => ({ ...r, share: sum ? r.dealt / sum : 0 }));
  };
  const head = (label) => h('div', { class: 'sc-box sc-lob-head' }, h('span', { class: 'grow' }, label),
    tipOn(h('div', { class: 'sc-tipw w24' }, 'DAMAGE'), "Damage dealt this round. The bar is their share of the team's damage"),
    tipOn(h('div', { class: 'sc-tipw w9 end' }, 'TAKEN'), 'Damage taken this round'),
    tipOn(h('div', { class: 'sc-tipw w5 end' }, 'K'), 'Kills this round'),
    tipOn(h('div', { class: 'sc-tipw w9 end' }, 'AVG'), 'Average damage per round this match'));
  const teams = [['YOUR TEAM', 'blue', team(false)], ['ENEMY TEAM', 'orange', team(true)]];
  const el = h('div', { class: 'sc-report' }, h('hr'), teams.map(([label, color, list]) => [head(label), h('hr'), list.map((r) => {
    const row = h('div', { class: `sc-box sc-lob-row${r.p.me ? ' me' : ''}` },
      h('span', { class: `sc-bar ${color}` }),
      scOp(r.p.op ? A.opSlug(r.p.op) : null, 26, r.alive ? '' : 'dead'),
      h('span', { class: 'sc-lob-name' }, r.p.name || ''),
      h('div', { class: 'sc-lob-dmg' }, h('div', { class: 'track' }, h('div', { class: `fill ${color}`, style: { width: `${r.share * 100}%` } })), h('span', { class: 'v' }, r.dealt)),
      h('span', { class: 'n9 dim' }, r.taken),
      h('span', { class: 'n5' }, r.kills),
      h('span', { class: 'n9 dim' }, r.avg));
    hcBind(row, () => lobbyPlayer(R, r.p, r.share), 320);
    return row;
  }), h('hr')]));
  return { el, stop: () => {} };
}

// SiegeDamageReportLobbyPlayer: one player's round. How it ended for them, their damage dealt,
// taken and share of their team's, who they hit and who hit them (with where on the body, and who
// died to them), and the kinds of damage they dealt.
function lobbyPlayer(R, p, share) {
  const ev = R.hits.filter((x) => x.amount > 0);
  const dealt = ev.filter((x) => x.from === p.id && x.tt === 'enemy');
  const taken = ev.filter((x) => x.to === p.id);
  const sum = (list) => list.reduce((a, x) => a + x.amount, 0);
  const died = (victim, killer) => R.deaths.some((d) => d.victim === victim && d.killer === killer);
  const byPlayer = (list, idOf, killed) => {
    const m = new Map();
    for (const x of list) { const id = idOf(x); m.set(id, (m.get(id) || 0) + x.amount); }
    return [...m].map(([id, damage]) => { const q = R.players.get(id); return { id, name: q && q.name != null ? q.name : 'Unknown', enemy: q ? q.enemy : undefined, damage, killed: killed(id) }; })
      .sort((a, b) => b.damage - a.damage);
  };
  const death = R.deaths.find((d) => d.victim === p.id);
  const last = taken[taken.length - 1];
  const end = death
    ? { dead: true, text: `Killed by ${(R.players.get(death.killer) || {}).name || 'unknown'}` }
    : { dead: false, text: last ? `Survived on ${last.hp} HP` : 'Survived untouched' };
  const types = [...new Set(dealt.map((x) => x.type))];
  const part = (label, list, people, none) => h('div', { class: 'sc-lp-sec' }, h('span', { class: 'lab' }, label),
    people.length
      ? h('div', { class: 'sc-lp-split' }, h('div', { class: 'fig' }, silhouette(list, { size: 46 })),
        h('div', { class: 'sc-lp-who' }, people.map((q) => h('div', null,
          h('span', { class: `trunc ${q.enemy ? 'c-orange' : 'c-blue'}` }, q.name),
          q.killed ? sci('ph:skull-fill', 'sk') : h('span'),
          h('span', { class: 'd' }, q.damage)))))
      : h('span', { class: 'empty' }, none));
  return h('div', { class: 'sc-lp' },
    h('div', { class: `sc-lp-head ${p.enemy ? 'orange' : 'blue'}` }, scOp(p.op ? A.opSlug(p.op) : null, 32), h('span', { class: 'nm' }, p.name),
      h('span', { class: `st ${end.dead ? 'c-bad' : 'c-good'}` }, end.text)),
    h('div', { class: 'sc-lp-tiles' }, [['Dealt', sum(dealt)], ['Taken', sum(taken)], ['Team share', `${Math.round(share * 100)}%`]]
      .map(([label, v]) => h('div', null, h('div', { class: 'v' }, v), h('div', { class: 'l' }, label)))),
    part('DEALT TO', dealt, byPlayer(dealt, (x) => x.to, (id) => died(id, p.id)), 'No damage dealt'),
    part('TAKEN FROM', taken, byPlayer(taken, (x) => x.from, (id) => died(p.id, id)), 'No damage taken'),
    h('div', { class: 'sc-lp-types' }, h('span', { class: 'wide' }, 'DAMAGE TYPES'),
      types.map((t) => tipOn(h('div', { class: 'sc-tipw' }, typeIcon(t, 's16 c-300')), typeLabel(t))),
      types.length ? null : h('span', null, 'None')));
}

// SiegeDamageReportRound, the "Round" view: the round's timeline (your hits, the kills and every
// gadget's hits, with the clock) and each gadget that did damage, by team. Pointing at a mark says
// what it was; pointing at a gadget marks its hits on the timeline.
const SC_PREP = 0.12; // the share of the timeline the prep phase gets
function roundView(R, no) {
  if (!R || !R.full) return emptyView(no);
  const me = R.me;
  const ev = R.hits.filter((x) => x.amount > 0);
  const deaths = R.deaths.filter((d) => Number.isFinite(d.t)).sort((a, b) => a.t - b.t);
  const times = [...ev.map((x) => x.t), ...deaths.map((d) => d.t)];
  const first = times.length ? Math.min(...times) : R.actionAt || R.startedAt || 0;
  const prep = R.actionAt != null && first < R.actionAt;
  const span = { start: R.actionAt != null ? R.actionAt : first, prep: prep ? Math.min(R.startedAt != null ? R.startedAt : first, first) : null,
    end: Math.max(R.endedAt || 0, ...times) };
  const X = (t) => {
    const share = span.prep == null ? 1 : 1 - SC_PREP;
    return span.prep != null && t < span.start ? ((t - span.prep) / Math.max(span.start - span.prep, 1)) * SC_PREP
      : 1 - share + ((t - span.start) / Math.max(span.end - span.start, 1)) * share;
  };
  const labels = R.actionAt == null ? [] : [0, 60000, 120000].map((d) => R.actionAt + d)
    .filter((t) => t < (R.plantAt != null ? R.plantAt : span.end) - 8000)
    .map((t) => ({ x: X(t), text: clockText(180000 - (t - R.actionAt)), planted: false }))
    .concat(R.plantAt != null ? [{ x: X(R.plantAt), text: 'Plant', planted: true }] : []);
  const team = (id) => ((R.players.get(id) || {}).enemy ? 'enemy' : 'ally');
  const nameOf = (id) => (id === me ? 'You' : (R.players.get(id) || {}).name || 'Unknown');
  const clockAt = (t) => { const c = roundClock(R, t); return c ? c.text : ''; };
  const lastHit = (victim, killer) => { let e = null; for (const x of ev) if (x.to === victim && x.from === killer) e = x; return e; };
  const near = (a, b) => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : Infinity) <= 2;
  const groups = [];
  for (const x of ev.filter(isGadget)) {
    const what = x.item != null ? x.item : x.type;
    const g = groups.find((q) => q.owner === x.from && (q.hits[0].item != null ? q.hits[0].item : q.hits[0].type) === what && near(q.hits[0].sp, x.sp));
    if (g) g.hits.push(x);
    else groups.push({ key: `${x.from}-${what}-${groups.length}`, owner: x.from, hits: [x] });
  }
  for (const g of groups) {
    const x = g.hits[0];
    const owner = R.players.get(g.owner);
    Object.assign(g, { team: team(g.owner), name: sourceName(x), ownerName: nameOf(g.owner), op: owner && owner.op ? A.opSlug(owner.op) : null,
      room: roomOf(x.fromRoom, R.legacy), damage: g.hits.reduce((a, h2) => a + h2.amount, 0), clock: clockAt(x.t),
      kills: deaths.filter((d) => d.killer === g.owner && g.hits.includes(lastHit(d.victim, g.owner))).length });
  }
  const lanes = [
    ['YOU', ev.filter((x) => x.from === me || x.to === me).map((x, i) => ({ kind: 'hit', key: `h${i}`, x: X(x.t), hit: x, dealt: x.from === me, gadget: isGadget(x) }))],
    ['KILLS', deaths.map((d, i) => ({ kind: 'kill', key: `k${i}`, x: X(d.t), d }))],
    ['GADGETS', groups.flatMap((g) => g.hits.map((x, j) => ({ kind: 'gadget', key: `${g.key}-${j}`, x: X(x.t), hit: x, group: g.key })))],
  ];
  let hovered = null; // the mark pointed at
  let lit = null; // the gadget pointed at in the list
  const marks = [];
  const info = h('div', { class: 'sc-rt-info' });
  function drawMarks() {
    for (const { m, btn, dot } of marks) {
      btn.classList.toggle('z1', hovered === m.key);
      if (m.kind === 'kill') {
        dot.style.transform = hovered === m.key ? 'scale(1.25)' : '';
        continue;
      }
      const diamond = m.kind === 'gadget' || m.gadget;
      const big = hovered === m.key || (m.kind === 'gadget' && lit === m.group);
      dot.style.transform = `${diamond ? 'rotate(45deg) ' : ''}${big ? 'scale(1.5)' : ''}`.trim();
      dot.classList.toggle('dim', m.kind === 'gadget' && lit != null && lit !== m.group);
    }
  }
  function where(x) {
    if (!x) return {};
    if (isGadget(x)) return { what: sourceName(x), room: roomOf(x.fromRoom, R.legacy) };
    const gun = gunOf(R, x);
    return { what: gun ? gun.name : null, distance: fmtDist(x.dist), room: roomOf(x.room, R.legacy) };
  }
  function drawInfo() {
    const m = lanes.flatMap((l) => l[1]).find((q) => q.key === hovered);
    if (!m) { fill(info, h('span', null, 'Hover a mark for the hit or kill, and where it happened')); return; }
    const p = m.kind === 'kill'
      ? { clock: clockAt(m.d.t), actor: m.d.killer, verb: m.d.hs ? 'headshot' : 'killed', target: m.d.victim, ...where(lastHit(m.d.victim, m.d.killer)) }
      : { clock: clockAt(m.hit.t), actor: m.hit.from, verb: 'hit', amount: `${m.hit.amount} dmg`, target: m.hit.to, ...where(m.hit) };
    const who = (id) => h('span', { class: `trunc ${team(id) === 'enemy' ? 'c-orange' : 'c-blue'}` }, nameOf(id));
    fill(info,
      h('div', { class: 'l1' }, h('span', { class: 'shrink-0 c-300' }, p.clock), h('span', null, '·'), who(p.actor), h('span', { class: 'shrink-0' }, p.verb), who(p.target),
        p.amount ? [h('span', null, '·'), h('span', { class: 'shrink-0 c-200' }, p.amount)] : null),
      h('div', { class: 'l2' }, p.what ? h('span', { class: 'shrink-0 up c-300' }, p.what) : null, p.distance ? h('span', { class: 'shrink-0 c-500' }, p.distance) : null,
        roomEl(p.room, 'c-500')));
  }
  const point = (key) => { if (hovered === key) return; hovered = key; drawMarks(); drawInfo(); };
  const laneEls = lanes.map(([label, list]) => h('div', { class: 'sc-rt-lane' }, h('span', { class: 'sc-rt-lab' }, label),
    h('div', { class: 'sc-rt-track' },
      span.prep != null ? h('div', { class: 'sc-rt-prep', style: { width: `${SC_PREP * 100}%` } }) : null,
      list.map((m) => {
        let dot;
        if (m.kind === 'kill') dot = sci('ph:skull-fill', `s14 ${team(m.d.victim) === 'enemy' ? 'c-blue' : 'c-orange'}${m.d.victim === me ? ' ring' : ''}`);
        else {
          const other = m.kind === 'hit' ? (m.dealt ? m.hit.to : m.hit.from) : null;
          const color = m.kind === 'gadget' ? (team(m.hit.from) === 'enemy' ? 'orange' : 'blue')
            : other === me || team(other) === 'ally' ? 'grey' : m.dealt ? 'blue' : 'orange';
          dot = h('span', { class: `sc-dot ${color}${m.kind === 'gadget' || m.gadget ? ' diamond' : ''}` });
        }
        const btn = h('button', { class: 'sc-mk', style: { left: `${m.x * 100}%` }, onmouseenter: () => point(m.key) }, dot);
        marks.push({ m, btn, dot });
        return btn;
      }))));
  const head = (label) => h('div', { class: 'sc-box sc-lob-head' }, h('span', { class: 'grow' }, label),
    tipOn(h('div', { class: 'sc-tipw w9 end' }, 'DMG'), 'Damage the gadget dealt'), h('span', { class: 'w4' }),
    tipOn(h('div', { class: 'sc-tipw w9 end' }, 'AT'), 'When it first went off'));
  const gadgetRow = (g, color) => {
    const kills = g.kills ? tipOn(h('div', { class: 'sc-tipw w4 end' }, sci('ph:skull-fill', 's14 c-bad')), g.kills > 1 ? `Got ${g.kills} kills` : 'Got a kill') : h('div', { class: 'sc-tipw w4 end' });
    return h('div', { class: 'sc-box sc-gad-row', onmouseenter: () => { lit = g.key; drawMarks(); }, onmouseleave: () => { lit = null; drawMarks(); } },
      h('span', { class: `sc-bar ${color}` }),
      itemImage({ item: g.hits[0].item, type: g.hits[0].type, op: g.op }, null, 'w8'),
      h('div', { class: 'sc-gad-txt' }, h('span', { class: 'nm' }, g.name),
        h('span', { class: 'sub' }, roomEl(g.room, 'c-500'), h('span', { class: 'shrink-0' }, '·'), h('span', { class: 'own' }, g.ownerName))),
      h('span', { class: 'dmg' }, g.damage), kills, h('span', { class: 'at' }, g.clock));
  };
  const el = h('div', { class: 'sc-report' }, h('hr'),
    h('div', { class: 'sc-box sc-rt' },
      h('div', { class: 'sc-rt-legend' }, h('span', { class: 'wide' }, 'ROUND TIMELINE'),
        h('span', { class: 'keys' }, h('span', null, h('span', { class: 'd6 blue' }), 'YOURS'), h('span', null, h('span', { class: 'd6 orange' }), 'THEIRS'))),
      h('div', { class: 'sc-rt-lanes', onmouseleave: () => point(null) }, laneEls),
      h('div', { class: 'sc-rt-times' }, span.prep != null ? h('span', { class: 'prep' }, 'PREP') : null,
        labels.map((l) => h('span', { class: `lbl${l.planted ? ' c-warn' : ''}`, style: { left: `${l.x * 100}%` } }, l.planted ? sci('mdi:bomb') : l.text))),
      info),
    h('hr'),
    h('div', { class: 'sc-list sc-list-plain' }, [['ENEMY GADGETS', 'orange', 'enemy'], ["YOUR TEAM'S GADGETS", 'blue', 'ally']].map(([label, color, side]) => {
      const list = groups.filter((g) => g.team === side);
      return [head(label), h('hr'), list.length ? list.map((g) => gadgetRow(g, color)) : h('div', { class: 'sc-box sc-gad-empty' }, 'No gadget damage this round'), h('hr')];
    })));
  drawMarks();
  drawInfo();
  return { el, stop: () => {} };
}

// SiegeDamageReportItem: one row (your damage and kill on the left, theirs on the right, their
// operator, what did the damage and their name in the middle) and its breakdown.
function fightRow(R, p, playFrom) {
  const me = R.me;
  const otherId = p.theirs ? p.theirs.id : p.target ? p.target.id : null;
  const other = R.players.get(otherId) || null;
  const self = R.players.get(me) || null;
  const myOp = self && self.op ? A.opSlug(self.op) : null;
  const theirOp = other && other.op ? A.opSlug(other.op) : null;
  const iKilled = R.deaths.find((d) => d.killer === me && d.victim === otherId) || null;
  const theyKilled = R.deaths.find((d) => d.victim === me && d.killer === otherId) || null;
  const k = p.mine ? p.mine.events.slice().sort(byT) : [];
  const v = p.theirs ? p.theirs.events.slice().sort(byT) : [];
  // What did the damage: what killed, else what they hit you with, else what you hit them with.
  let meta = null;
  if (p.meHit && p.meHit.killed) meta = { item: p.theirs.item, type: p.theirs.type, op: theirOp };
  else if (p.target && p.target.killed) meta = { item: p.mine.item, type: p.mine.type, op: myOp };
  else if (p.theirs && p.theirs.type) meta = { item: p.theirs.item, type: p.theirs.type, op: theirOp };
  else if (p.mine && p.mine.type) meta = { item: p.mine.item, type: p.mine.type, op: myOp };
  // Where the killing hit landed: the hit that left no health, else the last hit of the killer.
  const killZone = (events, kill) => {
    const fatal = events.find((x) => x.hp <= 0);
    const last = events[events.length - 1];
    if (fatal) return fatal.zone;
    return kill && last && kill.killer === last.from ? last.zone : null;
  };
  const allLit = (events) => { const fatal = events.find((x) => x.hp <= 0); return fatal ? fatal.type !== 'bullet' : false; };
  // What else happened to them: who helped your kill, who finished your damage, or that they lived.
  let credit = null;
  if (other && other.enemy) {
    const onThem = R.hits.filter((x) => x.to === otherId && x.amount > 0);
    const yours = onThem.filter((x) => x.from === me).reduce((a, x) => a + x.amount, 0);
    const max = onThem[0] ? onThem[0].max : 100;
    const nameOf = (id) => { const q = R.players.get(id); return q && q.name != null ? q.name : 'a teammate'; };
    if (iKilled) {
      const by = new Map();
      for (const x of onThem) if (x.from !== me && x.tt === 'enemy') by.set(x.from, (by.get(x.from) || 0) + x.amount);
      const top = [...by].sort((a, b) => b[1] - a[1])[0];
      if (top) credit = { kind: 'assisted', text: `${nameOf(top[0])} did ${top[1]} of their ${max} HP before you got the kill` };
    } else if (yours) {
      const death = R.deaths.find((d) => d.victim === otherId);
      const last = onThem[onThem.length - 1];
      credit = death
        ? { kind: 'finished', text: `You did ${yours} of their ${max} HP, then ${nameOf(death.killer)} got the kill` }
        : { kind: 'survived', text: `You did ${yours} of their ${max} HP, but they survived the round on ${last ? last.hp : 0} HP` };
    }
  }
  const named = !!(other && other.name);
  const slot = h('span', { class: `sc-uname${named ? '' : ' cap'}` }, h('span', { class: 'trunc' }, named ? other.name : theirOp || 'Unknown'),
    credit ? sci(credit.kind === 'survived' ? 'ph:person-simple-run-fill' : 'ph:handshake-fill', `shrink-0 ${credit.kind === 'survived' ? 'c-warn' : 'c-good'}`) : null);
  const mate = (p.theirs && p.theirs.mate) || (p.target && p.target.mate);
  const row = h('div', { class: 'sc-box sc-row' },
    mate ? h('div', { class: 'sc-mate' }) : null,
    killSide('left', !!iKilled, dnum(p.mine ? p.mine.total : 0, iKilled ? 'KILLED' : null),
      silhouette(k, { killZone: killZone(k, iKilled), all: allLit(k), side: 'left', cls: 'sil-l' })),
    scOp(theirOp || myOp),
    itemImage(meta, slot),
    killSide('right', !!theyKilled, silhouette(v, { killZone: killZone(v, theyKilled), all: allLit(v), cls: 'sil-r' }),
      dnum(p.theirs ? p.theirs.total : 0, theyKilled ? 'KILLED YOU' : null)));
  const item = h('div', null, row);
  hcBind(item, () => [
    self && other && other.enemy ? duel(R, otherId, named ? other.name : theirOp || 'Unknown', credit, playFrom) : null,
    hitTable(R, 'blue', k, myOp),
    hitTable(R, 'orange', v, theirOp),
  ]);
  // A click plays the fight from just before its first hit in the clip.
  const inClip = [...k, ...v].filter((x) => x.at != null && x.at >= 0 && x.at <= R.duration).sort(byT);
  if (inClip.length && playFrom) item.addEventListener('click', () => playFrom(inClip[0].at - 1.5));
  return item;
}

// SiegeDamageReportDuel: you against one enemy. Who won, who hit first and how long the other took to
// hit back, the credit line, both players' health through the fight (each exchange of hits, less
// than 2 s apart, gets room for its length, the quiet time between them is a break marked with its
// length) and, pointed at, each hit: when, who, where on the body, the damage, the rooms and height.
const DU = { W: 306, H: 96, L: 26, TOP: 18, BOT: 76, PAD: 90, GAP: 2000, BRK: 22 };
function duel(R, enemy, enemyName, credit, playFrom) {
  const me = R.me;
  const ev = R.hits.filter((x) => x.amount > 0 && ((x.from === me && x.to === enemy) || (x.from === enemy && x.to === me)));
  if (!ev.length) return null;
  const groups = [];
  for (const x of ev) { const g = groups[groups.length - 1]; if (g && x.t - g[g.length - 1].t <= DU.GAP) g.push(x); else groups.push([x]); }
  const first = ev[0].t;
  const lastT = ev[ev.length - 1].t;
  const spans = groups.map((g) => g[g.length - 1].t - g[0].t + DU.PAD * 2);
  const sum = spans.reduce((a, b) => a + b, 0);
  const room = DU.W - DU.L - DU.BRK * (groups.length - 1);
  let off = DU.L;
  const lay = groups.map((g, i) => { const w = (spans[i] / sum) * room; const o = { g, off, w, span: spans[i] }; off += w + DU.BRK; return o; });
  const xOf = (e) => { const o = lay.find((q) => q.g.includes(e)); return o.off + ((e.t - o.g[0].t + DU.PAD) / o.span) * o.w; };
  const breaks = lay.slice(1).map((o, i) => ({ x: o.off - DU.BRK / 2, s: ((o.g[0].t - lay[i].g[lay[i].g.length - 1].t) / 1000).toFixed(0) }));
  const clock = (t) => roundClock(R, t) || { text: `${((t - first) / 1000).toFixed(1)}s`, planted: false };
  const labels = groups.flatMap((g) => {
    const a = { x: xOf(g[0]), anchor: 'start', ...clock(g[0].t) };
    const b = { x: xOf(g[g.length - 1]), anchor: 'end', ...clock(g[g.length - 1].t) };
    return b.x - a.x >= 48 && b.text !== a.text ? [a, b] : [a];
  });
  const maxOf = (o) => { const x = R.hits.find((e) => e.to === o); return x ? x.max : 100; };
  const hpBefore = (o, s) => { let hp = null; for (const e of R.hits) { if (e.t >= s) break; if (e.to === o) hp = e.hp; } return hp != null ? hp : maxOf(o); };
  const line = (o) => {
    const max = maxOf(o);
    const y = (z) => DU.TOP + (1 - z / max) * (DU.BOT - DU.TOP);
    let d = `M ${DU.L} ${y(hpBefore(o, first))}`;
    const dots = [];
    for (const e of ev) {
      if (e.to !== o) continue;
      const X = xOf(e);
      d += ` H ${X} V ${y(e.pre)} V ${y(e.hp)}`;
      dots.push({ x: X, y: y(e.hp), e });
    }
    return { d: `${d} H ${DU.W}`, dots };
  };
  const mineLine = line(me);
  const theirLine = line(enemy);
  const died = (o, by) => R.deaths.some((d) => d.victim === o && d.killer === by);
  const won = died(enemy, me);
  const lost = died(me, enemy);
  const outcome = won && lost ? 'traded' : won ? 'won' : lost ? 'lost' : 'even';
  const both = groups.find((g) => g.some((e) => e.from === me) && g.some((e) => e.from === enemy));
  const myFirst = both && both.find((e) => e.from === me);
  const theirFirst = both && both.find((e) => e.from === enemy);
  const replyByYou = myFirst && theirFirst ? theirFirst.t < myFirst.t : undefined;
  const gapMs = myFirst && theirFirst ? Math.abs(myFirst.t - theirFirst.t) : undefined;
  const firstByYou = ev[0].from === me;
  let note = credit ? { text: credit.text, good: credit.kind !== 'survived' } : null;
  if (!credit && outcome === 'lost') {
    const o = R.deaths.find((d) => d.victim === enemy && d.killer !== me);
    if (!o) note = { text: `${enemyName} survived the round`, good: false };
    else {
      const q = R.players.get(o.killer);
      let y = null;
      for (const e of R.hits) if (e.to === enemy && e.from === o.killer) y = e;
      note = { text: `${q && q.name != null ? q.name : 'A teammate'} traded you${y && y.t > lastT ? ` ${((y.t - lastT) / 1000).toFixed(1)}s later` : ''}`, good: true };
    }
  }

  const text = (x, y, anchor, cls, s) => { const t = svgEl('text', { x, y, 'text-anchor': anchor, class: cls }); t.textContent = s; return t; };
  const svg = svgEl('svg', { width: DU.W, height: DU.H, class: 'sc-chart' });
  svg.append(svgEl('rect', { x: DU.L, y: DU.TOP - 6, width: DU.W - DU.L, height: DU.BOT - DU.TOP + 12, rx: 2, class: 'c-bg' }));
  for (const yy of [DU.TOP, DU.BOT]) {
    svg.append(svgEl('line', { x1: DU.L, x2: DU.W, y1: yy, y2: yy, class: 'c-grid', 'stroke-dasharray': '2 3' }));
    svg.append(text(DU.L - 3, yy + 3, 'end', 'c-txt', yy === DU.TOP ? 'FULL' : '0'));
  }
  for (const b of breaks) {
    svg.append(svgEl('rect', { x: b.x - 5, y: 0, width: 10, height: DU.BOT + 6, class: 'c-cut' }));
    for (const dx of [-3, 3]) svg.append(svgEl('line', { x1: b.x + dx, x2: b.x + dx, y1: DU.TOP - 6, y2: DU.BOT + 6, class: 'c-brk', 'stroke-dasharray': '3 2' }));
    svg.append(text(b.x, 10, 'middle', 'c-txt', `${b.s}s `));
  }
  for (const l of labels) svg.append(text(l.x, DU.H - 3, l.anchor, `c-time${l.planted ? ' planted' : ''}`, l.text));
  const hover = svgEl('line', { y1: DU.TOP - 6, y2: DU.BOT + 6, class: 'c-hover', visibility: 'hidden' });
  svg.append(hover,
    svgEl('path', { d: theirLine.d, fill: 'none', class: 'c-them', 'stroke-width': 2 }),
    svgEl('path', { d: mineLine.d, fill: 'none', class: 'c-you', 'stroke-width': 2 }));
  const dots = new Map();
  for (const [ln, cls] of [[theirLine, 'c-dot you'], [mineLine, 'c-dot them']]) {
    for (const dt of ln.dots) { const el = svgEl('circle', { cx: dt.x, cy: dt.y, r: 3.5, class: cls, 'stroke-width': 1.5 }); dots.set(dt.e, el); svg.append(el); }
  }

  const info = h('div', { class: 'sc-duel-info' });
  const where = h('div', { class: 'sc-duel-where' });
  let cur = null;
  function drawInfo() {
    const x = cur;
    if (x) {
      const c = clock(x.t);
      const byYou = x.from === me;
      const z = x.zone ? x.zone.replace(/_/g, ' ') : '';
      const zone = x.type === 'bullet' && x.zone !== 'invalid' && x.zone !== 'clothing' && z ? z.charAt(0).toUpperCase() + z.slice(1) : null;
      fill(info,
        c.planted ? tipOn(h('div', { class: 'sc-tipw' }, sci('mdi:bomb', 'c-warn')), 'Time left on the defuser') : null,
        h('span', { class: c.planted ? 'c-warn' : 'c-300' }, c.text),
        h('span', null, '·'),
        h('span', { class: byYou ? 'c-blue' : 'c-orange' }, byYou ? 'You hit them' : 'They hit you'),
        h('span', null, '·'),
        zone ? h('span', { class: 'trunc' }, zone) : tipOn(h('div', { class: 'sc-tipw' }, typeIcon(x.type, 's14 c-300')), typeLabel(x.type)),
        h('span', { class: 'sc-duel-dmg' }, `${x.amount} dmg, ${x.hp} HP left`));
    } else fill(info, h('span', null, 'Hover the chart for each hit, when and where it landed'));
    const g = cur || ev[0];
    const gadget = isGadget(g);
    const byYou = g.from === me;
    fill(where,
      !gadget && g.dist != null ? h('span', { class: 'shrink-0 c-200' }, fmtDist(g.dist)) : null,
      roomEl(roomOf(g.fromRoom, R.legacy), gadget ? 'c-500' : byYou ? 'c-blue' : 'c-orange'),
      sci('ph:arrow-right-bold', 'shrink-0'),
      roomEl(roomOf(g.room, R.legacy), byYou ? 'c-orange' : 'c-blue'),
      !gadget && g.elev ? h('span', { class: 'sc-duel-elev' }, sci(g.elev === 'above' ? 'ph:arrow-fat-down-fill' : 'ph:arrow-fat-up-fill'), g.elev) : null);
  }
  const nearest = (e) => {
    const mx = e.clientX - svg.getBoundingClientRect().left;
    let best = null;
    let bd = Infinity;
    for (const x of ev) { const d = Math.abs(xOf(x) - mx); if (d < bd) { bd = d; best = x; } }
    return best;
  };
  const show = (x) => {
    if (x === cur) return;
    if (cur && dots.get(cur)) dots.get(cur).setAttribute('r', 3.5);
    cur = x;
    if (x && dots.get(x)) dots.get(x).setAttribute('r', 5);
    if (x) { const X = xOf(x); hover.setAttribute('x1', X); hover.setAttribute('x2', X); }
    hover.setAttribute('visibility', x ? 'visible' : 'hidden');
    drawInfo();
  };
  svg.addEventListener('mousemove', (e) => show(nearest(e)));
  svg.addEventListener('mouseleave', () => show(null));
  // A click plays the hit, when it is in the clip.
  svg.addEventListener('click', (e) => { const x = nearest(e); if (x && playFrom && x.at != null && x.at >= 0 && x.at <= R.duration) playFrom(x.at - 1.5); });
  drawInfo();

  const badge = { won: `WON ON ${hpBefore(me, lastT + 1)} HP`, lost: `LOST · THEY HAD ${hpBefore(enemy, lastT + 1)} HP`, traded: 'TRADED', even: 'NO KILL' }[outcome];
  return h('div', { class: 'sc-duel' },
    h('div', { class: 'sc-box sc-duel-in' },
      h('div', { class: 'sc-duel-top' },
        h('span', { class: 'sc-duel-vs' }, h('span', { class: 'vs' }, 'DUEL vs'), h('span', { class: 'nm' }, enemyName)),
        h('span', { class: `sc-badge ${outcome}` }, badge)),
      h('div', { class: 'sc-tiles' },
        h('div', { class: 'sc-tile' }, h('div', { class: `v ${firstByYou ? 'c-blue' : 'c-orange'}` }, firstByYou ? 'You' : 'Them'), h('div', { class: 'l' }, 'First hit')),
        tipOn(h('div', { class: 'sc-tile col' }, h('div', { class: 'v num' }, gapMs !== undefined ? `${(gapMs / 1000).toFixed(2)}s` : '-'),
          h('div', { class: 'l' }, replyByYou === false ? 'They hit back' : 'You hit back')),
        replyByYou === false ? 'How long they took to land a hit after your first one' : 'How long you took to land a hit after their first one'),
        h('div', { class: 'sc-tile' }, groups.length > 1
          ? [h('div', { class: 'v num' }, groups.length), h('div', { class: 'l' }, 'Exchanges')]
          : [h('div', { class: 'v num' }, `${((lastT - first) / 1000).toFixed(2)}s`), h('div', { class: 'l' }, 'Fight length')])),
      note ? h('div', { class: `sc-note ${note.good ? 'c-good' : 'c-warn'}` }, sci(note.good ? 'ph:handshake-fill' : 'ph:person-simple-run-fill', 'shrink-0'), h('span', { class: 'trunc' }, note.text)) : null,
      h('div', { class: 'sc-legend' }, h('span', { class: 'wide' }, 'HEALTH OVER TIME'),
        h('span', { class: 'keys' }, h('span', null, h('span', { class: 'sw you' }), 'YOUR HP'), h('span', null, h('span', { class: 'sw them' }), 'THEIR HP'))),
      svg, info, where));
}

// SiegeDamageReportItemHoverContent: your hits on them (YOU DEALT, blue) or theirs on you (YOU
// RECEIVED, orange). Hits in a row from the same source make one line; bullets also need the same
// part of the body.
function hitTable(R, side, events, op) {
  const blue = side === 'blue';
  const groups = [];
  let g = null;
  for (const x of events) {
    const last = g && g[g.length - 1];
    const same = !!last && x.src === last.src;
    if (g && (x.type === 'bullet' ? same && partOf(x.zone) === partOf(last.zone) : same)) g.push(x);
    else { if (g) groups.push(g); g = [x]; }
  }
  if (g) groups.push(g);
  const detail = (grp) => {
    const c = grp[0];
    if (isGadget(c)) return { name: sourceName(c), att: [], room: roomOf(c.fromRoom, R.legacy) };
    const gun = gunOf(R, c);
    const dist = fmtDist(c.dist);
    if (!gun && !dist) return null;
    return { name: gun ? gun.name : null, att: gun ? gun.att : [], dist, elev: c.elev };
  };
  const nameSlot = (m) => {
    const wrap = h('div', { class: 'sc-tipw sc-src' }, h('span', { class: `sc-src-name${m.att.length ? ' att' : ''}` }, m.name));
    return m.att.length ? tipOn(wrap, () => h('div', { class: 'sc-att' }, m.att.map(([slot, name]) => [h('span', { class: 'k' }, slot), h('span', null, name)]))) : wrap;
  };
  const w = blue ? 'w60' : 'w80';
  return h('div', null,
    h('div', { class: `sc-ht-title ${side}` }, blue ? 'YOU DEALT' : 'YOU RECEIVED'),
    h('div', { class: 'sc-ht' },
      h('div', { class: `sc-ht-h ${w}` }, 'Damage'),
      h('div', { class: 'sc-ht-h w80' }, 'Hits'),
      h('div', { class: 'sc-ht-h w80' }, 'Source'),
      !events.length
        ? h('div', { class: 'span3' }, h('div', { class: 'sc-ht-none' }, blue ? 'NO DAMAGE DEALT' : 'NO DAMAGE RECEIVED'))
        : groups.map((grp) => {
          const m = detail(grp);
          const last = grp[grp.length - 1];
          return [
            h('div', { class: `sc-ht-dmg ${w}` },
              h('span', { class: 'sum' }, grp.reduce((a, x) => a + x.amount, 0)),
              m && (m.room || m.dist || m.elev) ? h('span', { class: 'det' },
                m.room ? roomEl(m.room) : null,
                m.dist ? h('span', { class: 'num' }, m.dist) : null,
                m.elev ? h('span', { class: 'elev' }, sci(m.elev === 'above' ? 'ph:arrow-fat-down-fill' : 'ph:arrow-fat-up-fill'), m.elev === 'above' ? 'Above' : 'Below') : null) : null,
              blue && last.hp <= 0 ? sci('ph:skull-fill', 'sc-ht-skull') : null),
            h('div', { class: 'sc-ht-hits' }, silhouette(grp, { killZone: blue && last.hp <= 0 ? last.zone : null, all: grp[0].type !== 'bullet', mode: 'individual', size: 32 })),
            h('div', { class: 'sc-ht-src' }, itemImage({ item: grp[0].item, type: grp[0].type, op }, m && m.name ? nameSlot(m) : null)),
          ];
        })));
}

const SIDE_NAMES = { attacker: 'Attack', defender: 'Defense' };
const MOMENT_NAMES = { clutch: 'Clutch', plant: 'Defuser planted', defuse: 'Defuser disabled', death: 'Died', manual: 'Saved with the hotkey', kill: 'Kill', headshot: 'Headshot' };
// A marker's own label, unless it is only its type (hotkey clips have 'manual').
const momentName = (m) => (m.label && m.label !== m.type ? m.label : MOMENT_NAMES[m.type] || m.type);
// Resolves when the element fires the event, or after ms in any case.
function once(el, ev, ms) {
  return new Promise((resolve) => {
    const done = () => { clearTimeout(t); el.removeEventListener(ev, done); resolve(); };
    const t = setTimeout(done, ms);
    el.addEventListener(ev, done);
  });
}

function renderClip(id) {
  const c = S.clips.find((x) => x.id === id);
  if (!c) {
    fill(main, h('div', { class: 'clip-top' }, backBtn()), h('div', { class: 'empty card' }, h('h3', null, 'Clip not found'), h('p', null, 'It may have been deleted.')));
    return;
  }
  const D = Math.max(0.1, c.duration || 0);
  const E = {
    in: 0, out: D, format: 'original', cropX: 0.5, resolution: 0, fps: 0, speed: 1, volume: 1, mute: false,
    maxSizeMB: 0, fade: false, name: c.kind === 'auto' || c.kind === 'manual' ? `${c.title} edit` : c.title, jobId: null,
    loop: localStorage.getItem('sc-loop') !== '0',
  };

  // The clips before and after this one, in the library's current order and filter.
  let order = filteredClips();
  if (!order.some((x) => x.id === c.id)) order = S.clips.slice().sort((a, b) => (b.recordedAt || b.createdAt) - (a.recordedAt || a.createdAt));
  const pos = order.findIndex((x) => x.id === c.id);
  const prevClip = pos > 0 ? order[pos - 1] : null;
  const nextClip = pos >= 0 && pos < order.length - 1 ? order[pos + 1] : null;
  const goClip = (x) => { if (x) location.hash = `#/clip/${x.id}`; };

  // ---- player
  const video = h('video', { src: mediaUrl(c), preload: 'auto', playsinline: true });
  loadVolume(video);
  const cropL = h('div', { class: 'crop-shade', style: { left: 0 } });
  const cropR = h('div', { class: 'crop-shade', style: { right: 0 } });
  const box = h('div', { class: 'crop-box' });
  const cropLayer = h('div', { hidden: true }, cropL, cropR, box);
  // Enemy health: the enemy you are fighting, from the round's damage log.
  const hits = (c.hits || []).slice().sort((a, b) => a.at - b.at);
  const hudEls = { op: h('span', { class: 'hud-op' }), name: h('span', { class: 'hud-name' }), hp: h('span', { class: 'hud-hp' }), fill: h('div', { class: 'hud-fill' }), last: h('div', { class: 'hud-last' }) };
  const hud = h('div', { class: 'hud', hidden: true }, hudEls.op,
    h('div', { class: 'hud-main' }, h('div', { class: 'hud-top' }, hudEls.name, hudEls.hp), h('div', { class: 'hud-bar' }, hudEls.fill), hudEls.last));
  let hudShow = hits.length > 0 && localStorage.getItem('sc-hud') !== '0';
  const enemyHit = (x) => x.toMe && !x.byMe && x.fromEnemy !== false && x.from != null;
  const people = new Map(); // id -> { name, op, max }
  for (const x of hits) {
    if (!x.toMe) {
      const p = people.get(x.to) || {};
      people.set(x.to, { name: x.toName || p.name, op: x.toOperator || p.op, max: Math.max(p.max || 0, x.max || 0) });
    } else if (enemyHit(x)) {
      const p = people.get(x.from) || {};
      people.set(x.from, { name: p.name || x.fromName, op: p.op || x.fromOperator, max: p.max || 0 });
    }
  }
  function engagedAt(t) {
    let who = null;
    let since = -Infinity;
    for (const x of hits) {
      if (x.at > t) break;
      if (x.byMe && !x.toMe && x.toEnemy !== false) { who = x.to; since = x.at; } else if (enemyHit(x)) { who = x.from; since = x.at; }
    }
    if (who == null) return null;
    let last = null;
    for (const x of hits) { if (x.at > t) break; if (!x.toMe && x.to === who) last = x; }
    const dead = !!last && (last.state === 'dead' || (last.hp <= 0 && last.state !== 'downed'));
    if (dead ? t - last.at > 2.5 : t - Math.max(since, last ? last.at : -Infinity) > 6) return null;
    return { id: who, last, dead, down: !!last && last.state === 'downed' };
  }
  let hudKey = '';
  function drawHud() {
    const t = video.currentTime || 0;
    const e = hudShow ? engagedAt(t) : null;
    if (!e) { hud.hidden = true; hudKey = ''; return; }
    const p = people.get(e.id) || {};
    const max = p.max || (e.last && e.last.max) || 100;
    const hp = e.last ? Math.max(0, Math.round(e.last.hp)) : max;
    const fresh = !!e.last && t - e.last.at < 0.9;
    const key = `${e.id}|${hp}|${e.dead}|${e.down}|${fresh}`;
    if (key === hudKey) return;
    if (!hudKey.startsWith(`${e.id}|`)) {
      hudEls.op.replaceChildren(opIcon(p.op, 'm'));
      hudEls.name.textContent = p.name || p.op || 'Enemy';
    }
    hudKey = key;
    hud.hidden = false;
    hud.classList.toggle('dead', e.dead);
    hud.classList.toggle('low', !e.dead && hp / max <= 0.25);
    hudEls.hp.textContent = e.dead ? 'Killed' : e.down ? 'Down' : String(hp);
    hudEls.fill.style.width = `${e.dead ? 0 : Math.min(100, (hp / max) * 100)}%`;
    const z = fresh ? zoneName(e.last.zone) : null;
    hudEls.last.textContent = fresh && e.last.amount > 0
      ? `−${Math.round(e.last.amount)}${z ? ` ${z}` : ''}${e.last.byMe ? '' : e.last.fromName ? ` · ${e.last.fromName}` : ''}`
      : '';
  }
  const bigPlay = h('div', { class: 'big-play', html: iconHtml('play') });
  const player = h('div', { class: 'player paused' }, video, cropLayer, hud, bigPlay);

  // ---- kills and the other moments, in clip order. Older clips have no kill times: the kill markers give them.
  const mine = c.player && c.player.operator;
  const isKill = (m) => m.type === 'kill' || m.type === 'headshot';
  const killMarks = (c.markers || []).filter(isKill);
  const killList = (c.kills || []).map((k, i) => ({ ...k, at: k.at != null ? k.at : killMarks[i] ? killMarks[i].at : null })).filter((k) => k.at != null);
  const others = (c.markers || []).filter((m) => !(killList.length && isKill(m)));
  const moments = [
    ...killList.map((k) => ({ at: k.at, type: k.headshot ? 'headshot' : 'kill', kill: k })),
    ...others.map((m) => ({ at: m.at, type: m.type, label: m.label, headshot: !!m.headshot })),
  ].filter((m) => m.at >= 0 && m.at <= D + 0.5).sort((a, b) => a.at - b.at);
  const momentTip = (m) => {
    const k = m.kill;
    if (!k) return `${fmtTime(m.at)}  ${momentName(m)}`;
    return `${fmtTime(m.at)}  ${k.victim || 'Unknown'}${k.victimOperator ? ` (${k.victimOperator})` : ''}${k.weapon ? ` · ${k.weapon}` : ''}${k.headshot ? ' · Headshot' : ''}`;
  };

  // ---- timeline: moments above a strip of frames, the trimmed part, the playhead and a preview on hover
  const pct = (t) => `${(Math.min(D, Math.max(0, t)) / D) * 100}%`;
  const strip = h('canvas', { class: 'tl-strip' });
  const shadeL = h('div', { class: 'tl-shade', style: { left: 0 } });
  const shadeR = h('div', { class: 'tl-shade', style: { right: 0 } });
  const range = h('div', { class: 'tl-range' });
  const track = h('div', { class: 'tl-track' }, strip,
    moments.map((m) => h('i', { class: `tl-line t-${m.type}`, style: { left: pct(m.at) } })),
    shadeL, shadeR, range);
  const marksRow = h('div', { class: 'tl-marks' });
  const marks = moments.map((m) => {
    let el;
    if (m.kill) {
      const icon = opIcon(m.kill.victimOperator);
      icon.removeAttribute('title');
      el = h('div', { class: `tl-mk op-mk${m.kill.headshot ? ' hs' : ''}` }, icon);
    } else el = h('div', { class: `tl-mk pt t-${m.type}` });
    el.addEventListener('mouseenter', (e) => showTip(e, momentTip(m)));
    el.addEventListener('mouseleave', hideTip);
    el.addEventListener('click', () => { seek(Math.max(0, m.at - 1.5)); play(); });
    marksRow.append(el);
    return { m, el, w: m.kill ? 20 : 12 };
  });
  // Each moment sits over its time; ones that would overlap are nudged apart.
  function placeMarks() {
    const W = marksRow.clientWidth;
    if (!W) return;
    let right = -Infinity;
    const xs = marks.map(({ m, w }) => {
      const x = Math.max((m.at / D) * W - w / 2, right + 2, 0);
      right = x + w;
      return x;
    });
    let limit = W;
    for (let i = marks.length - 1; i >= 0; i--) {
      xs[i] = Math.min(xs[i], limit - marks[i].w);
      limit = xs[i] - 2;
    }
    marks.forEach(({ el }, i) => { el.style.left = `${Math.max(0, xs[i])}px`; });
  }
  const hIn = h('div', { class: 'tl-handle', title: 'Start (I)' });
  const hOut = h('div', { class: 'tl-handle', title: 'End (O)' });
  const headEl = h('div', { class: 'tl-head' });
  const hoverEl = h('div', { class: 'tl-hover', hidden: true });
  const lane = h('div', { class: 'tl-lane' }, marksRow, track, hIn, hOut, headEl, hoverEl);
  const ticks = h('div', { class: 'tl-ticks' });
  const step = D > 120 ? 30 : D > 60 ? 10 : D > 20 ? 5 : 2;
  for (let t = 0; t <= D + 0.01; t += step) {
    ticks.append(h('span', { class: t === 0 ? 'first' : t > D - step * 0.35 ? 'last' : null, style: { left: pct(t) } }, fmtDur(t)));
  }
  const pv = h('video', { preload: 'auto', playsinline: true });
  pv.muted = true;
  const popTime = h('span', { class: 'num' });
  const pop = h('div', { class: 'tl-pop', hidden: true }, pv, popTime);
  const timeline = h('div', { class: 'timeline' }, pop, lane, ticks);

  // Frames for the strip, taken from a second copy of the video while the page is open.
  const FRAMES = 32;
  const frames = new Array(FRAMES).fill(null);
  let alive = true;
  function drawStrip() {
    const W = track.clientWidth;
    const H = track.clientHeight;
    if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(W * dpr);
    const ch = Math.round(H * dpr);
    if (strip.width !== cw || strip.height !== ch) { strip.width = cw; strip.height = ch; }
    const ctx = strip.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);
    const tw = (ch * 16) / 9;
    for (let x = 0; x < cw; x += tw) {
      const mid = Math.min(D, ((x + tw / 2) / cw) * D);
      const f = frames[Math.min(FRAMES - 1, Math.floor((mid / D) * FRAMES))];
      if (f) ctx.drawImage(f, Math.round(x), 0, Math.ceil(tw), ch);
    }
  }
  const sv = document.createElement('video');
  sv.muted = true;
  sv.preload = 'auto';
  (async () => {
    sv.src = mediaUrl(c);
    await once(sv, 'loadeddata', 15000);
    for (let i = 0; i < FRAMES && alive && sv.readyState >= 2; i++) {
      sv.currentTime = Math.min(D - 0.05, ((i + 0.5) / FRAMES) * D);
      await once(sv, 'seeked', 5000);
      if (!alive) break;
      frames[i] = await createImageBitmap(sv, { resizeWidth: 192, resizeHeight: 108, resizeQuality: 'medium' }).catch(() => null);
      drawStrip();
    }
    sv.removeAttribute('src');
    sv.load();
  })().catch(() => {});

  // Preview on hover: a third copy, seeked to the time under the pointer.
  let pvWant = null;
  const pvCatchUp = () => { if (pvWant != null) { const t = pvWant; pvWant = null; pv.currentTime = t; } };
  pv.addEventListener('loadedmetadata', pvCatchUp);
  pv.addEventListener('seeked', pvCatchUp);
  function showPop(clientX) {
    if (!pv.getAttribute('src')) pv.src = mediaUrl(c);
    const r = track.getBoundingClientRect();
    const tr = timeline.getBoundingClientRect();
    const x = Math.min(r.width, Math.max(0, clientX - r.left));
    const t = (x / r.width) * D;
    hoverEl.hidden = false;
    hoverEl.style.left = `${x}px`;
    popTime.textContent = fmtTime(t);
    pop.hidden = false;
    const pw = pop.offsetWidth;
    pop.style.left = `${Math.min(tr.width - pw - 4, Math.max(4, r.left - tr.left + x - pw / 2))}px`;
    if (pv.readyState >= 1 && !pv.seeking) pv.currentTime = t;
    else pvWant = t;
  }
  function hidePop() { pop.hidden = true; hoverEl.hidden = true; }

  function seek(t) {
    video.currentTime = Math.min(D, Math.max(0, t));
    drawTimeline();
  }
  function play() {
    if (video.currentTime >= E.out - 0.05) video.currentTime = E.in;
    video.play().catch(() => {});
  }
  function togglePlay() {
    if (video.paused) {
      if (video.currentTime < E.in) video.currentTime = E.in;
      play();
    } else video.pause();
  }
  // Jumps to the next or previous moment, a moment and a half before it.
  function jumpMoment(dir) {
    const t = video.currentTime || 0;
    const ats = moments.map((m) => Math.max(0, m.at - 1.5));
    if (dir > 0) {
      const at = ats.find((a) => a > t + 0.25);
      if (at != null) { seek(at); play(); }
    } else {
      const before = ats.filter((a) => a < t - 1);
      seek(before.length ? before[before.length - 1] : 0);
    }
  }
  const timeAt = (clientX) => {
    const r = track.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * D;
  };
  function drag(onMove) {
    return (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      onMove(e);
      const move = (ev) => onMove(ev);
      const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    };
  }
  track.addEventListener('mousedown', drag((e) => { hidePop(); seek(timeAt(e.clientX)); }));
  track.addEventListener('mousemove', (e) => { if (!e.buttons) showPop(e.clientX); });
  track.addEventListener('mouseleave', hidePop);
  hIn.addEventListener('mousedown', drag((e) => { E.in = Math.min(timeAt(e.clientX), E.out - 0.3); seek(E.in); syncTrim(); }));
  hOut.addEventListener('mousedown', drag((e) => { E.out = Math.max(timeAt(e.clientX), E.in + 0.3); seek(E.out); syncTrim(); }));

  // ---- controls
  const playBtn = pbtn('play', 'Play (Space)', () => togglePlay(), 'play');
  const jumpWord = killList.length ? 'kill' : 'moment';
  const prevBtn = pbtn('prev', `Previous ${jumpWord} (J)`, () => jumpMoment(-1));
  const nextBtn = pbtn('next', `Next ${jumpWord} (L)`, () => jumpMoment(1));
  prevBtn.hidden = nextBtn.hidden = !moments.length;
  const curEl = h('b', null, fmtTime(0));
  const timeEl = h('span', { class: 'ptime' }, curEl, ` / ${fmtTime(D)}`);
  const { muteBtn, slider: volSlider, setMuted } = volumeControls(video);
  const speedSel = select('1', [['0.25', '0.25×'], ['0.5', '0.5×'], ['1', '1×'], ['2', '2×']], (v) => { video.playbackRate = Number(v); });
  speedSel.classList.add('psel');
  speedSel.title = 'Playback speed';
  const loopBtn = pbtn('repeat', 'Loop', () => {
    E.loop = !E.loop;
    localStorage.setItem('sc-loop', E.loop ? '1' : '0');
    loopBtn.classList.toggle('on', E.loop);
  }, E.loop ? 'on' : '');
  const hudBtn = pbtn('heart', 'Enemy health', () => {
    hudShow = !hudShow;
    localStorage.setItem('sc-hud', hudShow ? '1' : '0');
    hudBtn.classList.toggle('on', hudShow);
    drawHud();
  }, hudShow ? 'on' : '');
  hudBtn.hidden = !hits.length;
  const fsBtn = pbtn('expand', 'Full screen (F)', () => toggleFs());
  const controls = h('div', { class: 'pcontrols' }, playBtn, prevBtn, nextBtn, timeEl, h('div', { class: 'spacer' }),
    muteBtn, volSlider, speedSel, loopBtn, hudBtn, fsBtn);
  const viewer = h('div', { class: 'card viewer' }, player, timeline, controls);
  function toggleFs() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else viewer.requestFullscreen().catch(() => {});
  }
  const onFs = () => fsBtn.replaceChildren(ic(document.fullscreenElement ? 'shrink' : 'expand'));
  document.addEventListener('fullscreenchange', onFs);

  function drawTimeline() {
    const t = video.currentTime || 0;
    shadeL.style.width = pct(E.in);
    shadeR.style.width = `${((D - Math.min(D, E.out)) / D) * 100}%`;
    range.style.left = pct(E.in);
    range.style.width = `${((Math.min(D, E.out) - E.in) / D) * 100}%`;
    hIn.style.left = pct(E.in);
    hOut.style.left = pct(E.out);
    headEl.style.left = pct(t);
    curEl.textContent = fmtTime(t);
  }

  // ---- kills list beside the video; the moment last passed is marked while it plays
  const rowFor = (m) => {
    const go = () => { seek(Math.max(0, m.at - 1.5)); play(); };
    const k = m.kill;
    if (!k) {
      return h('li', { class: 'moment', onclick: go },
        h('span', { class: 'at' }, fmtTime(m.at)),
        h('span', { class: `mk t-${m.type}` }),
        h('span', { class: 'what' }, momentName(m)),
        m.headshot ? h('span', { class: 'hs' }, 'HS') : null);
    }
    const sub = [k.victimOperator, k.weapon, k.distance != null ? `${Math.round(k.distance)} m` : null, zoneName(k.hitZone), k.room, k.opening ? 'Opening kill' : null].filter(Boolean).join(' · ');
    return h('li', { class: 'kill', onclick: go },
      h('span', { class: 'at' }, fmtTime(m.at)),
      h('div', { class: 'kill-main' },
        h('div', { class: 'kill-top' }, killFeed(k, mine), h('span', { class: 'victim' }, k.victim || 'Unknown'), k.headshot ? h('span', { class: 'hs' }, 'HS') : null),
        sub ? h('div', { class: 'kill-sub' }, sub) : null));
  };
  const rows = moments.map((m) => ({ at: m.at, el: rowFor(m) }));
  const killsList = h('ul', { class: 'kills' }, rows.map((r) => r.el));
  const killsCard = rows.length ? h('div', { class: 'card kills-card' },
    h('div', { class: 'card-head' }, killList.length ? 'Kills' : 'Moments', h('span', { class: 'sub' }, killList.length || moments.length),
      mine ? h('span', { class: 'head-op' }, opIcon(mine), mine) : null),
    killsList) : null;
  let activeRow = -2;
  function drawActive() {
    const t = video.currentTime || 0;
    let idx = -1;
    for (let i = 0; i < rows.length; i++) if (rows[i].at <= t + 0.05) idx = i;
    if (idx === activeRow) return;
    if (rows[activeRow]) rows[activeRow].el.classList.remove('on');
    activeRow = idx;
    const el = rows[idx] && rows[idx].el;
    if (!el) return;
    el.classList.add('on');
    if (killsList.scrollHeight > killsList.clientHeight) {
      if (el.offsetTop < killsList.scrollTop || el.offsetTop + el.offsetHeight > killsList.scrollTop + killsList.clientHeight) killsList.scrollTop = el.offsetTop - 8;
    }
  }

  // ---- damage report
  const playFrom = (t) => { seek(Math.max(0, t)); play(); };
  const report = damageReport(c, { playFrom });

  let raf = 0;
  const loop = () => {
    if (!video.paused && video.currentTime >= E.out) {
      if (E.loop) video.currentTime = E.in; else video.pause();
    }
    drawTimeline();
    drawHud();
    drawActive();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  video.addEventListener('play', () => { playBtn.replaceChildren(ic('pause')); playBtn.title = 'Pause (Space)'; player.classList.remove('paused'); });
  video.addEventListener('pause', () => { playBtn.replaceChildren(ic('play')); playBtn.title = 'Play (Space)'; player.classList.add('paused'); });
  video.addEventListener('ended', () => { if (E.loop) { video.currentTime = E.in; video.play().catch(() => {}); } });
  // Plays as soon as it opens, like a clicked video does.
  video.addEventListener('loadeddata', () => play(), { once: true });

  // crop preview: the part of the frame a vertical or square export keeps
  function drawCrop() {
    const frac = E.format === '9:16' ? (9 / 16) / (16 / 9) : E.format === '1:1' ? 9 / 16 : 1;
    cropLayer.hidden = frac >= 1;
    if (frac >= 1) return;
    const left = (1 - frac) * E.cropX * 100;
    cropL.style.width = `${left}%`;
    cropR.style.width = `${100 - left - frac * 100}%`;
    box.style.left = `${left}%`;
    box.style.width = `${frac * 100}%`;
  }
  player.addEventListener('mousedown', (e) => {
    if (cropLayer.hidden || e.button !== 0) return;
    const r = player.getBoundingClientRect();
    const frac = E.format === '9:16' ? (9 / 16) / (16 / 9) : 9 / 16;
    drag((ev) => {
      const x = (ev.clientX - r.left) / r.width - frac / 2;
      E.cropX = Math.min(1, Math.max(0, x / (1 - frac)));
      cropSlider.value = String(E.cropX);
      drawCrop();
    })(e);
  });
  player.addEventListener('click', () => { if (cropLayer.hidden) togglePlay(); });
  player.addEventListener('dblclick', () => { if (cropLayer.hidden) toggleFs(); });

  // ---- export
  const inBox = h('input', { type: 'text', class: 'timebox', value: fmtTime(E.in), onchange: (e) => { const t = parseTime(e.target.value); if (Number.isFinite(t)) E.in = Math.min(Math.max(0, t), E.out - 0.3); syncTrim(); } });
  const outBox = h('input', { type: 'text', class: 'timebox', value: fmtTime(E.out), onchange: (e) => { const t = parseTime(e.target.value); if (Number.isFinite(t)) E.out = Math.max(Math.min(D, t), E.in + 0.3); syncTrim(); } });
  const lenEl = h('span', { class: 'faint mono' });
  function syncTrim() {
    inBox.value = fmtTime(E.in);
    outBox.value = fmtTime(E.out);
    lenEl.textContent = `${((E.out - E.in) / E.speed).toFixed(1)} s`;
    const trimmed = E.in > 0.01 || E.out < D - 0.01;
    timeline.classList.toggle('trimmed', trimmed);
    range.classList.toggle('set', trimmed);
    drawTimeline();
  }
  const cropSlider = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: String(E.cropX), oninput: (e) => { E.cropX = Number(e.target.value); drawCrop(); } });
  const cropRow = h('div', { class: 'field', hidden: true }, h('label', null, 'Position'), h('div', { class: 'grow' }, cropSlider));
  const fmtSeg = seg([['original', 'Original'], ['9:16', 'Vertical'], ['1:1', 'Square']], E.format, (v) => {
    E.format = v;
    cropRow.hidden = v === 'original';
    resSel.replaceChildren(...resOptions().map(([val, l]) => h('option', { value: val, selected: Number(val) === E.resolution }, l)));
    drawCrop();
  });
  const resOptions = () => (E.format === 'original'
    ? [[0, 'Source'], [1440, '1440p'], [1080, '1080p'], [720, '720p']]
    : [[0, 'Source'], [1080, '1080 wide'], [720, '720 wide']]);
  const resSel = h('select', { onchange: (e) => { E.resolution = Number(e.target.value); } }, resOptions().map(([v, l]) => h('option', { value: v }, l)));
  const nameBox = h('input', { type: 'text', value: E.name, oninput: (e) => { E.name = e.target.value; } });
  const volLabel = h('span', { class: 'val' }, '100%');
  const progress = h('div', { class: 'progress', hidden: true }, h('div'));
  const doneLine = h('div', { class: 'export-done', hidden: true });
  const exportBtn = h('button', { class: 'btn primary', onclick: doExport }, ic('export'), 'Export');

  async function doExport() {
    exportBtn.disabled = true;
    doneLine.hidden = true;
    try {
      const job = await api('/api/export', {
        method: 'POST',
        body: {
          items: [{ id: c.id, in: E.in, out: E.out }], format: E.format, cropX: E.cropX, resolution: E.resolution, fps: E.fps,
          speed: E.speed, volume: E.volume, mute: E.mute, maxSizeMB: E.maxSizeMB, fade: E.fade, title: E.name,
        },
      });
      E.jobId = job.id;
      showJob(job);
    } catch (e) {
      exportBtn.disabled = false;
      toastError(e);
    }
  }
  function showJob(j) {
    if (!j || j.id !== E.jobId) return;
    progress.hidden = j.state === 'done' || j.state === 'failed';
    progress.firstChild.style.width = `${Math.round((j.progress || 0) * 100)}%`;
    if (j.state === 'done') {
      exportBtn.disabled = false;
      doneLine.hidden = false;
      doneLine.replaceChildren(ic('check'), h('span', null, `Saved "${j.title}"`), h('div', { class: 'spacer' }),
        h('button', { class: 'btn', onclick: () => { location.hash = `#/clip/${j.clipId}`; } }, 'Open'));
    } else if (j.state === 'failed') {
      exportBtn.disabled = false;
      doneLine.hidden = false;
      doneLine.replaceChildren(h('span', { class: 'bad' }, `Export failed: ${j.error}`));
    }
  }
  jobListeners.add(showJob);
  const exportCard = h('div', { class: 'card export-card' },
    h('div', { class: 'card-head' }, 'Export', h('span', { class: 'sub' }, 'Saved as a new clip')),
    h('div', { class: 'field' }, h('label', null, 'Trim'), h('div', { class: 'grow' }, inBox, h('span', { class: 'faint' }, 'to'), outBox, lenEl)),
    h('div', { class: 'field' }, h('label', null, 'Format'), h('div', { class: 'grow' }, fmtSeg)),
    cropRow,
    h('div', { class: 'field' }, h('label', null, 'Resolution'), h('div', { class: 'grow' }, resSel)),
    h('div', { class: 'field' }, h('label', null, 'Speed'), h('div', { class: 'grow' }, select('1', [['0.25', '0.25×'], ['0.5', '0.5×'], ['0.75', '0.75×'], ['1', '1×'], ['1.25', '1.25×'], ['1.5', '1.5×'], ['2', '2×']], (v) => { E.speed = Number(v); syncTrim(); }))),
    h('div', { class: 'field' }, h('label', null, 'Volume'), h('div', { class: 'grow' },
      h('input', { type: 'range', min: 0, max: 2, step: 0.05, value: '1', oninput: (e) => { E.volume = Number(e.target.value); volLabel.textContent = `${Math.round(E.volume * 100)}%`; } })),
      volLabel),
    h('div', { class: 'field' }, h('label', null, 'Mute'), h('div', { class: 'grow' }), h('label', { class: 'switch' }, h('input', { type: 'checkbox', onchange: (e) => { E.mute = e.target.checked; } }), h('span'))),
    h('div', { class: 'field' }, h('label', null, 'Size limit'), h('div', { class: 'grow' }, select('0', [['0', 'None'], ['10', '10 MB (Discord)'], ['25', '25 MB'], ['50', '50 MB'], ['100', '100 MB']], (v) => { E.maxSizeMB = Number(v); }))),
    h('div', { class: 'field' }, h('label', null, 'Fade in/out'), h('div', { class: 'grow' }), h('label', { class: 'switch' }, h('input', { type: 'checkbox', onchange: (e) => { E.fade = e.target.checked; } }), h('span'))),
    h('div', { class: 'field' }, h('label', null, 'Name'), h('div', { class: 'grow' }, nameBox)),
    h('div', { class: 'field end' }, exportBtn),
    doneLine,
    progress);

  // ---- title line
  const when = c.recordedAt || c.createdAt;
  const res = [c.width && c.height ? `${c.width}×${c.height}` : null, c.fps ? `${c.fps} fps` : null].filter(Boolean).join(' ');
  const metaBits = [
    c.match && c.match.map ? h('b', null, c.match.map) : null,
    c.match && [c.match.type, c.match.mode].filter(Boolean).join(' · '),
    c.round && c.round.no ? `Round ${c.round.no}${c.round.side ? `, ${SIDE_NAMES[c.round.side] || c.round.side}` : ''}` : null,
    c.round && c.round.won != null ? h('span', { class: c.round.won ? 'good' : 'bad' }, c.round.won ? 'Won' : 'Lost') : null,
    `${dayLabel(when)} ${fmtClock(when)}`,
    fmtDur(D),
    res || null,
    fmtSize(c.size || 0),
  ].filter(Boolean);
  const metaLine = h('div', { class: 'clip-meta' }, metaBits.flatMap((b, i) => (i ? [h('span', { class: 'sep' }, '·'), b] : [b])));
  const favBtn = h('button', { class: `btn icon${c.favorite ? ' on' : ''}`, title: 'Favorite', onclick: async () => {
    const r = await api(`/api/clips/${c.id}`, { method: 'PATCH', body: { favorite: !c.favorite } }).catch(toastError);
    if (r) { c.favorite = r.favorite; favBtn.classList.toggle('on', c.favorite); }
  } }, ic('star'));
  const titleBox = h('input', { class: 'title-edit', value: c.title, title: 'Rename', size: Math.max(8, c.title.length + 1), onchange: async (e) => {
    const v = e.target.value.trim();
    if (!v) { e.target.value = c.title; return; }
    const r = await api(`/api/clips/${c.id}`, { method: 'PATCH', body: { title: v } }).catch(toastError);
    if (r) c.title = r.title;
  }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); e.stopPropagation(); } });
  const nav = order.length > 1 ? h('div', { class: 'clip-nav' },
    h('button', { class: 'btn icon ghost', title: 'Previous clip (Page Up)', disabled: !prevClip, onclick: () => goClip(prevClip) }, ic('back')),
    h('span', { class: 'pos' }, `${pos + 1} of ${order.length}`),
    h('button', { class: 'btn icon ghost', title: 'Next clip (Page Down)', disabled: !nextClip, onclick: () => goClip(nextClip) }, ic('fwd'))) : null;

  // Lets go of the file: nothing may hold it while it is deleted.
  function release() {
    alive = false;
    for (const v of [video, pv, sv]) { v.pause(); v.removeAttribute('src'); v.load(); }
  }
  const deleteBtn = h('button', { class: 'btn danger', onclick: async () => {
    if (!(await confirmBox('Delete this clip?', 'The file goes to the Recycle Bin.', 'Delete'))) return;
    const after = nextClip || prevClip;
    release();
    const ok = await api(`/api/clips/${c.id}`, { method: 'DELETE' }).then(() => true).catch((e) => { toastError(e); return false; });
    await loadClips();
    if (!ok) { render(); return; }
    location.hash = after && S.clips.some((x) => x.id === after.id) ? `#/clip/${after.id}` : '#/';
  } }, ic('trash'), 'Delete');

  fill(main,
    h('div', { class: 'clip-top' }, backBtn(), h('div', { class: 'title-block' }, titleBox, metaLine), nav,
      favBtn,
      h('button', { class: 'btn', onclick: () => api(`/api/clips/${c.id}/reveal`, { method: 'POST' }).catch(toastError) }, ic('folder'), 'Show in folder'),
      deleteBtn),
    h('div', { class: 'editor' },
      h('div', { class: 'stack' }, viewer),
      h('div', { class: 'stack' }, report.el, killsCard, exportCard)));
  syncTrim();
  drawCrop();
  const ro = new ResizeObserver(() => { drawStrip(); placeMarks(); });
  ro.observe(track);

  const onKey = (e) => {
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const frame = 1 / (c.fps || 60);
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === ' ' || k === 'k') { e.preventDefault(); togglePlay(); }
    else if (k === 'ArrowLeft') { e.preventDefault(); video.pause(); seek(video.currentTime - (e.shiftKey ? 1 : frame)); }
    else if (k === 'ArrowRight') { e.preventDefault(); video.pause(); seek(video.currentTime + (e.shiftKey ? 1 : frame)); }
    else if (k === 'j') jumpMoment(-1);
    else if (k === 'l') jumpMoment(1);
    else if (k === 'm') setMuted(!video.muted);
    else if (k === 'f') toggleFs();
    else if (k === 'i') { E.in = Math.min(video.currentTime, E.out - 0.3); syncTrim(); }
    else if (k === 'o') { E.out = Math.max(video.currentTime, E.in + 0.3); syncTrim(); }
    else if (k === 'Home') seek(E.in);
    else if (k === 'End') seek(E.out);
    else if (k === 'PageUp') { e.preventDefault(); goClip(prevClip); }
    else if (k === 'PageDown') { e.preventDefault(); goClip(nextClip); }
    else if (k === 'Escape' && !document.fullscreenElement) location.hash = '#/';
  };
  // Stops when the page is hidden (the stats.cc page closed, the window minimized).
  const onVis = () => { if (document.hidden) video.pause(); };
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVis);
  cleanup = () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    report.stop();
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    document.removeEventListener('fullscreenchange', onFs);
    jobListeners.delete(showJob);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    release();
    for (const f of frames) if (f && f.close) f.close();
  };
}

function seg(options, value, onchange) {
  const el = h('div', { class: 'seg' });
  for (const [v, l] of options) {
    el.append(h('button', { class: v === value ? 'on' : '', onclick: (e) => {
      for (const b of el.children) b.classList.remove('on');
      e.currentTarget.classList.add('on');
      onchange(v);
    } }, l));
  }
  return el;
}

function backBtn() {
  return h('button', { class: 'btn ghost', onclick: () => { location.hash = '#/'; } }, ic('back'), 'Library');
}

// ---------------------------------------------------------------- player parts used by the clip and montage pages
function pbtn(icon, title, onclick, cls) {
  return h('button', { class: `pbtn${cls ? ` ${cls}` : ''}`, title, onclick }, ic(icon));
}
// The volume is kept from one video to the next.
function loadVolume(video) {
  const saved = localStorage.getItem('sc-volume');
  video.volume = saved != null && Number.isFinite(Number(saved)) ? Math.min(1, Math.max(0, Number(saved))) : 1;
  video.muted = localStorage.getItem('sc-muted') === '1';
}
function volumeControls(video) {
  const muteBtn = pbtn('volume', 'Mute (M)', () => setMuted(!video.muted));
  const slider = h('input', { type: 'range', class: 'pvol', min: 0, max: 1, step: 0.02, title: 'Volume' });
  const save = () => { localStorage.setItem('sc-volume', String(video.volume)); localStorage.setItem('sc-muted', video.muted ? '1' : '0'); };
  function draw() {
    const v = video.muted ? 0 : video.volume;
    slider.value = String(v);
    muteBtn.replaceChildren(ic(v === 0 ? 'mute' : 'volume'));
  }
  function setMuted(m) {
    video.muted = m;
    if (!m && video.volume === 0) video.volume = 0.6;
    save();
    draw();
  }
  slider.addEventListener('input', () => {
    const v = Number(slider.value);
    video.volume = v;
    video.muted = v === 0;
    save();
    draw();
  });
  draw();
  return { muteBtn, slider, setMuted };
}

const jobListeners = new Set();

// ---------------------------------------------------------------- montage
// The chosen clips, each from its start to its end point. The page plays them in turn, so the montage
// can be watched before it is exported.
function renderMontage() {
  const M = { format: 'original', resolution: 0, fade: true, maxSizeMB: 0, name: 'Montage', jobId: null };
  const items = S.montage.filter((it) => S.clips.some((c) => c.id === it.id));
  if (!items.length) { location.hash = '#/'; return; }
  const clipOf = (it) => S.clips.find((x) => x.id === it.id);
  const lenOf = (it) => Math.max(0.01, it.out - it.in);
  const totalLen = () => items.reduce((a, it) => a + lenOf(it), 0);

  // ---- player: one video that moves from clip to clip
  const video = h('video', { preload: 'auto', playsinline: true });
  loadVolume(video);
  const bigPlay = h('div', { class: 'big-play', html: iconHtml('play') });
  const player = h('div', { class: 'player paused' }, video, bigPlay);
  let cur = 0;
  let switching = false; // a new clip is loading and should play once it has
  let pending = null;
  video.addEventListener('loadedmetadata', () => { const p = pending; pending = null; if (p) p(); });
  // Shows item i from t seconds into its clip (its start point when t is left out).
  function go(i, t, playIt) {
    cur = Math.max(0, Math.min(items.length - 1, i));
    const it = items[cur];
    const at = Math.min(Math.max(t != null ? t : it.in, it.in), it.out);
    const start = () => {
      video.currentTime = at;
      if (playIt) video.play().catch(() => {});
      switching = false;
    };
    if (video.dataset.id !== it.id) {
      switching = !!playIt;
      pending = start;
      video.dataset.id = it.id;
      video.src = mediaUrl(clipOf(it));
    } else {
      pending = null;
      start();
    }
    markCurrent();
    drawHead();
  }
  const playing = () => !video.paused || switching;
  function togglePlay() {
    if (playing()) { switching = false; pending = null; video.pause(); return; }
    const it = items[cur];
    if (cur === items.length - 1 && video.currentTime >= it.out - 0.05) { go(0, null, true); return; }
    if (video.currentTime < it.in || video.currentTime > it.out) video.currentTime = it.in;
    video.play().catch(() => {});
  }
  // At a clip's end point, goes on with the next; stops at the end of the last.
  function step() {
    const it = items[cur];
    if (!it || video.paused || video.seeking || switching) return;
    if (video.currentTime >= it.out - 0.02) {
      if (cur < items.length - 1) go(cur + 1, null, true);
      else { video.pause(); video.currentTime = it.out; }
    }
  }
  video.addEventListener('ended', () => { if (cur < items.length - 1) go(cur + 1, null, true); });
  // Back to the start of this clip, or to the one before when already near its start.
  const prevItem = () => go(video.currentTime - items[cur].in > 1.5 ? cur : cur - 1, null, playing());
  const nextItem = () => { if (cur < items.length - 1) go(cur + 1, null, playing()); };

  // ---- the clips as a bar, each as long as its part of the montage
  const bar = h('div', { class: 'mbar' });
  const headEl = h('div', { class: 'mbar-head' });
  function drawBar() {
    bar.replaceChildren(...items.map((it, i) => {
      const c = clipOf(it);
      const t = thumbUrl(c);
      const el = h('div', { class: 'mseg', style: { flexGrow: String(lenOf(it)) } },
        t ? h('img', { src: t, alt: '', draggable: false }) : null,
        h('span', null, String(i + 1)));
      el.addEventListener('mouseenter', (e) => showTip(e, `${i + 1}. ${c.title} · ${fmtTime(lenOf(it))}`));
      el.addEventListener('mouseleave', hideTip);
      el.addEventListener('mousedown', (e) => {
        const r = el.getBoundingClientRect();
        const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        go(i, it.in + f * lenOf(it), playing());
      });
      return el;
    }), headEl);
    markCurrent();
    drawHead();
  }
  function markCurrent() {
    [...bar.querySelectorAll('.mseg')].forEach((s, i) => s.classList.toggle('on', i === cur));
    [...listEl.children].forEach((li, i) => li.classList.toggle('on', i === cur));
  }

  // ---- controls
  const playBtn = pbtn('play', 'Play (Space)', () => togglePlay(), 'play');
  const prevBtn = pbtn('prev', 'Previous clip (J)', prevItem);
  const nextBtn = pbtn('next', 'Next clip (L)', nextItem);
  const curEl = h('b', null, fmtTime(0));
  const allEl = h('span');
  const timeEl = h('span', { class: 'ptime' }, curEl, allEl);
  const vol = volumeControls(video);
  const fsBtn = pbtn('expand', 'Full screen (F)', () => toggleFs());
  const controls = h('div', { class: 'pcontrols' }, playBtn, prevBtn, nextBtn, timeEl, h('div', { class: 'spacer' }), vol.muteBtn, vol.slider, fsBtn);
  const viewer = h('div', { class: 'card viewer' }, player, h('div', { class: 'mbar-wrap' }, bar), controls);
  function toggleFs() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else viewer.requestFullscreen().catch(() => {});
  }
  const onFs = () => fsBtn.replaceChildren(ic(document.fullscreenElement ? 'shrink' : 'expand'));
  video.addEventListener('play', () => { playBtn.replaceChildren(ic('pause')); playBtn.title = 'Pause (Space)'; player.classList.remove('paused'); });
  video.addEventListener('pause', () => {
    if (switching || (video.ended && cur < items.length - 1)) return; // only moving on to the next clip
    playBtn.replaceChildren(ic('play'));
    playBtn.title = 'Play (Space)';
    player.classList.add('paused');
  });
  player.addEventListener('click', () => togglePlay());
  player.addEventListener('dblclick', () => toggleFs());
  function drawHead() {
    const s = bar.children[cur];
    const it = items[cur];
    if (!s || !it || s === headEl) return;
    const local = Math.min(lenOf(it), Math.max(0, (video.currentTime || 0) - it.in));
    headEl.style.left = `${s.offsetLeft + (local / lenOf(it)) * s.offsetWidth}px`;
    curEl.textContent = fmtTime(items.slice(0, cur).reduce((a, x) => a + lenOf(x), 0) + local);
  }

  // ---- the list: order, start and end points
  const listEl = h('ul', { class: 'mlist' });
  const countEl = h('span', { class: 'sub' });
  const metaLine = h('div', { class: 'clip-meta' });
  function draw() {
    listEl.replaceChildren(...items.map((it, i) => {
      const c = clipOf(it);
      const t = thumbUrl(c);
      const pick = () => go(i, null, true);
      return h('li', null,
        h('span', { class: 'n' }, i + 1),
        h('button', { class: 'mthumb', title: 'Play from here', onclick: pick }, t ? h('img', { src: t, alt: '' }) : h('img', { alt: '' })),
        h('div', { class: 'info', title: 'Play from here', onclick: pick }, h('div', null, h('b', null, c.title)), h('div', { class: 'faint' }, clipMeta(c))),
        h('input', { type: 'text', class: 'timebox', value: fmtTime(it.in), title: 'Start', onchange: (e) => { const v = parseTime(e.target.value); if (Number.isFinite(v)) it.in = Math.min(Math.max(0, v), it.out - 0.3); draw(); } }),
        h('span', { class: 'faint' }, 'to'),
        h('input', { type: 'text', class: 'timebox', value: fmtTime(it.out), title: 'End', onchange: (e) => { const v = parseTime(e.target.value); if (Number.isFinite(v)) it.out = Math.max(Math.min(c.duration, v), it.in + 0.3); draw(); } }),
        h('button', { class: 'btn icon ghost', title: 'Move up', disabled: i === 0, onclick: () => { items.splice(i - 1, 0, items.splice(i, 1)[0]); draw(); } }, ic('up')),
        h('button', { class: 'btn icon ghost', title: 'Move down', disabled: i === items.length - 1, onclick: () => { items.splice(i + 1, 0, items.splice(i, 1)[0]); draw(); } }, ic('down')),
        h('button', { class: 'btn icon ghost', title: 'Remove', disabled: items.length < 2, onclick: () => { items.splice(i, 1); draw(); } }, ic('x')));
    }));
    countEl.textContent = String(items.length);
    allEl.textContent = ` / ${fmtTime(totalLen())}`;
    const maps = [...new Set(items.map((it) => { const c = clipOf(it); return c.match && c.match.map; }).filter(Boolean))];
    const kills = items.reduce((a, it) => a + (clipOf(it).kills || []).filter((k) => k.at == null || (k.at >= it.in && k.at <= it.out)).length, 0);
    const bits = [`${items.length} clips`, fmtDur(totalLen()), kills ? `${kills} kill${kills === 1 ? '' : 's'}` : null, maps.join(', ') || null].filter(Boolean);
    metaLine.replaceChildren(...bits.flatMap((b, i) => (i ? [h('span', { class: 'sep' }, '·'), b] : [b])));
    // Stays on the clip it was showing, which may have moved or lost its place.
    const at = items.findIndex((x) => x.id === video.dataset.id);
    if (at >= 0) {
      cur = at;
      const it = items[cur];
      if (video.currentTime < it.in - 0.05 || video.currentTime > it.out + 0.05) video.currentTime = it.in;
    } else if (video.dataset.id) go(Math.min(cur, items.length - 1), null, false);
    drawBar();
  }

  // ---- export
  const progress = h('div', { class: 'progress', hidden: true }, h('div'));
  const doneLine = h('div', { class: 'export-done', hidden: true });
  const exportBtn = h('button', { class: 'btn primary', onclick: async () => {
    exportBtn.disabled = true;
    try {
      const job = await api('/api/export', { method: 'POST', body: { items, format: M.format, resolution: M.resolution, fade: M.fade, maxSizeMB: M.maxSizeMB, title: M.name } });
      M.jobId = job.id;
      showJob(job);
    } catch (e) { exportBtn.disabled = false; toastError(e); }
  } }, ic('export'), 'Export montage');
  function showJob(j) {
    if (!j || j.id !== M.jobId) return;
    progress.hidden = j.state === 'done' || j.state === 'failed';
    progress.firstChild.style.width = `${Math.round((j.progress || 0) * 100)}%`;
    if (j.state === 'done') {
      exportBtn.disabled = false;
      doneLine.hidden = false;
      doneLine.replaceChildren(ic('check'), h('span', null, `Saved "${j.title}"`), h('div', { class: 'spacer' }), h('button', { class: 'btn', onclick: () => { location.hash = `#/clip/${j.clipId}`; } }, 'Open'));
    } else if (j.state === 'failed') {
      exportBtn.disabled = false;
      doneLine.hidden = false;
      doneLine.replaceChildren(h('span', { class: 'bad' }, `Export failed: ${j.error}`));
    }
  }
  jobListeners.add(showJob);
  const fmtSeg = seg([['original', 'Original'], ['9:16', 'Vertical'], ['1:1', 'Square']], M.format, (v) => { M.format = v; });
  fmtSeg.title = 'Vertical and square keep the middle of the frame.';
  const exportCard = h('div', { class: 'card export-card' },
    h('div', { class: 'card-head' }, 'Export', h('span', { class: 'sub' }, 'Saved as a new clip')),
    h('div', { class: 'field' }, h('label', null, 'Format'), h('div', { class: 'grow' }, fmtSeg)),
    h('div', { class: 'field' }, h('label', null, 'Resolution'), h('div', { class: 'grow' }, select('0', [['0', 'Source'], ['1080', '1080p'], ['720', '720p']], (v) => { M.resolution = Number(v); }))),
    h('div', { class: 'field' }, h('label', null, 'Fade'), h('div', { class: 'grow faint' }, 'Between clips'), toggle(M.fade, (v) => { M.fade = v; })),
    h('div', { class: 'field' }, h('label', null, 'Size limit'), h('div', { class: 'grow' }, select('0', [['0', 'None'], ['10', '10 MB (Discord)'], ['25', '25 MB'], ['50', '50 MB'], ['100', '100 MB']], (v) => { M.maxSizeMB = Number(v); }))),
    h('div', { class: 'field' }, h('label', null, 'Name'), h('div', { class: 'grow' }, h('input', { type: 'text', value: M.name, oninput: (e) => { M.name = e.target.value; } }))),
    h('div', { class: 'field end' }, exportBtn),
    doneLine,
    progress);

  fill(main,
    h('div', { class: 'clip-top' }, backBtn(), h('div', { class: 'title-block' }, h('div', { class: 'page-title' }, 'Montage'), metaLine)),
    h('div', { class: 'editor' },
      h('div', { class: 'stack' }, viewer, h('div', { class: 'card mlist-card' }, h('div', { class: 'card-head' }, 'Clips', countEl), listEl)),
      h('div', { class: 'stack' }, exportCard)));
  draw();
  go(0, null, true);

  const onKey = (e) => {
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === ' ' || k === 'k') { e.preventDefault(); togglePlay(); }
    else if (k === 'j') prevItem();
    else if (k === 'l') nextItem();
    else if (k === 'm') vol.setMuted(!video.muted);
    else if (k === 'f') toggleFs();
    else if (k === 'Escape' && !document.fullscreenElement) location.hash = '#/';
  };
  const onVis = () => { if (document.hidden) video.pause(); };
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('fullscreenchange', onFs);
  const ro = new ResizeObserver(() => drawHead());
  ro.observe(bar);
  let raf = 0;
  const tick = () => { step(); drawHead(); raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
  cleanup = () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    document.removeEventListener('fullscreenchange', onFs);
    jobListeners.delete(showJob);
    hideTip();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    pending = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
  };
}

// ---------------------------------------------------------------- settings
// A list of names with suggestions, saved on every change.
function listEditor(values, suggestions, placeholder, onchange) {
  let list = [...(values || [])];
  const id = `dl-${Math.random().toString(36).slice(2, 9)}`;
  const tags = h('div', { class: 'tags' });
  const input = h('input', { type: 'text', placeholder, list: id, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } } });
  function draw() {
    tags.replaceChildren(...list.map((v) => h('span', { class: 'tag' }, v,
      h('button', { title: `Remove ${v}`, onclick: () => { list = list.filter((x) => x !== v); onchange(list); draw(); } }, ic('x')))));
    tags.hidden = !list.length;
  }
  function add() {
    const v = input.value.trim();
    input.value = '';
    if (!v || list.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    list = [...list, suggestions.find((x) => x.toLowerCase() === v.toLowerCase()) || v];
    onchange(list);
    draw();
  }
  draw();
  return h('div', { class: 'tags-edit' }, tags,
    h('div', { class: 'tags-add' }, input, h('button', { class: 'btn', onclick: add }, 'Add')),
    h('datalist', { id }, suggestions.map((x) => h('option', { value: x }))));
}
function weaponSuggestions() {
  const seen = S.clips.flatMap((c) => (c.kills || []).map((k) => k.weapon)).filter((w) => w && w !== 'Melee');
  return [...new Set([...seen, ...A.weaponNames])];
}
function nameSuggestions() {
  const n = new Map();
  for (const c of S.clips) for (const k of c.kills || []) if (k.victim) n.set(k.victim, (n.get(k.victim) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map((x) => x[0]);
}

function row(label, hint, ...controls) {
  return h('div', { class: 'row' },
    h('div', { class: 'label' }, label ? h('div', null, label) : null, hint ? h('div', { class: 'hint' }, hint) : null),
    h('div', { class: 'ctl' }, controls));
}
function toggle(value, onchange) {
  return h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: !!value, onchange: (e) => onchange(e.target.checked) }), h('span'));
}
function num(value, min, max, step, onchange, suffix) {
  return [h('input', { type: 'number', value: String(value), min, max, step, onchange: (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onchange(Math.min(max, Math.max(min, v))); } }), suffix ? h('span', { class: 'faint' }, suffix) : null];
}

let saveTimer = null;
let pendingPatch = {};
function saveSetting(patch) {
  pendingPatch = { ...pendingPatch, ...patch, triggers: { ...(pendingPatch.triggers || {}), ...(patch.triggers || {}) } };
  if (!patch.triggers && !Object.keys(pendingPatch.triggers).length) delete pendingPatch.triggers;
  clearTimeout(saveTimer);
  const note = document.getElementById('saved-note');
  if (note) note.textContent = 'Saving';
  saveTimer = setTimeout(async () => {
    const body = pendingPatch;
    pendingPatch = {};
    try {
      const r = await api('/api/settings', { method: 'PUT', body });
      S.settings = r.settings;
      const n = document.getElementById('saved-note');
      if (n) n.textContent = r.restartNeeded ? 'Saved. The buffer folder changes after a restart.' : 'Saved';
    } catch (e) { toastError(e); }
  }, 350);
}

function hotkeyButton(current, setting = 'hotkey') {
  const btn = h('button', { class: 'btn key', style: { minWidth: '120px' } }, current || 'None');
  btn.addEventListener('click', () => {
    btn.textContent = 'Press keys';
    const onKey = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') { finish(current); return; }
      if (e.key === 'Backspace' || e.key === 'Delete') { finish(''); return; }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
      let key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
      if (e.code.startsWith('Numpad')) key = `num${e.code.slice(6).toLowerCase()}`;
      const map = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
      key = map[e.key] || key;
      const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
      finish([...mods, key].join('+'));
    };
    const finish = (v) => {
      window.removeEventListener('keydown', onKey, true);
      btn.textContent = v || 'None';
      current = v;
      saveSetting({ [setting]: v });
    };
    window.addEventListener('keydown', onKey, true);
  });
  return btn;
}

// Blocking stats.cc's ads: the hint says what is happening with the stats.cc that is running.
let settingsDraw = null;
let storageDraw = null;

// The oldest clips a limit would delete now: what the app does on its side (favorites stay).
function overLimit(maxBytes) {
  let total = clipsBytes();
  const out = [];
  for (const c of S.clips.slice().sort((a, b) => a.createdAt - b.createdAt)) {
    if (total <= maxBytes) break;
    if (c.favorite) continue;
    out.push(c);
    total -= c.size || 0;
  }
  return out;
}

// Space used, and the limit that deletes the oldest clips when new ones go over it.
function storageRows(s) {
  const usedVal = h('span', { class: 'num' });
  const usedHint = h('div', { class: 'hint' });
  const bar = h('div', { class: 'usage-bar' }, h('div'));
  const draw = () => {
    const st = (S.state && S.state.storage) || {};
    const bytes = clipsBytes();
    const n = S.clips.length;
    const lim = s.storageLimitGB > 0 ? s.storageLimitGB * GIB : 0;
    usedVal.textContent = lim ? `${fmtSize(bytes)} of ${s.storageLimitGB} GB` : fmtSize(bytes);
    usedHint.textContent = [
      `${n} clip${n === 1 ? '' : 's'}`,
      st.bufferBytes != null ? `replay buffer ${fmtSize(st.bufferBytes)}` : null,
      st.diskFree != null ? `${fmtSize(st.diskFree)} free on the clips drive` : null,
    ].filter(Boolean).join(' · ');
    bar.hidden = !lim;
    if (lim) bar.firstChild.style.width = `${Math.min(100, (bytes / lim) * 100)}%`;
  };
  const suggest = () => Math.max(10, Math.ceil((clipsBytes() / GIB) * 1.5 / 5) * 5);
  const lastGb = () => Number(localStorage.getItem('sc-limit-gb')) || suggest();
  const gbBox = h('input', { type: 'number', class: 'gb', min: 1, max: 100000, step: 1, value: String(s.storageLimitGB || lastGb()), disabled: !(s.storageLimitGB > 0), onchange: (e) => apply(Number(e.target.value)) });
  const sw = toggle(s.storageLimitGB > 0, (on) => {
    if (on) apply(Number(gbBox.value) || lastGb());
    else { gbBox.disabled = true; setLimit(0); }
  });
  const revert = () => {
    sw.querySelector('input').checked = s.storageLimitGB > 0;
    gbBox.disabled = !(s.storageLimitGB > 0);
    gbBox.value = String(s.storageLimitGB || lastGb());
  };
  function setLimit(gb) {
    s.storageLimitGB = gb;
    saveSetting({ storageLimitGB: gb });
    draw();
    drawUsage();
  }
  async function apply(gb) {
    if (!Number.isFinite(gb) || gb < 1) { revert(); return; }
    gb = Math.min(100000, Math.round(gb));
    gbBox.value = String(gb);
    const lose = overLimit(gb * GIB);
    if (lose.length) {
      const b = lose.reduce((a, c) => a + (c.size || 0), 0);
      const ok = await confirmBox(`Delete ${lose.length === 1 ? 'a clip' : `${lose.length} clips`} now?`,
        `Your clips take ${fmtSize(clipsBytes())}, more than ${gb} GB. The ${lose.length === 1 ? 'oldest clip' : `${lose.length} oldest clips`} (${fmtSize(b)}) will be deleted for good, not moved to the Recycle Bin. Favorites are kept.`,
        'Delete and set limit');
      if (!ok) { revert(); return; }
    }
    gbBox.disabled = false;
    localStorage.setItem('sc-limit-gb', String(gb));
    setLimit(gb);
  }
  draw();
  storageDraw = draw;
  return [
    h('div', { class: 'row' },
      h('div', { class: 'label' }, h('div', null, 'Space used'), usedHint, bar),
      h('div', { class: 'ctl' }, usedVal)),
    row('Storage limit', 'When new clips go over it, the oldest clips are deleted for good. Favorites are never deleted.',
      gbBox, h('span', { class: 'faint' }, 'GB'), sw),
  ];
}

function adblockRow(s, set) {
  const hint = h('div', { class: 'hint' });
  const restart = h('button', { class: 'btn', onclick: () => { restart.disabled = true; api('/api/statscc-restart', { method: 'POST' }).catch(toastError); } }, 'Restart stats.cc');
  const draw = () => {
    const a = S.state && S.state.statscc;
    let text = 'Starts stats.cc with its ad servers blocked. Its own Premium boxes stay.';
    let button = false;
    if (s.statsccAdBlock && a) {
      if (a.busy) text = 'Restarting stats.cc.';
      else if (a.refused) { text = 'stats.cc did not load with its ad servers blocked, so it runs with ads. Restart it to try again.'; button = a.running; }
      else if (a.running && a.blocked) text = 'stats.cc is running with its ad servers blocked.';
      else if (a.running) { text = 'stats.cc was already open, so it still has ads. Restart it to block them.'; button = true; }
      else text = 'stats.cc starts with its ad servers blocked.';
    } else if (!s.statsccAdBlock && a && a.running && a.blocked) {
      text = 'stats.cc is restarted with its ads.';
    }
    hint.textContent = text;
    restart.style.display = button ? '' : 'none';
    restart.disabled = !!(a && a.busy);
  };
  draw();
  settingsDraw = draw;
  return h('div', { class: 'row' },
    h('div', { class: 'label' }, h('div', null, 'Block ads in stats.cc'), hint),
    h('div', { class: 'ctl' }, restart, toggle(s.statsccAdBlock, (v) => { set('statsccAdBlock')(v); draw(); })));
}

// ---------------------------------------------------------------- updates
let updateDraw = null;
const WAIT_TEXT = {
  'Siege is running': 'once Siege is closed',
  'Siege Clips is open': 'once this window is closed or minimized',
  'a clip is being saved': 'once the clip is saved',
  'an export is running': 'once the export is done',
};
function updateRows(s, set) {
  const status = h('div', { class: 'hint' });
  const notes = h('div', { class: 'hint notes' });
  const bar = h('div', { class: 'usage-bar' }, h('div'));
  const checkBtn = h('button', { class: 'btn', onclick: async () => {
    checkBtn.disabled = true;
    try { const u = await api('/api/update-check', { method: 'POST' }); if (u && S.state) { S.state.update = u; draw(); } } catch (e) { toastError(e); }
    checkBtn.disabled = false;
  } }, 'Check now');
  const installBtn = h('button', { class: 'btn primary', onclick: async () => {
    installBtn.disabled = true;
    const r = await api('/api/update-install', { method: 'POST' }).catch((e) => ({ ok: false, error: e.message }));
    if (!r.ok) { toast('The update could not start', r.error); installBtn.disabled = false; }
  } }, 'Install now');
  const pageBtn = h('button', { class: 'btn', onclick: () => api('/api/update-page', { method: 'POST' }).catch(toastError) }, 'Download page');
  const draw = () => {
    const u = S.state && S.state.update;
    const show = (el, on) => { el.style.display = on ? '' : 'none'; };
    if (!u || !u.enabled) {
      status.textContent = u ? 'This copy cannot check for updates.' : 'Updates are checked by the installed app.';
      [checkBtn, installBtn, pageBtn, bar, notes].forEach((el) => show(el, false));
      return;
    }
    const v = u.latest;
    let text = '';
    if (u.justUpdated) text = `Updated from ${u.justUpdated.from} to ${u.justUpdated.to}. `;
    if (u.state === 'checking') text += 'Checking for updates.';
    else if (u.state === 'current' && !u.error) text += `Version ${u.current} is the latest. Checked ${ago(u.checkedAt)}.`;
    else if (u.state === 'current') text += `Version ${u.current}.`;
    else if (u.state === 'available') text += `Version ${v} is out.`;
    else if (u.state === 'downloading') text += `Downloading version ${v}: ${Math.round(u.progress * 100)}%`;
    else if (u.state === 'ready') text += u.mode === 'auto' && u.canInstall ? `Version ${v} is downloaded and installs ${WAIT_TEXT[u.waitingFor] || 'shortly'}.` : `Version ${v} is ready to install.`;
    else if (u.state === 'installing') text += 'Installing. Siege Clips starts again in a few seconds.';
    else text += `Version ${u.current}.${u.mode === 'off' ? ' Updates are not checked on their own.' : ' Not checked yet.'}`;
    if (u.error) text += ` ${u.error}`;
    if (u.failed && u.failed.version === v && u.state !== 'installing') text += ` The last try to install it failed: ${u.failed.error}`;
    status.textContent = text;
    const newer = v && ['available', 'downloading', 'ready'].includes(u.state);
    notes.textContent = newer && u.notes ? u.notes.slice(0, 600) : '';
    show(notes, !!notes.textContent);
    show(bar, u.state === 'downloading');
    bar.firstChild.style.width = `${Math.round((u.progress || 0) * 100)}%`;
    show(checkBtn, u.state !== 'ready' && u.state !== 'installing');
    checkBtn.disabled = u.state === 'checking' || u.state === 'downloading';
    show(installBtn, u.state === 'ready' && u.canInstall);
    show(pageBtn, (u.state === 'available' && !!u.error) || !!(u.failed && u.failed.version === v) || (u.state === 'ready' && !u.canInstall));
  };
  draw();
  updateDraw = draw;
  return [
    h('div', { class: 'row' }, h('div', { class: 'label' }, h('div', null, 'Siege Clips ', h('span', { class: 'num' }, (S.state && S.state.version) || '')), status, notes, bar), h('div', { class: 'ctl' }, pageBtn, checkBtn, installBtn)),
    row('Install updates', 'From the Siege Clips page on GitHub. Clips and settings stay as they are.',
      select(s.updates || 'auto', [['auto', 'Automatically, when Siege is closed'], ['ask', 'Ask me first'], ['off', 'Only when I check']], (v) => { set('updates')(v); if (S.state && S.state.update) { S.state.update.mode = v; draw(); } })),
  ];
}

// ---------------------------------------------------------------- stats.cc checks
let compatDraw = null;
function compatRows() {
  const title = h('div', null, 'Version');
  const head = h('div', { class: 'hint' });
  const list = h('div', { class: 'checks' });
  const notes = h('div', { class: 'hint notes' });
  const copyBtn = h('button', { class: 'btn', onclick: async () => {
    try {
      const r = await api('/api/compat-report');
      await navigator.clipboard.writeText(r.text);
      toast('Report copied', 'Paste it to whoever looks after Siege Clips. It has no player names or clips in it.');
    } catch (e) { toastError(e); }
  } }, 'Copy report');
  const DOT = { ok: 'on', wait: 'wait', bad: 'err', off: '' };
  const draw = () => {
    const c = S.state && S.state.compat;
    if (!c) { head.textContent = ''; fill(list); return; }
    title.textContent = c.version ? `Version ${c.version}` : 'Version';
    head.textContent = c.version
      ? (c.updated ? `Updated from ${c.updated.from} ${dayLabel(c.updated.at).toLowerCase()}.` : 'What Siege Clips needs from stats.cc:')
      : 'Not seen yet. It shows once stats.cc runs.';
    fill(list, ...c.checks.map((x) => h('div', { class: 'check' }, h('span', { class: `dot ${DOT[x.state] || ''}` }), h('span', { class: 'check-label' }, x.label), h('span', { class: 'check-text' }, x.text))));
    notes.textContent = (c.notes || []).join(' ');
    notes.style.display = notes.textContent ? '' : 'none';
  };
  draw();
  compatDraw = draw;
  return [
    h('div', { class: 'row' }, h('div', { class: 'label' }, title, head, notes), h('div', { class: 'ctl' }, copyBtn)),
    h('div', { class: 'row sub' }, list),
  ];
}

let settingsScroll = null;
async function renderSettings() {
  cleanup = () => {
    settingsDraw = null; storageDraw = null; updateDraw = null; compatDraw = null;
    if (settingsScroll) { scroller.removeEventListener('scroll', settingsScroll); settingsScroll = null; }
  };
  if (!S.settings) S.settings = await api('/api/settings').catch(() => null);
  const s = S.settings;
  if (!s) return;
  const T = s.triggers;
  const trig = (key, label, hint, extra) => row(label, hint, extra || null, toggle(T[key], (v) => { T[key] = v; saveSetting({ triggers: { [key]: v } }); }));
  const set = (key) => (v) => { s[key] = v; saveSetting({ [key]: v }); };
  // Each group of settings gets a small title, as stats.cc's settings do, and a place in the list on the left.
  const secs = [];
  const card = (title, ...rows) => {
    const key = `set-${secs.length}`;
    secs.push([key, title]);
    return h('section', { class: 'set-sec', id: key }, h('h3', { class: 'set-title' }, title), h('div', { class: 'set-group' }, ...rows));
  };
  const body = h('div', { class: 'set-body' },

    card('Save a clip when',
      trig('kill', 'You get a kill', 'Every round with at least one kill.'),
      trig('headshot', 'You get a headshot kill', null),
      trig('multikill', 'You get a multi-kill', 'Kills in the same round.', select(String(s.multikillMin), [['2', '2 or more'], ['3', '3 or more'], ['4', '4 or more']], (v) => set('multikillMin')(Number(v)))),
      trig('ace', 'You get an ace', 'You kill the whole enemy team.'),
      trig('clutch', 'You win a clutch', 'Last one alive on your team and you win the round.', select(String(s.clutchMin), [['1', '1v1 or harder'], ['2', '1v2 or harder'], ['3', '1v3 or harder']], (v) => set('clutchMin')(Number(v)))),
      trig('objective', 'You plant or disable the defuser', null),
      trig('death', 'You die', 'For reviewing what went wrong.'),
      row('Skip Versus AI matches', null, toggle(s.skipAiMatches, set('skipAiMatches')))),

    card('Kills of a kind',
      trig('melee', 'Knife kills', 'Melee kills and shield bashes.'),
      trig('gadget', 'Gadget kills', 'Grenades, charges, launchers, traps, fire and gas.'),
      trig('longshot', 'Long-range kills', null, h('span', { class: 'ctl' }, ...num(s.longshotMin, 10, 100, 5, set('longshotMin'), 'm or more'))),
      trig('opening', 'Opening kills', 'The first kill of the round.'),
      trig('weapons', 'Kills with chosen weapons', 'Guns or gadgets. Saved even when other triggers are off.'),
      h('div', { class: 'row sub' }, listEditor(s.weaponList, weaponSuggestions(), 'Add a weapon or gadget', set('weaponList')))),

    card('Players',
      trig('named', 'A chosen player dies', 'Names as they show in game.', select(s.namedBy, [['anyone', 'Killed by anyone'], ['me', 'Killed by you']], set('namedBy'))),
      h('div', { class: 'row sub' }, listEditor(s.names, nameSuggestions(), 'Add a player name', set('names')))),

    card('Clip length',
      row('Before each kill', null, ...num(s.preRoll, 1, 30, 1, set('preRoll'), 's')),
      row('After each kill', null, ...num(s.postRoll, 0, 15, 1, set('postRoll'), 's')),
      row('Join moments closer than', 'Kills further apart become separate parts of one clip, with the quiet time cut out.', ...num(s.mergeGap, 0, 30, 1, set('mergeGap'), 's'))),

    card('Recording',
      row('Record', 'Clips can only come from what was recorded.', select(s.recordWhen, [['game', 'While Siege is running'], ['always', 'Always'], ['manual', 'Only when I start it']], set('recordWhen'))),
      row('Buffer length', 'How far back a clip can reach. Kept on disk and overwritten.', ...num(s.bufferMinutes, 2, 30, 1, set('bufferMinutes'), 'min')),
      row('Resolution', 'Saved clips are scaled to this size.', select(String(s.height), [['0', 'Screen resolution'], ['1440', '1440p'], ['1080', '1080p'], ['720', '720p']], (v) => set('height')(Number(v)))),
      row('Frame rate', null, select(String(s.fps), [['30', '30 fps'], ['60', '60 fps'], ['120', '120 fps']], (v) => set('fps')(Number(v)))),
      row('Recording quality', null, select(s.quality, [['high', 'High'], ['balanced', 'Balanced'], ['small', 'Smaller files']], set('quality'))),
      row('Saved clip quality', null, select(s.outputQuality, [['high', 'High'], ['balanced', 'Balanced'], ['small', 'Smaller files']], set('outputQuality'))),
      row('Encoder', 'Auto uses the NVIDIA encoder when there is one.', select(s.encoder, [['auto', 'Auto'], ['h264_nvenc', 'NVIDIA H.264'], ['hevc_nvenc', 'NVIDIA HEVC'], ['h264_amf', 'AMD H.264'], ['h264_qsv', 'Intel H.264'], ['libx264', 'CPU (x264)']], set('encoder'))),
      row('Display', 'The monitor Siege runs on.', select(String(s.monitor), [['0', 'Display 1'], ['1', 'Display 2'], ['2', 'Display 3'], ['3', 'Display 4']], (v) => set('monitor')(Number(v)))),
      row('Show the mouse pointer', null, toggle(s.drawMouse, set('drawMouse')))),

    card('Audio',
      row('Game and PC sound', 'Everything you hear, including voice chat.', h('input', { type: 'range', min: 0, max: 2, step: 0.05, value: String(s.gameVolume), onchange: (e) => set('gameVolume')(Number(e.target.value)) })),
      row('Record your microphone', null, toggle(s.recordMic, set('recordMic'))),
      row('Microphone volume', null, h('input', { type: 'range', min: 0, max: 2, step: 0.05, value: String(s.micVolume), onchange: (e) => set('micVolume')(Number(e.target.value)) }))),

    card('Saved clips',
      row('Clips folder', h('span', { class: 'mono' }, s.clipsDir),
        h('button', { class: 'btn', onclick: async () => { const r = await api('/api/pick-folder', { method: 'POST', body: { which: 'clipsDir' } }).catch(toastError); if (r && r.ok) { S.settings = r.settings; await loadClips(); renderSettings(); } } }, 'Change'),
        h('button', { class: 'btn', onclick: () => api('/api/open-folder', { method: 'POST', body: { which: 'clips' } }).catch(toastError) }, 'Open')),
      row('Buffer folder', h('span', { class: 'mono' }, s.bufferDir),
        h('button', { class: 'btn', onclick: async () => { const r = await api('/api/pick-folder', { method: 'POST', body: { which: 'bufferDir' } }).catch(toastError); if (r && r.ok) { S.settings = r.settings; renderSettings(); } } }, 'Change')),
      ...storageRows(s)),

    card('Hotkey',
      row('Save the last few seconds', 'Works in game. Backspace while choosing clears it.', hotkeyButton(s.hotkey)),
      row('Open the Clips page', 'Works in game too.', hotkeyButton(s.openHotkey, 'openHotkey')),
      row('How many seconds', null, ...num(s.manualSeconds, 5, 120, 5, set('manualSeconds'), 's'))),

    card('stats.cc',
      ...compatRows(),
      row('Clips tab in stats.cc', 'Adds a Clips tab after Live Match in the stats.cc window.', toggle(s.statsccTab, set('statsccTab'))),
      adblockRow(s, set),
      row('stats.cc log folder', 'Leave empty to find it automatically.', h('input', { type: 'text', value: s.overlayLogDir, placeholder: 'Automatic', style: { width: '300px' }, onchange: (e) => set('overlayLogDir')(e.target.value.trim()) }))),

    card('App',
      row('Notify when a clip is saved', null, toggle(s.notify, set('notify'))),
      row('Start with Windows', 'Starts in the tray.', toggle(s.launchAtLogin, set('launchAtLogin'))),
      row('Start in the tray', null, toggle(s.startHidden, set('startHidden'))),
      row('FFmpeg', 'Leave empty to use the one on PATH.', h('input', { type: 'text', value: s.ffmpegPath, placeholder: 'ffmpeg', style: { width: '300px' }, onchange: (e) => set('ffmpegPath')(e.target.value.trim()) }))),

    card('Updates', ...updateRows(s, set)));
  const navBtns = secs.map(([key, title]) => h('button', { 'data-key': key, onclick: () => {
    const el = document.getElementById(key);
    if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  } }, title));
  fill(main, h('div', { class: 'settings' },
    h('nav', { class: 'set-nav' }, navBtns, h('div', { class: 'saved-note', id: 'saved-note' }, 'Changes are saved as you make them.')),
    body));
  // The group in view is marked in the list.
  const mark = () => {
    const top = scroller.getBoundingClientRect().top + 96;
    let cur = secs[0][0];
    for (const [key] of secs) { const el = document.getElementById(key); if (el && el.getBoundingClientRect().top <= top) cur = key; }
    if (scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) cur = secs[secs.length - 1][0];
    for (const b of navBtns) b.classList.toggle('on', b.dataset.key === cur);
  };
  if (settingsScroll) scroller.removeEventListener('scroll', settingsScroll);
  settingsScroll = mark;
  scroller.addEventListener('scroll', mark, { passive: true });
  mark();
}

// ---------------------------------------------------------------- live
function renderLive() {
  const page = main;
  const draw = () => {
    const st = S.state;
    if (!st) return;
    const r = st.recorder;
    const tr = st.tracker || {};
    const recording = st.recording;
    const kv = (title, pairs) => h('div', { class: 'card' }, h('div', { class: 'card-head' }, title),
      h('div', { class: 'kv' }, pairs.filter(Boolean).flatMap(([k, v, cls]) => [h('div', null, k), h('div', { class: cls || null, title: String(v) }, v)])));
    // The state of each part at a glance.
    const tile = (label, dot, value, sub, mono) => h('div', { class: `stile tile${dot === 'on' ? ' good' : dot === 'err' ? ' bad' : ''}` },
      h('span', { class: 'stile-label' }, label),
      h('b', { class: `stile-value${mono ? ' num' : ''}` }, dot != null ? h('span', { class: `dot ${dot}` }) : null, h('span', null, value)),
      h('span', { class: 'tile-sub' }, sub || ' '));
    const live = st.feed.lastEventAt && Date.now() - st.feed.lastEventAt < 120000;
    const recState = { recording: 'Recording', starting: 'Starting', error: 'Error', off: 'Off' }[r.state] || r.state;
    const recDot = r.state === 'recording' ? 'on' : r.state === 'starting' ? 'wait' : r.state === 'error' ? 'err' : '';
    const bufMin = S.settings && S.settings.bufferMinutes;
    const m = tr.match;
    const rd = tr.round;
    const me = tr.me;
    const tiles = h('div', { class: 'stat-row tiles' },
      tile('Recorder', recDot, recState, r.state === 'error' ? r.error : [r.encoder, r.width ? `${r.width}×${r.height}` : null, r.fps ? `${r.fps} fps` : null].filter(Boolean).join(' · ')),
      tile('Buffer', null, fmtDur(r.bufferedSec), bufMin ? `Keeps up to ${bufMin} min` : null, true),
      tile('stats.cc overlay', st.overlayRunning ? 'on' : 'err', st.overlayRunning ? (live ? 'Live' : 'Running') : 'Not running',
        st.feed.lastEventAt ? `Last event ${ago(st.feed.lastEventAt)}` : 'No events yet'),
      tile('Siege', st.gameRunning ? 'on' : '', st.gameRunning ? 'Running' : 'Not running', m ? [m.map, rd ? `Round ${rd.no}` : null].filter(Boolean).join(' · ') || 'In a match' : 'Not in a match'),
      tile('Saved', null, String(st.session.clips), `clip${st.session.clips === 1 ? '' : 's'} since the app started`, true));
    const matchPairs = m ? [
      ['Map', m.map || '-'],
      ['Mode', [m.type, m.mode].filter(Boolean).join(' · ') || '-'],
      ['Round', rd ? `${rd.no}${rd.ended ? (rd.won == null ? ' · ended' : rd.won ? ' · won' : ' · lost') : ''}` : '-'],
      ['Phase', tr.phase || '-'],
      me ? ['You', [me.operator, me.side ? SIDE_NAMES[me.side] || me.side : null, me.weapon].filter(Boolean).join(' · ') || '-'] : null,
      rd && !rd.ended && rd.matesAlive != null ? ['Alive', `${me && me.alive ? rd.matesAlive + 1 : rd.matesAlive} v ${rd.enemiesAlive}`] : null,
      rd ? ['This round', `${rd.kills} kill${rd.kills === 1 ? '' : 's'}${rd.headshots ? `, ${rd.headshots} headshot${rd.headshots > 1 ? 's' : ''}` : ''}${rd.clutch ? `, clutch 1v${rd.clutch.vs}` : ''}`] : null,
    ] : [['Match', 'Not in a match', 'faint']];
    const detailPairs = [
      ['Encoder', r.encoder || '-'],
      ['Video', r.width ? `${r.width}×${r.height} · ${r.fps} fps` : r.fps ? `${r.fps} fps` : '-'],
      ['Audio', r.audio.running ? (r.audio.streams.length ? r.audio.streams.map((x) => (x === 'sys' ? 'PC sound' : 'microphone')).join(' + ') : 'starting') : r.audio.error || 'off', r.audio.error ? 'warn' : null],
      r.error ? ['Last error', r.error, 'bad'] : null,
      ['Last event', st.feed.lastEventAt ? `${ago(st.feed.lastEventAt)} · ${st.feed.lastEventType}` : 'none yet', live ? null : 'faint'],
      ['Log file', st.feed.file ? st.feed.file.split(/[\\/]/).slice(-1)[0] : 'not found', st.feed.file ? 'mono' : 'warn'],
    ];
    const old = page.querySelector('.log');
    const logTop = old ? old.scrollTop : 0;
    const log = h('div', { class: 'card' }, h('div', { class: 'card-head' }, 'Activity', h('span', { class: 'sub' }, st.activity.length)),
      h('div', { class: 'log' }, st.activity.slice().reverse().map((a) => h('div', null, h('span', { class: 't' }, new Date(a.t).toLocaleTimeString()), h('span', { class: `${a.kind}-e` }, a.text)))));
    fill(page,
      statusBanner(),
      h('div', { class: 'row-head' }, h('div', { class: 'spacer' }),
        h('button', { class: 'btn', disabled: r.state !== 'recording', title: 'Works in game with the hotkey too', onclick: () => api('/api/clip-now', { method: 'POST' }).then((x) => !x.ok && toast(x.error)).catch(toastError) }, ic('bookmark'), `Clip last ${st.manualSeconds} s`),
        recording
          ? h('button', { class: 'btn', onclick: () => api('/api/recorder', { method: 'POST', body: { action: 'stop' } }).then(applyState).catch(toastError) }, ic('stop'), 'Stop recording')
          : h('button', { class: 'btn primary', onclick: () => api('/api/recorder', { method: 'POST', body: { action: 'start' } }).then(applyState).catch(toastError) }, ic('dot'), 'Start recording')),
      tiles,
      h('div', { class: 'live' },
        h('div', { class: 'stack' }, kv('Match', matchPairs), kv('Recorder and overlay', detailPairs)),
        log),
    );
    const nl = page.querySelector('.log');
    if (nl) nl.scrollTop = logTop;
  };
  draw();
  liveDraw = draw;
  const t = setInterval(draw, 1000);
  cleanup = () => { clearInterval(t); liveDraw = null; };
}
let liveDraw = null;

// ---------------------------------------------------------------- tooltips, toasts and dialogs
let tipEl = null;
function showTip(e, text) {
  if (!tipEl) { tipEl = h('div', { class: 'tip' }); document.body.append(tipEl); }
  if (text instanceof Node) tipEl.replaceChildren(text); else tipEl.textContent = text;
  tipEl.hidden = false;
  const r = e.currentTarget.getBoundingClientRect();
  const w = tipEl.offsetWidth;
  tipEl.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  tipEl.style.top = `${r.top - tipEl.offsetHeight - 6}px`;
}
function hideTip() { if (tipEl) tipEl.hidden = true; }

function toast(text, sub, img, onclick) {
  const el = h('div', { class: 'toast', style: { cursor: onclick ? 'pointer' : 'default' }, onclick: () => { if (onclick) onclick(); el.remove(); } },
    img ? h('img', { src: img, alt: '' }) : null,
    h('div', { class: 'tx' }, h('b', null, text), sub ? h('span', null, sub) : null));
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), 6000);
}
function toastError(e) { toast('Something went wrong', e && e.message ? e.message : String(e)); }

function confirmBox(title, text, okLabel) {
  return new Promise((resolve) => {
    const close = (v) => { bg.remove(); window.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(false); } };
    const okBtn = h('button', { class: 'btn primary', onclick: () => close(true) }, okLabel || 'OK');
    const bg = h('div', { class: 'modal-bg', onclick: (e) => { if (e.target === bg) close(false); } },
      h('div', { class: 'modal' }, h('h3', null, title), h('p', null, text), h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: () => close(false) }, 'Cancel'), okBtn)));
    document.body.append(bg);
    window.addEventListener('keydown', onKey, true);
    okBtn.focus();
  });
}

// ---------------------------------------------------------------- data
async function loadClips() {
  S.clips = await api('/api/clips').catch(() => S.clips);
  const r = route();
  renderHead();
  if (r.view === 'clips') drawGrid();
}

function applyState(st) {
  if (!st || !st.recorder) return;
  S.state = st;
  for (const j of st.jobs || []) S.jobs.set(j.id, j);
  renderStatus();
  drawUsage();
  if (liveDraw) liveDraw();
  if (settingsDraw) settingsDraw();
  if (storageDraw) storageDraw();
  if (updateDraw) updateDraw();
  if (compatDraw) compatDraw();
}

function connect() {
  const es = new EventSource(`/api/events?t=${TOKEN}`);
  es.addEventListener('state', (e) => applyState(JSON.parse(e.data)));
  es.addEventListener('activity', (e) => { if (S.state) { S.state.activity.push(JSON.parse(e.data)); if (liveDraw) liveDraw(); } });
  es.addEventListener('library', () => {
    clearTimeout(connect.libTimer);
    connect.libTimer = setTimeout(loadClips, 150);
  });
  es.addEventListener('clip', (e) => {
    const c = JSON.parse(e.data);
    toast(`Saved: ${c.title}`, clipMeta(c), thumbUrl(c), () => { location.hash = `#/clip/${c.id}`; });
  });
  es.addEventListener('job', (e) => {
    const j = JSON.parse(e.data);
    S.jobs.set(j.id, j);
    for (const fn of jobListeners) fn(j);
  });
  es.onerror = () => {};
}

window.addEventListener('hashchange', render);
if (window.native) window.native.onNavigate((hash) => { location.hash = hash; });
// The page over stats.cc is told when it is hidden (it cannot see that itself): stop any video.
if (window.native && window.native.onDock) {
  window.native.onDock((s) => {
    if (!s || s.shown !== false) return;
    if (stopPreview) stopPreview();
    for (const v of document.querySelectorAll('video')) v.pause();
  });
}

(async function boot() {
  try {
    const [st, clips, settings] = await Promise.all([api('/api/state'), api('/api/clips'), api('/api/settings')]);
    S.state = st;
    S.clips = clips;
    S.settings = settings;
  } catch (e) {
    fill(main, h('div', { class: 'empty card' }, h('h3', null, 'Could not reach the app'), h('p', null, e.message)));
    return;
  }
  connect();
  render();
  setInterval(renderStatus, 5000);
})();
