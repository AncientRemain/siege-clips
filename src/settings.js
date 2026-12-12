'use strict';
const os = require('os');
const path = require('path');
const { readJson, writeJsonAtomic } = require('./util');

function defaults() {
  return {
    clipsDir: path.join(os.homedir(), 'Videos', 'Siege Clips'),
    bufferDir: path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'Siege Clips', 'buffer'),

    // What makes a clip
    triggers: {
      kill: true, headshot: true, multikill: true, ace: true, clutch: true, objective: false, death: false,
      melee: true, gadget: true, weapons: false, longshot: false, opening: false, named: false,
    },
    multikillMin: 2,
    weaponList: [], // weapons and gadgets for the weapons trigger
    names: [], // players for the named trigger
    namedBy: 'anyone', // anyone | me
    longshotMin: 30, // metres
    clutchMin: 1,
    skipAiMatches: false,
    preRoll: 8,
    postRoll: 3,
    mergeGap: 8,

    // Recording
    recordWhen: 'game', // game | always | manual
    bufferMinutes: 8,
    fps: 60,
    height: 0, // 0 = screen resolution
    quality: 'high',
    outputQuality: 'high',
    encoder: 'auto',
    monitor: 0,
    drawMouse: false,
    recordMic: false,
    gameVolume: 1,
    micVolume: 1,

    // Storage
    storageLimitGB: 0, // 0 = no limit; above it the oldest clips (never favorites) are deleted

    // App
    hotkey: 'F9',
    openHotkey: 'F10', // opens the Clips page (stats.cc's in-game overlay is drawn inside the game, so no button can go there)
    manualSeconds: 30,
    notify: true,
    launchAtLogin: false,
    startHidden: false,
    statsccTab: true, // the Clips tab drawn over the stats.cc window
    statsccAdBlock: true, // stats.cc started with its ad servers blocked
    updates: 'auto', // auto: install when Siege is closed | ask | off (Settings > Updates)
    overlayLogDir: '',
    ffmpegPath: '',
    ffprobePath: '',
  };
}

const NUMBER_RANGES = {
  multikillMin: [2, 5], clutchMin: [1, 5], preRoll: [1, 30], postRoll: [0, 15], mergeGap: [0, 30],
  bufferMinutes: [2, 30], fps: [30, 120], height: [0, 2160], monitor: [0, 7], gameVolume: [0, 2], micVolume: [0, 2],
  manualSeconds: [5, 120], longshotMin: [10, 100], storageLimitGB: [0, 100000],
};
const ENUMS = {
  recordWhen: ['game', 'always', 'manual'],
  updates: ['auto', 'ask', 'off'],
  quality: ['high', 'balanced', 'small'],
  outputQuality: ['high', 'balanced', 'small'],
  encoder: ['auto', 'h264_nvenc', 'hevc_nvenc', 'h264_amf', 'h264_qsv', 'libx264'],
  namedBy: ['anyone', 'me'],
};
const LISTS = { weaponList: 60, names: 30 }; // lists of names, at most this many

// Keeps only known keys with sane values.
function clean(input, base) {
  const out = { ...base };
  for (const [k, v] of Object.entries(input || {})) {
    if (!(k in base)) continue;
    if (k === 'triggers') {
      out.triggers = { ...base.triggers };
      for (const t of Object.keys(base.triggers)) if (v && t in v) out.triggers[t] = !!v[t];
    } else if (k in NUMBER_RANGES) {
      const n = Number(v);
      if (Number.isFinite(n)) out[k] = Math.min(NUMBER_RANGES[k][1], Math.max(NUMBER_RANGES[k][0], n));
    } else if (k in ENUMS) {
      if (ENUMS[k].includes(v)) out[k] = v;
    } else if (k in LISTS) {
      if (Array.isArray(v)) out[k] = [...new Set(v.map((x) => String(x).trim().slice(0, 60)).filter(Boolean))].slice(0, LISTS[k]);
    } else if (typeof base[k] === 'boolean') {
      out[k] = !!v;
    } else if (typeof base[k] === 'string') {
      out[k] = String(v).slice(0, 500);
    }
  }
  return out;
}

class Settings {
  constructor(file) {
    this.file = file;
    this.data = clean(readJson(file, {}), defaults());
  }

  get() { return this.data; }

  update(patch) {
    const before = this.data;
    this.data = clean({ ...before, ...patch, triggers: { ...before.triggers, ...(patch.triggers || {}) } }, defaults());
    writeJsonAtomic(this.file, this.data);
    return { before, after: this.data };
  }
}

module.exports = { Settings, defaults };
