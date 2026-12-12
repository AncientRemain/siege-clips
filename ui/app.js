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
function render() {
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  hideTip();
  const r = route();
  renderHead();
  scroller.scrollTop = 0;
  if (r.view === 'clip') renderClip(r.arg);
  else if (r.view === 'montage') renderMontage();
  else if (r.view === 'live') renderLive();
  else if (r.view === 'settings') renderSettings();
  else renderLibrary();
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
      h('div', { class: 'tb-row' }, h('div', { class: 'seg', id: 'filter-seg' })),
      h('div', { class: 'tb-row' },
      search,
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

function drawGrid() {
  const slot = document.getElementById('grid-slot');
  if (!slot) return;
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
    return h('div', {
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
      h('div', { class: 'clip-meta' }, cardMeta(c) || '\u00a0')),
    cardStrip(c));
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
// One figure with its caption and the hit counts for head, body and legs beside it.
function figureSide(label, note, list, kill, unknownBody) {
  const n = partCounts(list);
  const groups = [['Head', n.head], ['Body', n.neck + n.torso + n.larm + n.rarm], ['Legs', n.lleg + n.rleg]];
  const tip = (part, k) => `${PART_NAME[part]}: ${k} hit${k === 1 ? '' : 's'}${kill.has(part) ? ', killing hit' : ''}`;
  return h('div', { class: 'fig-side' },
    h('div', { class: 'fig-cap' }, h('span', null, label), note != null ? h('span', { class: 'num' }, note) : null),
    h('div', { class: 'fig-wrap' }, figure(n, kill, tip),
      h('div', { class: 'fig-counts' }, groups.map(([name, v], i) => {
        const unknown = unknownBody && i > 0;
        return h('div', { class: `fig-n${v || unknown ? '' : ' zero'}` }, h('b', { class: 'num' }, unknown ? '–' : String(v)), h('span', null, name));
      }))),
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
    return h('div', { class: 'card' },
      h('div', { class: 'card-head' }, 'Hits', h('span', { class: 'sub' }, dealt.length), legend),
      h('div', { class: 'hits-body' },
        figureSide('You hit', dmg(dealt), dealt, killParts),
        figureSide('Hit you', dmg(taken), taken, diedTo)));
  }
  if (!kills.length) return null;
  const known = kills.filter(killZone);
  const onlyHeads = !kills.some((k) => k.hitZone);
  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, 'Killing hits', h('span', { class: 'sub' }, kills.length), legend),
    h('div', { class: 'hits-body one' },
      figureSide('Your kills', onlyHeads ? `${known.length} of ${kills.length} headshot${kills.length === 1 ? '' : 's'}` : null,
        known.map((k) => ({ zone: killZone(k) })), killParts, onlyHeads),
      onlyHeads ? h('div', { class: 'fig-foot' }, 'Only headshots were saved for this clip.') : null));
}

function renderClip(id) {
  const c = S.clips.find((x) => x.id === id);
  if (!c) {
    fill(main, h('div', { class: 'row-head' }, backBtn()), h('div', { class: 'empty card' }, h('h3', null, 'Clip not found'), h('p', null, 'It may have been deleted.')));
    return;
  }
  const E = {
    in: 0, out: c.duration, format: 'original', cropX: 0.5, resolution: 0, fps: 0, speed: 1, volume: 1, mute: false,
    maxSizeMB: 0, fade: false, name: c.kind === 'auto' || c.kind === 'manual' ? `${c.title} edit` : c.title, jobId: null, loop: true,
  };
  const video = h('video', { src: mediaUrl(c), preload: 'auto', playsinline: true });
  const shadeL = h('div', { class: 'crop-shade', style: { left: 0 } });
  const shadeR = h('div', { class: 'crop-shade', style: { right: 0 } });
  const box = h('div', { class: 'crop-box' });
  const cropLayer = h('div', { hidden: true }, shadeL, shadeR, box);
  // Enemy health: the enemy you are fighting, from the round's damage log.
  const hits = (c.hits || []).slice().sort((a, b) => a.at - b.at);
  const hudEls = { op: h('span', { class: 'hud-op' }), name: h('span', { class: 'hud-name' }), hp: h('span', { class: 'hud-hp' }), fill: h('div', { class: 'hud-fill' }), last: h('div', { class: 'hud-last' }) };
  const hud = h('div', { class: 'hud', hidden: true }, hudEls.op,
    h('div', { class: 'hud-main' }, h('div', { class: 'hud-top' }, hudEls.name, hudEls.hp), h('div', { class: 'hud-bar' }, hudEls.fill), hudEls.last));
  let hudShow = hits.length > 0 && localStorage.getItem('sc-hud') !== '0';
  const hudBtn = h('button', { class: `btn icon${hudShow ? ' pressed' : ''}`, title: 'Enemy health', hidden: !hits.length, onclick: () => {
    hudShow = !hudShow;
    localStorage.setItem('sc-hud', hudShow ? '1' : '0');
    hudBtn.classList.toggle('pressed', hudShow);
    drawHud();
  } }, ic('heart'));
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
    let id = null;
    let since = -Infinity;
    for (const x of hits) {
      if (x.at > t) break;
      if (x.byMe && !x.toMe) { id = x.to; since = x.at; } else if (enemyHit(x)) { id = x.from; since = x.at; }
    }
    if (id == null) return null;
    let last = null;
    for (const x of hits) { if (x.at > t) break; if (!x.toMe && x.to === id) last = x; }
    const dead = !!last && (last.state === 'dead' || (last.hp <= 0 && last.state !== 'downed'));
    if (dead ? t - last.at > 2.5 : t - Math.max(since, last ? last.at : -Infinity) > 6) return null;
    return { id, last, dead, down: !!last && last.state === 'downed' };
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
  const player = h('div', { class: 'player' }, video, cropLayer, hud);
  const playBtn = h('button', { class: 'btn icon', title: 'Play (Space)', onclick: () => togglePlay() }, ic('play'));
  const timeEl = h('span', { class: 'time num' }, `${fmtTime(0)} / ${fmtTime(c.duration)}`);
  const loopBtn = h('button', { class: 'btn icon pressed', title: 'Loop the trimmed part', onclick: () => { E.loop = !E.loop; loopBtn.classList.toggle('pressed', E.loop); } }, ic('repeat'));

  // timeline
  const track = h('div', { class: 'tl-track' });
  const range = h('div', { class: 'tl-range' });
  const head = h('div', { class: 'tl-head' });
  const hIn = h('div', { class: 'tl-handle', title: 'Start (I)' });
  const hOut = h('div', { class: 'tl-handle', title: 'End (O)' });
  track.append(range);
  const ticks = h('div', { class: 'tl-ticks' });
  const step = c.duration > 120 ? 30 : c.duration > 60 ? 10 : c.duration > 20 ? 5 : 2;
  for (let t = 0; t <= c.duration + 0.01; t += step) ticks.append(h('span', { style: { left: `${(t / c.duration) * 100}%` } }, fmtDur(t)));
  const marks = (c.markers || []).map((m) => {
    const el = h('div', { class: `tl-mark ${m.type}`, style: { left: `${(m.at / c.duration) * 100}%` } });
    el.addEventListener('mouseenter', (e) => showTip(e, `${fmtTime(m.at)}  ${m.headshot ? 'Headshot · ' : ''}${m.label || m.type}`));
    el.addEventListener('mouseleave', hideTip);
    el.addEventListener('click', () => seek(Math.max(0, m.at - 1.5)));
    return el;
  });
  const timeline = h('div', { class: 'timeline' }, ...marks, track, hIn, hOut, head, ticks);

  const pct = (t) => `${(t / c.duration) * 100}%`;
  function drawTimeline() {
    range.style.left = pct(E.in);
    range.style.width = `${((E.out - E.in) / c.duration) * 100}%`;
    hIn.style.left = pct(E.in);
    hOut.style.left = pct(E.out);
    head.style.left = pct(video.currentTime || 0);
    timeEl.textContent = `${fmtTime(video.currentTime)} / ${fmtTime(c.duration)}`;
  }
  function seek(t) {
    video.currentTime = Math.min(c.duration, Math.max(0, t));
    drawTimeline();
  }
  function togglePlay() {
    if (video.paused) {
      if (video.currentTime >= E.out - 0.05 || video.currentTime < E.in) video.currentTime = E.in;
      video.play().catch(() => {});
    } else video.pause();
  }
  const timeAt = (clientX) => {
    const r = track.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * c.duration;
  };
  function drag(onMove) {
    return (e) => {
      e.preventDefault();
      onMove(e);
      const move = (ev) => onMove(ev);
      const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    };
  }
  track.addEventListener('mousedown', drag((e) => seek(timeAt(e.clientX))));
  hIn.addEventListener('mousedown', drag((e) => { E.in = Math.min(timeAt(e.clientX), E.out - 0.3); seek(E.in); syncTrim(); }));
  hOut.addEventListener('mousedown', drag((e) => { E.out = Math.max(timeAt(e.clientX), E.in + 0.3); seek(E.out); syncTrim(); }));

  let raf = 0;
  const loop = () => {
    if (!video.paused && E.loop && video.currentTime >= E.out) video.currentTime = E.in;
    if (!video.paused && !E.loop && video.currentTime >= E.out) video.pause();
    drawTimeline();
    drawHud();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  video.addEventListener('play', () => playBtn.replaceChildren(ic('pause')));
  video.addEventListener('pause', () => playBtn.replaceChildren(ic('play')));

  // crop preview: the part of the frame a vertical or square export keeps
  function drawCrop() {
    const frac = E.format === '9:16' ? (9 / 16) / (16 / 9) : E.format === '1:1' ? 9 / 16 : 1;
    cropLayer.hidden = frac >= 1;
    if (frac >= 1) return;
    const left = (1 - frac) * E.cropX * 100;
    shadeL.style.width = `${left}%`;
    shadeR.style.width = `${100 - left - frac * 100}%`;
    box.style.left = `${left}%`;
    box.style.width = `${frac * 100}%`;
  }
  player.addEventListener('mousedown', (e) => {
    if (cropLayer.hidden) { togglePlay(); return; }
    const r = player.getBoundingClientRect();
    const frac = E.format === '9:16' ? (9 / 16) / (16 / 9) : 9 / 16;
    drag((ev) => {
      const x = (ev.clientX - r.left) / r.width - frac / 2;
      E.cropX = Math.min(1, Math.max(0, x / (1 - frac)));
      cropSlider.value = String(E.cropX);
      drawCrop();
    })(e);
  });

  // ---- side panel
  const inBox = h('input', { type: 'text', class: 'timebox', value: fmtTime(E.in), onchange: (e) => { const t = parseTime(e.target.value); if (Number.isFinite(t)) E.in = Math.min(Math.max(0, t), E.out - 0.3); syncTrim(); } });
  const outBox = h('input', { type: 'text', class: 'timebox', value: fmtTime(E.out), onchange: (e) => { const t = parseTime(e.target.value); if (Number.isFinite(t)) E.out = Math.max(Math.min(c.duration, t), E.in + 0.3); syncTrim(); } });
  const lenEl = h('span', { class: 'faint mono' });
  function syncTrim() {
    inBox.value = fmtTime(E.in);
    outBox.value = fmtTime(E.out);
    lenEl.textContent = `${((E.out - E.in) / E.speed).toFixed(1)} s`;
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

  // Kills (and the other moments) in clip order. Older clips have no kill times: the kill markers give them.
  const mine = c.player && c.player.operator;
  const isKill = (m) => m.type === 'kill' || m.type === 'headshot';
  const killMarks = (c.markers || []).filter(isKill);
  const killList = (c.kills || []).map((k, i) => ({ ...k, at: k.at != null ? k.at : killMarks[i] ? killMarks[i].at : null })).filter((k) => k.at != null);
  const others = (c.markers || []).filter((m) => !(killList.length && isKill(m)));
  const killRow = (k) => {
    const sub = [k.weapon, k.victimOperator ? `killed ${k.victimOperator}` : null, k.distance != null ? `${Math.round(k.distance)} m` : null, zoneName(k.hitZone), k.opening ? 'Opening kill' : null].filter(Boolean).join(' · ');
    return h('li', { class: 'kill', onclick: () => seek(Math.max(0, k.at - 1.5)) },
      h('span', { class: 'at' }, fmtTime(k.at)),
      h('div', { class: 'kill-main' },
        h('div', { class: 'kill-top' }, killFeed(k, mine), h('span', { class: 'victim' }, k.victim || 'Unknown'), k.headshot ? h('span', { class: 'hs' }, 'HS') : null),
        sub ? h('div', { class: 'kill-sub' }, sub) : null));
  };
  const momentRow = (m) => h('li', { onclick: () => seek(Math.max(0, m.at - 1.5)) },
    h('span', { class: 'at' }, fmtTime(m.at)),
    h('span', { class: 'what' }, m.label || m.type),
    m.headshot ? h('span', { class: 'hs' }, 'HS') : null);
  const moments = [...killList.map((k) => ({ at: k.at, el: killRow(k) })), ...others.map((m) => ({ at: m.at, el: momentRow(m) }))].sort((a, b) => a.at - b.at);
  const killsCard = moments.length ? h('div', { class: 'card' },
    h('div', { class: 'card-head' }, killList.length ? 'Kills' : 'Moments', h('span', { class: 'sub' }, killList.length || moments.length),
      mine ? h('span', { class: 'head-op' }, opIcon(mine), mine) : null),
    h('ul', { class: 'kills' }, moments.map((x) => x.el))) : null;

  // What the clip is, in one line under its title.
  const when = c.recordedAt || c.createdAt;
  const res = [c.width && c.height ? `${c.width}×${c.height}` : null, c.fps ? `${c.fps} fps` : null].filter(Boolean).join(' ');
  const meta = [
    c.match && c.match.map,
    c.match && [c.match.type, c.match.mode].filter(Boolean).join(' · '),
    c.round && c.round.no ? [`Round ${c.round.no}`, c.round.side, c.round.won == null ? null : c.round.won ? 'won' : 'lost'].filter(Boolean).join(', ') : null,
    `${dayLabel(when)} ${fmtClock(when)}`,
    `${c.duration.toFixed(1)} s`,
    res || null,
    fmtSize(c.size || 0),
  ].filter(Boolean);
  const metaLine = h('div', { class: 'clip-meta' }, meta.join('  ·  '));

  const favBtn = h('button', { class: `btn icon${c.favorite ? ' on' : ''}`, title: 'Favorite', onclick: async () => {
    const r = await api(`/api/clips/${c.id}`, { method: 'PATCH', body: { favorite: !c.favorite } }).catch(toastError);
    if (r) { c.favorite = r.favorite; favBtn.classList.toggle('on', c.favorite); }
  } }, ic('star'));
  const titleBox = h('input', { class: 'title-edit', value: c.title, size: Math.max(8, c.title.length + 2), onchange: async (e) => {
    const v = e.target.value.trim();
    if (!v) { e.target.value = c.title; return; }
    const r = await api(`/api/clips/${c.id}`, { method: 'PATCH', body: { title: v } }).catch(toastError);
    if (r) c.title = r.title;
  }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); e.stopPropagation(); } });

  fill(main,
    h('div', { class: 'row-head clip-head' }, backBtn(), h('div', { class: 'title-block' }, titleBox, metaLine), h('div', { class: 'spacer' }),
      favBtn,
      h('button', { class: 'btn', onclick: () => api(`/api/clips/${c.id}/reveal`, { method: 'POST' }).catch(toastError) }, ic('folder'), 'Show in folder'),
      h('button', { class: 'btn danger', onclick: async () => {
        if (!(await confirmBox('Delete this clip?', 'The file goes to the Recycle Bin.', 'Delete'))) return;
        await api(`/api/clips/${c.id}`, { method: 'DELETE' }).catch(toastError);
        await loadClips();
        location.hash = '#/';
      } }, ic('trash'), 'Delete')),
    h('div', { class: 'editor' },
      h('div', { class: 'card viewer' },
        player,
        h('div', { class: 'transport' }, playBtn, timeEl, loopBtn, hudBtn, h('div', { class: 'spacer' }),
          h('span', { class: 'faint' }, 'Preview speed'),
          select('1', [['0.25', '0.25×'], ['0.5', '0.5×'], ['1', '1×']], (v) => { video.playbackRate = Number(v); }),
          h('button', { class: 'btn icon', title: 'Full screen', onclick: () => player.requestFullscreen().catch(() => {}) }, ic('expand'))),
        timeline),
      h('div', { class: 'stack' },
        killsCard,
        hitsCard(c),
        h('div', { class: 'card' },
          h('div', { class: 'card-head' }, 'Export'),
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
          h('div', { class: 'field' }, h('div', { class: 'grow' }, h('span', { class: 'faint' }, 'Saved as a new clip; this one stays as it is.')), exportBtn),
          doneLine,
          progress))));
  syncTrim();
  drawCrop();

  const onKey = (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
    const frame = 1 / (c.fps || 60);
    if (e.key === ' ' || e.key === 'k') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); video.pause(); seek(video.currentTime - (e.shiftKey ? 1 : frame)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); video.pause(); seek(video.currentTime + (e.shiftKey ? 1 : frame)); }
    else if (e.key === 'i') { E.in = Math.min(video.currentTime, E.out - 0.3); syncTrim(); }
    else if (e.key === 'o') { E.out = Math.max(video.currentTime, E.in + 0.3); syncTrim(); }
    else if (e.key === 'Home') seek(E.in);
    else if (e.key === 'End') seek(E.out);
    else if (e.key === 'Escape') location.hash = '#/';
  };
  window.addEventListener('keydown', onKey);
  cleanup = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey);
    jobListeners.delete(showJob);
    video.pause();
    video.removeAttribute('src');
    video.load();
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

const jobListeners = new Set();

// ---------------------------------------------------------------- montage
function renderMontage() {
  const M = { format: 'original', resolution: 0, fade: true, maxSizeMB: 0, name: 'Montage', jobId: null };
  const items = S.montage.filter((it) => S.clips.some((c) => c.id === it.id));
  if (!items.length) { location.hash = '#/'; return; }
  const listEl = h('ul', { class: 'mlist' });
  const totalEl = h('span', { class: 'sub' });
  function draw() {
    listEl.replaceChildren(...items.map((it, i) => {
      const c = S.clips.find((x) => x.id === it.id);
      const t = thumbUrl(c);
      return h('li', null,
        h('span', { class: 'n' }, i + 1),
        t ? h('img', { src: t, alt: '' }) : h('img', { alt: '' }),
        h('div', { class: 'info' }, h('div', null, h('b', null, c.title)), h('div', { class: 'faint' }, clipMeta(c))),
        h('input', { type: 'text', class: 'timebox', value: fmtTime(it.in), title: 'Start', onchange: (e) => { const v = parseTime(e.target.value); if (Number.isFinite(v)) it.in = Math.min(Math.max(0, v), it.out - 0.3); draw(); } }),
        h('span', { class: 'faint' }, 'to'),
        h('input', { type: 'text', class: 'timebox', value: fmtTime(it.out), title: 'End', onchange: (e) => { const v = parseTime(e.target.value); if (Number.isFinite(v)) it.out = Math.max(Math.min(c.duration, v), it.in + 0.3); draw(); } }),
        h('button', { class: 'btn icon ghost', title: 'Move up', disabled: i === 0, onclick: () => { items.splice(i - 1, 0, items.splice(i, 1)[0]); draw(); } }, ic('up')),
        h('button', { class: 'btn icon ghost', title: 'Move down', disabled: i === items.length - 1, onclick: () => { items.splice(i + 1, 0, items.splice(i, 1)[0]); draw(); } }, ic('down')),
        h('button', { class: 'btn icon ghost', title: 'Remove', disabled: items.length < 2, onclick: () => { items.splice(i, 1); draw(); } }, ic('x')));
    }));
    const total = items.reduce((a, it) => a + (it.out - it.in), 0);
    totalEl.textContent = `${items.length} clips · ${fmtTime(total)}`;
  }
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
  cleanup = () => jobListeners.delete(showJob);
  fill(main,
    h('div', { class: 'row-head' }, backBtn()),
    h('div', { class: 'stack', style: { maxWidth: '980px' } },
    h('div', { class: 'card' }, h('div', { class: 'card-head' }, 'Montage', totalEl), listEl),
    h('div', { class: 'card rows' },
      h('div', { class: 'card-head' }, 'Output'),
      row('Format', 'Vertical and square keep the middle of the frame.', seg([['original', 'Original'], ['9:16', 'Vertical'], ['1:1', 'Square']], M.format, (v) => { M.format = v; })),
      row('Resolution', null, select('0', [['0', 'Source'], ['1080', '1080p'], ['720', '720p']], (v) => { M.resolution = Number(v); })),
      row('Fade between clips', null, toggle(M.fade, (v) => { M.fade = v; })),
      row('Size limit', null, select('0', [['0', 'None'], ['10', '10 MB (Discord)'], ['25', '25 MB'], ['50', '50 MB'], ['100', '100 MB']], (v) => { M.maxSizeMB = Number(v); })),
      row('Name', null, h('input', { type: 'text', value: M.name, style: { width: '260px' }, oninput: (e) => { M.name = e.target.value; } })),
      row(null, null, exportBtn),
      doneLine,
      progress)));
  draw();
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

function hotkeyButton(current) {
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
      saveSetting({ hotkey: v });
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

async function renderSettings() {
  cleanup = () => { settingsDraw = null; storageDraw = null; updateDraw = null; compatDraw = null; };
  if (!S.settings) S.settings = await api('/api/settings').catch(() => null);
  const s = S.settings;
  if (!s) return;
  const T = s.triggers;
  const trig = (key, label, hint, extra) => row(label, hint, extra || null, toggle(T[key], (v) => { T[key] = v; saveSetting({ triggers: { [key]: v } }); }));
  const set = (key) => (v) => { s[key] = v; saveSetting({ [key]: v }); };
  const card = (title, ...rows) => h('div', { class: 'card rows' }, h('div', { class: 'card-head' }, title), ...rows);
  fill(main, h('div', { class: 'row-head' }, h('span', { class: 'sub', id: 'saved-note' }, 'Changes are saved as you make them.')),
    h('div', { class: 'stack', style: { maxWidth: '880px' } },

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

    card('Updates', ...updateRows(s, set)),
  ));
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
    const recPairs = [
      ['State', { recording: 'Recording', starting: 'Starting', error: 'Error', off: 'Off' }[r.state] || r.state, r.state === 'error' ? 'bad' : r.state === 'recording' ? 'good' : null],
      r.error ? ['Last error', r.error, 'bad'] : null,
      ['Encoder', r.encoder || '-'],
      ['Video', r.width ? `${r.width}×${r.height} · ${r.fps} fps` : r.fps ? `${r.fps} fps` : '-'],
      ['Buffer', `${fmtDur(r.bufferedSec)} held`],
      ['Audio', r.audio.running ? (r.audio.streams.length ? r.audio.streams.map((x) => (x === 'sys' ? 'PC sound' : 'microphone')).join(' + ') : 'starting') : r.audio.error || 'off', r.audio.error ? 'warn' : null],
    ];
    const live = st.feed.lastEventAt && Date.now() - st.feed.lastEventAt < 120000;
    const feedPairs = [
      ['Overlay', st.overlayRunning ? 'Running' : 'Not running', st.overlayRunning ? 'good' : 'bad'],
      ['Game', st.gameRunning ? 'Running' : 'Not running'],
      ['Last event', st.feed.lastEventAt ? `${ago(st.feed.lastEventAt)} · ${st.feed.lastEventType}` : 'none yet', live ? null : 'faint'],
      ['Log file', st.feed.file ? st.feed.file.split(/[\\/]/).slice(-1)[0] : 'not found', st.feed.file ? 'mono' : 'warn'],
    ];
    const m = tr.match;
    const rd = tr.round;
    const me = tr.me;
    const matchPairs = m ? [
      ['Map', m.map || '-'],
      ['Mode', [m.type, m.mode].filter(Boolean).join(' · ')],
      ['Round', rd ? `${rd.no}${rd.ended ? (rd.won == null ? ' · ended' : rd.won ? ' · won' : ' · lost') : ''}` : '-'],
      ['Phase', tr.phase || '-'],
      me ? ['You', [me.operator, me.side, me.weapon].filter(Boolean).join(' · ') || '-'] : null,
      rd && !rd.ended && rd.matesAlive != null ? ['Alive', `${me && me.alive ? rd.matesAlive + 1 : rd.matesAlive} v ${rd.enemiesAlive}`] : null,
      rd ? ['This round', `${rd.kills} kill${rd.kills === 1 ? '' : 's'}${rd.headshots ? `, ${rd.headshots} headshot${rd.headshots > 1 ? 's' : ''}` : ''}${rd.clutch ? `, clutch 1v${rd.clutch.vs}` : ''}`] : null,
    ] : [['Match', 'Not in a match']];
    const log = h('div', { class: 'card' }, h('div', { class: 'card-head' }, 'Activity'),
      h('div', { class: 'log' }, st.activity.slice().reverse().map((a) => h('div', null, h('span', { class: 't' }, new Date(a.t).toLocaleTimeString()), h('span', { class: `${a.kind}-e` }, a.text)))));
    fill(page,
      statusBanner(),
      h('div', { class: 'row-head' }, h('span', { class: 'sub' }, `${st.session.clips} clip${st.session.clips === 1 ? '' : 's'} saved since the app started`), h('div', { class: 'spacer' }),
        h('button', { class: 'btn', disabled: r.state !== 'recording', onclick: () => api('/api/clip-now', { method: 'POST' }).then((x) => !x.ok && toast(x.error)).catch(toastError) }, ic('bookmark'), `Clip last ${st.manualSeconds} s`),
        recording
          ? h('button', { class: 'btn', onclick: () => api('/api/recorder', { method: 'POST', body: { action: 'stop' } }).then(applyState).catch(toastError) }, ic('stop'), 'Stop recording')
          : h('button', { class: 'btn primary', onclick: () => api('/api/recorder', { method: 'POST', body: { action: 'start' } }).then(applyState).catch(toastError) }, ic('dot'), 'Start recording')),
      h('div', { class: 'live' },
        h('div', { class: 'stack' }, kv('Recorder', recPairs), kv('stats.cc overlay', feedPairs)),
        h('div', { class: 'stack' }, kv('Match', matchPairs), log)),
    );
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
