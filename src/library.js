'use strict';
// The clip library: one JSON index next to the clips (<clips folder>\.library\library.json),
// thumbnails in .library\thumbs. Moving the clips folder keeps everything together.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { ensureDir, writeJsonAtomic, readJson } = require('./util');

class Library extends EventEmitter {
  constructor(dir) {
    super();
    this.setDir(dir);
  }

  setDir(dir) {
    this.dir = dir;
    ensureDir(dir);
    ensureDir(this.thumbDir);
    const data = readJson(this.indexFile, null);
    this.clips = data && Array.isArray(data.clips) ? data.clips : [];
    // Files deleted outside the app drop out of the list.
    const before = this.clips.length;
    this.clips = this.clips.filter((c) => c.file && fs.existsSync(c.file));
    if (this.clips.length !== before) this.save();
    this.emit('reset');
  }

  get metaDir() { return path.join(this.dir, '.library'); }
  get thumbDir() { return path.join(this.metaDir, 'thumbs'); }
  get indexFile() { return path.join(this.metaDir, 'library.json'); }

  newId() {
    return `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
  }

  thumbPath(id) { return path.join(this.thumbDir, `${id}.jpg`); }

  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try { writeJsonAtomic(this.indexFile, { version: 1, clips: this.clips }); } catch (e) { this.emit('error', e); }
    }, 200);
  }

  flush() {
    clearTimeout(this.saveTimer);
    try { writeJsonAtomic(this.indexFile, { version: 1, clips: this.clips }); } catch {}
  }

  list() {
    return this.clips.slice().sort((a, b) => b.createdAt - a.createdAt);
  }

  get(id) {
    return this.clips.find((c) => c.id === id) || null;
  }

  add(rec) {
    this.clips.push(rec);
    this.save();
    this.emit('added', rec);
    return rec;
  }

  update(id, patch) {
    const c = this.get(id);
    if (!c) return null;
    const allowed = ['title', 'favorite', 'note'];
    for (const k of allowed) if (k in patch) c[k] = patch[k];
    this.save();
    this.emit('updated', c);
    return c;
  }

  // Hit details found later for clips saved without them (see backfill.js). One event for all.
  amendAll(patches) {
    let n = 0;
    for (const { id, ...patch } of patches) {
      const c = this.get(id);
      if (!c) continue;
      for (const k of ['hits', 'kills', 'players', 'deaths', 'hitsChecked', 'hitsV', 'hitsLook']) if (k in patch) c[k] = patch[k];
      if (patch.round && typeof patch.round === 'object') c.round = { ...(c.round || {}), ...patch.round };
      n++;
    }
    if (!n) return 0;
    this.save();
    this.emit('updated', null);
    return n;
  }

  // Space the clips take on disk (their video files; thumbnails are a few KB each).
  usage() {
    let bytes = 0;
    for (const c of this.clips) bytes += c.size || 0;
    return { bytes, count: this.clips.length };
  }

  // The oldest clips to delete so the clips fit in maxBytes. Favorites and the ids in `keep` (the
  // clip just saved) are never picked, so the total can stay above the limit when only they are left.
  overLimit(maxBytes, keep = new Set()) {
    if (!(maxBytes > 0)) return [];
    let total = this.usage().bytes;
    const out = [];
    for (const c of this.clips.slice().sort((a, b) => a.createdAt - b.createdAt)) {
      if (total <= maxBytes) break;
      if (c.favorite || keep.has(c.id)) continue;
      out.push(c);
      total -= c.size || 0;
    }
    return out;
  }

  // `trash` moves a file to the Recycle Bin (Electron's shell.trashItem); falls back to deleting.
  async remove(id, trash) {
    const c = this.get(id);
    if (!c) return false;
    for (const f of [c.file, c.thumb]) {
      if (!f || !fs.existsSync(f)) continue;
      try {
        if (trash) await trash(f);
        else fs.rmSync(f, { force: true });
      } catch {
        try { fs.rmSync(f, { force: true }); } catch {}
      }
    }
    this.clips = this.clips.filter((x) => x.id !== id);
    this.save();
    this.emit('removed', id);
    return true;
  }
}

module.exports = { Library };
