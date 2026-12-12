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
  if (c.round && c.round.won != null) bits.push(c.round.won ? 'Won' : 'Lost');
  if (!bits.length && c.kind === 'manual') bits.push('Manual clip');
  return bits.join(' · ');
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
function filteredClips() {
  const fn = (FILTERS.find((f) => f[0] === S.filter) || FILTERS[0])[2];
  const q = S.q.trim().toLowerCase();
  let list = S.clips.filter(fn);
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
    const n = S.clips.filter(fn).length;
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
    return [
      h('div', { class: 'day' }, h('b', null, g.big), h('span', { class: 'date' }, g.small), h('span', { class: 'rule' }),
        h('span', { class: 'n' }, `${g.items.length} clip${g.items.length === 1 ? '' : 's'}${kills ? ` · ${kills} kill${kills === 1 ? '' : 's'}` : ''}`)),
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
// ---- where the hits landed (the clip page's Hits card)
// The game's hit zones as parts of a figure. Neck hits are not headshots in the game, so the neck
// is its own part and counts with the body.
const ZONE_PART = {
  head: 'head', neck: 'neck',
  upper_torso: 'torso', lower_torso: 'torso', crotch: 'torso',
  left_upper_arm: 'larm', left_forearm: 'larm', left_hand: 'larm',
  right_upper_arm: 'rarm', right_forearm: 'rarm', right_hand: 'rarm',
  left_thigh: 'lleg', left_calf: 'lleg', left_foot: 'lleg',
  right_thigh: 'rleg', right_calf: 'rleg', right_foot: 'rleg',
};
const PART_NAME = { head: 'Head', neck: 'Neck', torso: 'Torso', larm: 'Left arm', rarm: 'Right arm', lleg: 'Left leg', rleg: 'Right leg' };
// The figure (viewBox 0 0 120 250), seen from behind like in game: its left side is on the left.
const FIGURE = [
  ['head', 'circle', { cx: 60, cy: 19, r: 15 }],
  ['neck', 'rect', { x: 53, y: 36, width: 14, height: 8, rx: 3 }],
  ['torso', 'path', { d: 'M42 46H78Q85 46 85.5 53L81 121Q80.5 128 73.5 128H46.5Q39.5 128 39 121L34.5 53Q35 46 42 46Z' }],
  ['larm', 'path', { d: 'M25 47Q32 47 31.5 54L27.5 124Q27 131 20.5 131Q14 131 14.5 124L18.5 54Q19 47 25 47Z' }],
  ['rarm', 'path', { d: 'M95 47Q88 47 88.5 54L92.5 124Q93 131 99.5 131Q106 131 105.5 124L101.5 54Q101 47 95 47Z' }],
  ['lleg', 'path', { d: 'M41 132H59L58 238Q58 245 51.5 245Q45 245 44.5 238Z' }],
  ['rleg', 'path', { d: 'M61 132H79L75.5 238Q75 245 68.5 245Q62 245 62 238Z' }],
];
function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
  return el;
}
function partCounts(list) {
  const n = { head: 0, neck: 0, torso: 0, larm: 0, rarm: 0, lleg: 0, rleg: 0, other: 0 };
  for (const x of list) n[ZONE_PART[x.zone] || 'other']++;
  return n;
}
// counts: hits per part; kill: parts that took a killing hit (drawn in gold).
function figure(counts, kill, tip) {
  const max = Math.max(1, ...FIGURE.map(([p]) => counts[p] || 0));
  const svg = svgEl('svg', { viewBox: '0 0 120 250', class: 'fig' });
  for (const [part, tag, attrs] of FIGURE) {
    const n = counts[part] || 0;
    const el = svgEl(tag, attrs);
    if (kill.has(part)) el.setAttribute('class', 'kill');
    else if (n) { el.setAttribute('class', 'hit'); el.style.fillOpacity = String(0.4 + 0.6 * (n / max)); }
    el.addEventListener('mouseenter', (e) => showTip(e, tip(part, n)));
    el.addEventListener('mouseleave', hideTip);
    svg.append(el);
  }
  return svg;
}
// The people in a list of hits, most damage first: who you hit (key 'to') or who hit you (key 'from').
function peopleIn(list, key) {
  const m = new Map();
  for (const x of list) {
    const id = x[key];
    if (id == null) continue;
    const p = m.get(id) || { name: null, op: null, n: 0, dmg: 0, dead: false, down: false };
    p.name = p.name || (key === 'to' ? x.toName : x.fromName);
    p.op = p.op || (key === 'to' ? x.toOperator : x.fromOperator);
    p.n += 1;
    p.dmg += x.amount || 0;
    if (x.state === 'dead' || (x.hp <= 0 && x.state !== 'downed')) p.dead = true;
    else if (x.state === 'downed') p.down = true;
    m.set(id, p);
  }
  return [...m.values()].sort((a, b) => b.dmg - a.dmg);
}
function peopleList(people, dealt) {
  if (!people.length) return null;
  return h('div', { class: 'people' }, people.slice(0, 5).map((p) => {
    const icon = opIcon(p.op);
    const res = p.dead ? (dealt ? 'Killed' : 'Killed you') : p.down ? 'Down' : '';
    return h('div', { class: 'pp', title: `${p.name || p.op || 'Unknown'}: ${p.n} hit${p.n === 1 ? '' : 's'}, ${Math.round(p.dmg)} damage` },
      icon,
      h('span', { class: 'pp-name' }, p.name || p.op || 'Unknown'),
      h('span', { class: `pp-res${p.dead && !dealt ? ' bad' : ''}` }, res),
      h('span', { class: 'pp-dmg num' }, Math.round(p.dmg)));
  }));
}
// One figure with its caption, the hit counts for head, body and legs beside it, and who it was.
function figureSide(label, note, list, kill, unknownBody, people) {
  const n = partCounts(list);
  const groups = [['Head', n.head], ['Body', n.neck + n.torso + n.larm + n.rarm], ['Legs', n.lleg + n.rleg]];
  const tip = (part, k) => `${PART_NAME[part]}: ${k} hit${k === 1 ? '' : 's'}${kill.has(part) ? ', killing hit' : ''}`;
  return h('div', { class: 'fig-side' },
    h('div', { class: 'fig-cap' }, h('span', null, label), note != null ? h('span', { class: 'num' }, note) : null),
    h('div', { class: 'fig-wrap' }, figure(n, kill, tip),
      h('div', { class: 'fig-counts' }, groups.map(([name, v], i) => {
        const unknown = unknownBody && i > 0;
        return h('div', { class: `fig-n${v || unknown ? '' : ' zero'}` }, h('b', { class: 'num' }, unknown ? '–' : String(v)), h('span', null, name));
      })),
      people || null),
    n.other ? h('div', { class: 'fig-foot' }, `+${n.other} from gadgets or explosions`) : null);
}
// Where your hits landed and where you were hit, like stats.cc's after-match report. Clips from
// before hit details were saved (and too old for the overlay logs) show their headshots only.
function hitsCard(c) {
  const kills = c.kills || [];
  const hits = Array.isArray(c.hits) ? c.hits : [];
  const killZone = (k) => k.hitZone || (k.headshot ? 'head' : null);
  const killParts = new Set(kills.map((k) => ZONE_PART[killZone(k)]).filter(Boolean));
  const legend = h('span', { class: 'legend' }, h('i'), 'Killing hit');
  if (hits.length) {
    const dealt = hits.filter((x) => x.byMe && !x.toMe);
    const taken = hits.filter((x) => x.toMe);
    const dmg = (l) => `${Math.round(l.reduce((a, x) => a + (x.amount || 0), 0))} dmg`;
    const fatal = taken.filter((x) => x.state === 'dead' || (x.hp <= 0 && x.state !== 'downed'));
    const diedTo = new Set(fatal.map((x) => ZONE_PART[x.zone]).filter(Boolean));
    // A kill by a gadget may not be in the hits: the kills say who died.
    const killedNames = new Set(kills.map((k) => k.victim).filter(Boolean));
    return h('div', { class: 'card hits-card' },
      h('div', { class: 'card-head' }, 'Hits', h('span', { class: 'sub' }, dealt.length), legend),
      h('div', { class: 'hits-body' },
        figureSide('You hit', dmg(dealt), dealt, killParts, false, peopleList(peopleIn(dealt, 'to').map((p) => (killedNames.has(p.name) ? { ...p, dead: true } : p)), true)),
        figureSide('Hit you', dmg(taken), taken, diedTo, false, peopleList(peopleIn(taken, 'from'), false))));
  }
  if (!kills.length) return null;
  const known = kills.filter(killZone);
  const onlyHeads = !kills.some((k) => k.hitZone);
  return h('div', { class: 'card hits-card' },
    h('div', { class: 'card-head' }, 'Killing hits', h('span', { class: 'sub' }, kills.length), legend),
    h('div', { class: 'hits-body one' },
      figureSide('Your kills', onlyHeads ? `${known.length} of ${kills.length} headshot${kills.length === 1 ? '' : 's'}` : null,
        known.map((k) => ({ zone: killZone(k) })), killParts, onlyHeads),
      onlyHeads ? h('div', { class: 'fig-foot' }, 'Only headshots were saved for this clip.') : null));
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
      if (x.byMe && !x.toMe) { who = x.to; since = x.at; } else if (enemyHit(x)) { who = x.from; since = x.at; }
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
      h('div', { class: 'stack' }, viewer, hitsCard(c)),
      h('div', { class: 'stack' }, killsCard, exportCard)));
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
  const btn = h('button', { class: 'btn mono', style: { minWidth: '120px' } }, current || 'None');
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
  // Each group of settings gets a heading and a place in the list on the left.
  const secs = [];
  const card = (title, ...rows) => {
    const key = `set-${secs.length}`;
    secs.push([key, title]);
    return h('section', { class: 'set-sec', id: key }, h('h2', null, title), h('div', { class: 'card rows' }, ...rows));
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
    const tile = (label, dot, value, sub, mono) => h('div', { class: 'tile card' },
      h('div', { class: 'tile-label' }, label),
      h('div', { class: `tile-value${mono ? ' num' : ''}` }, dot != null ? h('span', { class: `dot ${dot}` }) : null, h('span', null, value)),
      h('div', { class: 'tile-sub' }, sub || ' '));
    const live = st.feed.lastEventAt && Date.now() - st.feed.lastEventAt < 120000;
    const recState = { recording: 'Recording', starting: 'Starting', error: 'Error', off: 'Off' }[r.state] || r.state;
    const recDot = r.state === 'recording' ? 'on' : r.state === 'starting' ? 'wait' : r.state === 'error' ? 'err' : '';
    const bufMin = S.settings && S.settings.bufferMinutes;
    const m = tr.match;
    const rd = tr.round;
    const me = tr.me;
    const tiles = h('div', { class: 'tiles' },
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
  tipEl.textContent = text;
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
