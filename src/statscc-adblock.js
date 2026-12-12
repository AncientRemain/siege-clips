'use strict';
// Blocks stats.cc's ads, in stats.cc only.
//
// stats.cc's pages come from its website, and that page runs an ad auction: Google, Amazon, Prebid
// and about two hundred more ad and tracking services. stats.cc is built on Chromium, which takes a
// --host-resolver-rules switch: the server names it lists then fail to resolve inside that app only,
// like a hosts-file entry no other program sees. So stats.cc is started with its ad servers listed
// there. Nothing in stats.cc's files changes and nothing touches the game.
//
// stats.cc refuses some switches (devtools, remote debugging, extensions, proxies, sandbox changes)
// and closes when started with one. This one is not among them. If a later stats.cc closes on it
// anyway, or its page reports that its ad loader failed (it then stays blank), the block stands
// down: stats.cc is started normally and that stats.cc version is left alone.
//
// A stats.cc that opens without the block (its own shortcut, its updater) is restarted with it
// straight away, with its own start arguments. One that has been open for a while is left alone
// until the user restarts it from Settings.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { run, readJson, writeJsonAtomic } = require('./util');

const MARK = 'siege-clips-adblock.invalid'; // the first rule; shows a stats.cc was started by us
const YOUNG_MS = 20000; // a stats.cc opened this recently is restarted without asking
const REFUSED_MS = 6000; // our stats.cc closing by itself this soon means it refused the switch
const PAGE_WATCH_MS = 60000; // how long stats.cc's page log is watched after a start with the block
const PAGE_FAILED = 'Failed to load ads script'; // stats.cc's page log when its ad loader cannot load
const PAGE_OK = 'Ads script loaded successfully';

// Ad and ad-tracking services stats.cc's page used (seen 2026-12-11); all their servers.
// Not htlbid.com: stats.cc's page stops loading (stays blank) when its ad loader script from there
// fails, so that script is let through and the ad servers it calls are blocked instead.
const AD_DOMAINS = [
  '1rx.io', '2mdn.net', '33across.com', '360yield.com', '3lift.com', '4dex.io', 'a-mo.net', 'a-mx.com',
  'a47b.com', 'activemetering.com', 'acuityplatform.com', 'ad-score.com', 'ad-stir.com', 'adentifi.com',
  'adform.net', 'adingo.jp', 'adition.com', 'aditude.cloud', 'aditude.io', 'adkit-advertising.amazon',
  'admanmedia.com', 'admixer.net', 'adnxs.com', 'adroll.com', 'ads-tinyorbit.com', 'adsafeprotected.com',
  'adsrvr.org', 'adtrafficquality.google', 'adventori.com', 'agkn.com', 'alcmpn.com', 'amazon-adsystem.com',
  'amspbs.com', 'amx1.net', 'amxrtb.com', 'aniview.com', 'anyrtb.com', 'apester.com', 'assemblyexchange.com',
  'attainplatform.io', 'audrte.com', 'avads.net', 'axonix.com', 'balance-x.com', 'betweendigital.com',
  'bfmio.com', 'bidr.io', 'bidswitch.net', 'blismedia.com', 'bluecava.com', 'brand-display.com',
  'bttrack.com', 'bulkanyon.bid', 'casalemedia.com', 'celtra.com', 'celtra.io', 'cgkthn.com',
  'chumbacasino.com', 'clickagy.com', 'company-target.com', 'connatix.com', 'connextra.com',
  'contextweb.com', 'cootlogix.com', 'cpmstar.com', 'creativecdn.com', 'criteo.com', 'criteo.net',
  'crwdcntrl.net', 'datafyhq.com', 'deepintent.com', 'demdex.net', 'digbearings.com', 'digitaleast.mobi',
  'dmxleo.com', 'dotomi.com', 'doubleclick.net', 'doubleverify.com', 'dv.tech', 'eqads.com', 'eskimi.com',
  'eu-1-id5-sync.com', 'everesttech.net', 'ex.co', 'exelator.com', 'flashtalking.com', 'ftstatic.com',
  'geoedge.be', 'getpublica.com', 'googlesyndication.com', 'googletagservices.com', 'gosokal.com',
  'gumgum.com', 'ib-ibi.com', 'id5-sync.com', 'id5-tech.io', 'imrworldwide.com',
  'imtwjwoasak.com', 'indexww.com', 'infolinks.com', 'ingage.tech', 'inmobi-choice.io', 'inmobi.com',
  'inmobicdn.net', 'innovid.com', 'intentiq.com', 'ispot.tv', 'jivox.com', 'js7k.com', 'jwpcdn.com',
  'jwplayer.com', 'jwpltx.com', 'kargo.com', 'kervinteractive.com', 'krushmedia.com', 'kueezrtb.com',
  'ladsp.com', 'lijit.com', 'link1data.com', 'linksynergy.com', 'loopme.me', 'marphezis.com', 'media.net',
  'media6degrees.com', 'mediagotechnology.com', 'mediarithmics.com', 'mfadsrvr.com',
  'minutemedia-prebid.com', 'missena.io', 'ml314.com', 'moloco.com', 'mookie1.com', 'mountain.com',
  'nextmillmedia.com', 'nexverse.ai', 'nexx360.io', 'ninthdecimal.com', 'omnycontent.com', 'oneadtag.com',
  'onelink.me', 'onetag-sys.com', 'open-adsyield.com', 'openwebmp.com', 'openx.net', 'optidigital.com',
  'ortb.net', 'pippio.com', 'plusoneads.com', 'polarcdn-engine.com', 'polarcdn-pentos.com',
  'polarcdn-terrax.com', 'polarcdn.com', 'postrelease.com', 'presage.io', 'pro-market.net',
  'programmaticx.ai', 'pubmatic.com', 'quantcount.com', 'quantserve.com', 'radius.video', 'rakuten.com',
  'researchnow.com', 'rezync.com', 'rfihub.net', 'richaudience.com', 'rkdms.com', 'rlcdn.com', 'rqtrk.eu',
  'rtactivate.com', 'rtb-oveeo.com', 'rtbwise.com', 'rubiconproject.com', 'samplicio.us',
  'scorecardresearch.com', 'script.ac', 'seadform.net', 'securedvisit.com', 'seedtag.com', 'semasio.net',
  'serverbid.com', 'sharethis.com', 'sharethrough.com', 'sintomix.com', 'sitescout.com', 'smaato.net',
  'smadex.com', 'smartadserver.com', 'smartclip.net', 'smartytouch.co', 'smilewanted.com', 'sonobi.com',
  'sparteo.com', 'sportradarserving.com', 'springserve.com', 'sundaysky.com', 'survata.com', 't13.io',
  'taboola.com', 'tapad.com', 'tdbtrk.com', 'teads.tv', 'technoratimedia.com', 'the-ozone-project.com',
  'thisisdax.com', 'thrtle.com', 'tq-tungsten.com', 'tremorhub.com', 'tribalfusion.com', 'tritondigital.com',
  'truoptik.com', 'trustarc.com', 'truste.com', 'trustedstack.com', 'turn.com', 'tynt.com', 'undertone.com',
  'unrulymedia.com', 'vidazoo.com', 'videoamp.com', 'w55c.net', 'weborama.fr', 'xpln.tech',
  'y-medialink.com', 'yellowblue.io', 'yieldmo.com', 'ymmobi.com',
];

// Single ad servers of companies whose other servers are left alone.
const AD_HOSTS = [
  'adsappsvideostorage-h7bcb3c3cdg4c8gd.b02.azurefd.net', 'adsdk.bing.net', 'c.bing.com',
  'edgecast-vod.yimg.com', 'fcmatch.google.com', 'fcmatch.youtube.com', 'images-na.ssl-images-amazon.com',
  'imasdk.googleapis.com', 'm.media-amazon.com', 'pixel.spotify.com', 'px.ads.linkedin.com', 's.yimg.com',
  'ssp.disqus.com', 't.wayfair.com', 'www.temu.com',
  '*.analytics.yahoo.com', '*.pubgw.yahoo.com', '*.ybp.yahoo.com',
];

// extra: fixes from GitHub (src/compat.js): {adDomains: more ad domains, allowDomains: ones to let through}.
function resolverRules(extra = {}) {
  const allow = new Set((extra.allowDomains || []).map((d) => String(d).toLowerCase()));
  const domains = [...new Set([...AD_DOMAINS, ...(extra.adDomains || []).map((d) => String(d).toLowerCase())])].filter((d) => !allow.has(d));
  const rules = [`MAP ${MARK} ~NOTFOUND`];
  for (const d of domains) {
    if (d.startsWith('*.')) rules.push(`MAP ${d} ~NOTFOUND`);
    else rules.push(`MAP *.${d} ~NOTFOUND`, `MAP ${d} ~NOTFOUND`);
  }
  for (const h of AD_HOSTS) if (!allow.has(h)) rules.push(`MAP ${h} ~NOTFOUND`);
  return rules.join(',');
}

function blockSwitch(extra) { return `--host-resolver-rules=${resolverRules(extra)}`; }

// Was stats.cc started with the block? args: its start arguments.
function isBlocked(args) { return Array.isArray(args) && args.some((a) => String(a).includes(MARK)); }

// stats.cc's own start arguments, to start it again with: without resolver rules (ours or older ones).
function ownArgs(args) { return (args || []).map(String).filter((a) => !/^--host-resolver-rules(=|$)/i.test(a)); }

// stats.cc must not inherit Siege Clips' own Electron, Chromium or Node settings (such as the
// crash reporter's pipe).
function cleanEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) if (!/^(ELECTRON_|CHROME_|NODE_|SIEGE_DOCK_)/i.test(k)) out[k] = v;
  return out;
}

// One stats.cc version: its exe and when that was last replaced (an update).
function exeKey(exe) {
  try { return `${exe}|${Math.round(fs.statSync(exe).mtimeMs)}`; } catch { return null; }
}

function exists(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

async function waitGone(pid, ms) {
  const end = Date.now() + ms;
  while (exists(pid)) {
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 150));
  }
  return true;
}

// The end of a file from byte `from` (at most the last 256 KB of it).
function readFrom(file, from, to) {
  const start = Math.max(from, to - 262144);
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(to - start);
    const n = fs.readSync(fd, buf, 0, buf.length, start);
    return buf.toString('utf8', 0, n);
  } finally {
    fs.closeSync(fd);
  }
}

class AdBlock extends EventEmitter {
  // stateFile: where a stats.cc version that does not work with the block is remembered.
  // logsDir(): stats.cc's overlay log folder, where its page log is (browser-windows-<date>.log).
  // spawnImpl, killImpl: replaced in tests.
  // extraRules(): fixes from GitHub for the block list (see resolverRules).
  constructor({ log, stateFile, logsDir, spawnImpl, killImpl, extraRules } = {}) {
    super();
    this.extraRules = extraRules || (() => ({}));
    this.log = log || (() => {});
    this.stateFile = stateFile || null;
    this.logsDir = logsDir || (() => null);
    this.spawnImpl = spawnImpl || spawn;
    this.killImpl = killImpl || (async (pid) => {
      await run('taskkill', ['/PID', String(pid), '/T', '/F'], { timeoutMs: 10000 }).catch(() => {});
      return waitGone(pid, 8000);
    });
    this.enabled = false;
    this.main = null; // the running stats.cc: {pid, path, args, blocked}
    this.exe = null; // the last stats.cc exe seen
    this.busy = false;
    // The stats.cc version (exeKey) that did not work with the block; 'unknown' when its exe could
    // not be read, which holds until the user tries again.
    this.refusedFor = (this.stateFile && readJson(this.stateFile, {}).refusedFor) || null;
  }

  // now: the user just changed the setting, so a running stats.cc is restarted to match it.
  setEnabled(on, { now = false } = {}) {
    on = !!on;
    if (on === this.enabled) return;
    this.enabled = on;
    const m = this.main;
    if (now && on) {
      this.setRefused(null);
      if (m && !m.blocked) this.restart(m, true, 'the setting was turned on');
    } else if (now && !on && m && m.blocked) {
      this.restart(m, false, 'the setting was turned off');
    }
    this.emit('status');
  }

  // From the helper: stats.cc's main process. ageMs: how long ago it started.
  onProc(m) {
    const args = Array.isArray(m.args) ? m.args.map(String) : [];
    const main = { pid: Number(m.pid), path: m.path || null, args, blocked: isBlocked(args) };
    this.main = main;
    if (main.path) this.exe = main.path;
    const age = Number(m.ageMs);
    if (this.enabled && !main.blocked && main.path && age >= 0 && age <= YOUNG_MS && !this.refused()) {
      this.restart(main, true, 'it opened with its ads');
    }
    this.emit('status');
  }

  // pid null: the helper stopped, so nothing is known.
  onExit(pid) {
    if (this.main && (pid == null || this.main.pid === pid)) this.main = null;
    this.emit('status');
  }

  // This stats.cc version did not work with the block.
  refused() {
    const r = this.refusedFor;
    return r === 'unknown' || !!(r && this.exe && r === exeKey(this.exe));
  }

  setRefused(key) {
    if (key === this.refusedFor) return;
    this.refusedFor = key;
    if (this.stateFile) {
      try { writeJsonAtomic(this.stateFile, { refusedFor: key }); } catch {}
    }
  }

  status() {
    const m = this.main;
    return { enabled: this.enabled, running: !!m, blocked: !!(m && m.blocked), refused: this.refused(), busy: this.busy };
  }

  // The Restart button in Settings: start the running stats.cc again, with the block.
  restartNow() {
    const m = this.main;
    if (!m || m.blocked || this.busy || !this.enabled) return false;
    this.setRefused(null);
    this.restart(m, true, 'restart from Settings');
    return true;
  }

  async restart(m, blocked, why) {
    if (!m || !m.path || this.busy) return false;
    this.busy = true;
    this.emit('status');
    try {
      this.log('info', blocked ? `Restarting stats.cc without its ads (${why})` : `Restarting stats.cc with its ads (${why})`);
      if (!(await this.killImpl(m.pid))) {
        this.log('warn', 'stats.cc did not close, so it was left as it was');
        return false;
      }
      if (this.main === m) this.main = null;
      this.launch(m.path, ownArgs(m.args), blocked);
      return true;
    } finally {
      this.busy = false;
      this.emit('status');
    }
  }

  launch(exe, args, blocked) {
    let child;
    try {
      child = this.spawnImpl(exe, blocked ? [...args, blockSwitch(this.extraRules())] : args, { cwd: path.dirname(exe), detached: true, stdio: 'ignore', env: cleanEnv() });
    } catch (e) {
      this.log('warn', `Could not start stats.cc: ${e.message}`);
      return null;
    }
    child.on('error', (e) => this.log('warn', `Could not start stats.cc: ${e.message}`));
    if (blocked) {
      const at = Date.now();
      let settled = false;
      const fail = (why, pid) => {
        if (settled) return;
        settled = true;
        stopWatch();
        this.standDown(exe, args, why, pid);
      };
      const stopWatch = this.watchPage(() => fail('its page did not load', child.pid));
      child.on('exit', (code) => {
        if (Date.now() - at <= REFUSED_MS) fail(`it closed straight away, exit code ${code}`, null);
        else { settled = true; stopWatch(); }
      });
    }
    if (child.unref) child.unref();
    return child;
  }

  // stats.cc does not work with the block: start it normally and leave this version of it alone.
  async standDown(exe, args, why, pid) {
    this.setRefused(exeKey(exe) || 'unknown');
    this.log('warn', `stats.cc did not work with its ads blocked (${why}), so it was started normally`);
    if (pid && !(await this.killImpl(pid))) return;
    this.launch(exe, args, false);
    this.emit('status');
  }

  // Reads what stats.cc's page logs after a start with the block. Calls onFail when it reports that
  // its ad loader script failed. Returns a function that stops the watching.
  watchPage(onFail) {
    const dir = this.logsDir();
    if (!dir) return () => {};
    const logs = () => {
      try { return fs.readdirSync(dir).filter((f) => /^browser-windows-.*\.log$/i.test(f)); } catch { return []; }
    };
    const sizes = new Map();
    for (const f of logs()) {
      try { sizes.set(f, fs.statSync(path.join(dir, f)).size); } catch {}
    }
    const end = Date.now() + PAGE_WATCH_MS;
    const timer = setInterval(() => {
      let text = '';
      for (const f of logs()) {
        const full = path.join(dir, f);
        let size;
        try { size = fs.statSync(full).size; } catch { continue; }
        const from = sizes.has(f) ? sizes.get(f) : 0;
        if (size <= from) continue;
        sizes.set(f, size);
        try { text += readFrom(full, from, size); } catch {}
      }
      if (text.includes(PAGE_FAILED)) { clearInterval(timer); onFail(); }
      else if (text.includes(PAGE_OK) || Date.now() > end) clearInterval(timer);
    }, 1000);
    if (timer.unref) timer.unref();
    return () => clearInterval(timer);
  }
}

module.exports = {
  AdBlock, resolverRules, blockSwitch, isBlocked, ownArgs, cleanEnv, exeKey,
  MARK, AD_DOMAINS, AD_HOSTS, YOUNG_MS, REFUSED_MS, PAGE_FAILED, PAGE_OK,
};
