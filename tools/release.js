// Publishes a Siege Clips version on GitHub, where installed copies look for updates.
//
//   npm run release -- --notes-file=release-notes.md      build, sign, publish v<package.json version>
//   npm run release -- --no-build ...                     use the installer already in dist/
//   npm run release -- --dry-run ...                      show what would happen, change nothing
//
// What it does: builds dist/Siege-Clips-Setup-<version>.exe, writes update.json (the version, file
// name, size and SHA-256, signed with the release key, see tools/sign.js), then makes the GitHub
// release v<version> with both files. The release is only made public once both are uploaded, so
// installed copies never see half a release.
//
// Needs: the release key; the source committed and pushed (the release points at that commit);
// a GitHub sign-in: GH_TOKEN or GITHUB_TOKEN, or the one Git already uses for github.com (Git
// Credential Manager). The token is never printed.
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { seal, openSigned } = require('../src/trust');
const { loadKey } = require('./sign');
const { badInfo } = require('../src/updater');

const ROOT = path.join(__dirname, '..');
const pkg = require(path.join(ROOT, 'package.json'));
const repoUrl = (pkg.repository && pkg.repository.url) || '';
const m = /github\.com[/:]([^/]+)\/([^/.]+)/.exec(repoUrl);
if (!m) fail('package.json has no GitHub repository.');
const [, OWNER, REPO] = m;
const version = pkg.version;
const tag = `v${version}`;
const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const arg = (k) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const DRY = has('--dry-run');
const FILE = `Siege-Clips-Setup-${version}.exe`;
const INSTALLER = path.join(ROOT, 'dist', FILE);
const FEED = path.join(ROOT, 'dist', 'update.json');

function fail(msg) { console.error(`\n${msg}`); process.exit(1); }
const log = (msg) => console.log(msg);
const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });

let TOKEN = '';
function token() {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  // The github.com sign-in Git already has, without ever showing a sign-in window.
  const r = spawnSync('git', ['credential', 'fill'], {
    input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
  });
  const t = /^password=(.+)$/m.exec(r.stdout || '');
  return t ? t[1].trim() : '';
}

function request(method, url, { body, file, contentType } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const h = {
      'User-Agent': 'siege-clips-release', Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
      Authorization: `Bearer ${TOKEN}`,
    };
    let data = null;
    if (body !== undefined) { data = Buffer.from(JSON.stringify(body)); h['Content-Type'] = 'application/json'; h['Content-Length'] = data.length; }
    if (file) { h['Content-Type'] = contentType || 'application/octet-stream'; h['Content-Length'] = fs.statSync(file).size; }
    const req = https.request({ method, hostname: u.hostname, path: u.pathname + u.search, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
        resolve({ status: res.statusCode, json, text });
      });
    });
    req.on('error', reject);
    // A connection with no traffic for 2 minutes is treated as dropped (slow links can stall).
    req.setTimeout(120000, () => req.destroy(new Error('no traffic for 2 minutes')));
    if (data) req.end(data);
    else if (file) {
      const size = fs.statSync(file).size;
      let sent = 0;
      let shown = 0;
      const rs = fs.createReadStream(file);
      req.on('error', () => rs.destroy());
      rs.on('data', (c) => {
        sent += c.length;
        const pct = Math.floor((sent / size) * 100);
        if (pct >= shown + 10) { shown = pct; process.stdout.write(` ${pct}%`); }
      });
      rs.on('end', () => process.stdout.write('\n'));
      rs.pipe(req);
    } else req.end();
  });
}

// Uploads one file to the draft release, trying again when the upload drops (a slow or flaky
// connection can stall long enough for GitHub to give up). Returns null, or why it failed.
async function upload(api, relId, uploadBase, file, type) {
  const name = path.basename(file);
  let last = '';
  for (let attempt = 1; attempt <= 4; attempt++) {
    process.stdout.write(`Uploading ${name}${attempt > 1 ? ` (try ${attempt} of 4)` : ''}`);
    let up;
    try { up = await request('POST', `${uploadBase}?name=${encodeURIComponent(name)}`, { file, contentType: type }); }
    catch (e) { up = { status: 0, text: e.message }; }
    if (up.status === 201) return null;
    last = `${up.status || 'connection lost'}: ${String(up.text).slice(0, 160)}`;
    process.stdout.write(`\n  dropped (${last})\n`);
    // A dropped upload can leave a half file under the same name: remove it before trying again.
    try {
      const assets = await request('GET', `${api}/releases/${relId}/assets?per_page=100`);
      for (const a of assets.json || []) if (a.name === name) await request('DELETE', `${api}/releases/assets/${a.id}`);
    } catch { /* the next try reports it */ }
    await new Promise((res) => setTimeout(res, 5000 * attempt));
  }
  return last;
}

// GET with redirects, no sign-in: what an installed copy sees.
function fetchPublic(url, hops = 5) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'siege-clips-release' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops > 0) {
        res.resume();
        resolve(fetchPublic(new URL(res.headers.location, url).href, hops - 1));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString() }));
    }).on('error', reject);
  });
}

function sha256(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(1 << 20);
  let n;
  while ((n = fs.readSync(fd, buf, 0, buf.length)) > 0) h.update(buf.subarray(0, n));
  fs.closeSync(fd);
  return h.digest('hex');
}

const FOOTER = [
  '',
  '---',
  `**New here?** Download \`${FILE}\` below and run it. Windows may show "Windows protected your PC" because the installer is not code-signed: click **More info**, then **Run anyway**. You need [stats.cc](https://stats.cc) installed.`,
  '',
  '**Already have Siege Clips?** It updates itself (Settings > Updates).',
  '',
  'Siege Clips is a fan-made add-on. It is not made by or affiliated with stats.cc, overlayed or Ubisoft.',
].join('\n');

(async () => {
  const notesFile = arg('notes-file');
  const notes = notesFile ? fs.readFileSync(path.resolve(notesFile), 'utf8').trim() : '';
  if (!notes) fail('Give the notes for this version: --notes-file=<file> (a few plain lines on what changed).');
  const key = loadKey();

  // The release points at the pushed commit, so its source matches the installer.
  if (git('status', '--porcelain').stdout.trim()) fail('There are uncommitted changes. Commit and push them first.');
  const head = git('rev-parse', 'HEAD').stdout.trim();
  git('fetch', '--quiet', 'origin');
  const pushed = git('branch', '-r', '--contains', head).stdout.trim();
  if (!pushed) fail(`Commit ${head.slice(0, 7)} is not pushed. Run: git push`);

  if (!has('--no-build')) {
    if (DRY) log('Would build the installer (node tools/build-installer.js)');
    else {
      const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'build-installer.js')], { cwd: ROOT, stdio: 'inherit' });
      if (r.status !== 0) fail('The build failed.');
    }
  }
  if (!fs.existsSync(INSTALLER)) fail(`No ${path.relative(ROOT, INSTALLER)}. Build it first (npm run installer).`);

  const size = fs.statSync(INSTALLER).size;
  const info = { version, file: FILE, size, sha256: sha256(INSTALLER), date: new Date().toISOString(), notes: notes.slice(0, 2000) };
  const bad = badInfo(info);
  if (bad) fail(`update.json would not be valid: ${bad}`);
  const signed = seal(info, key);
  openSigned(JSON.stringify(signed)); // opens with the key built into the app
  fs.writeFileSync(FEED, `${JSON.stringify(signed, null, 2)}\n`);
  log(`${FILE}  ${(size / 1048576).toFixed(1)} MB  sha256 ${info.sha256.slice(0, 16)}...`);
  log(`update.json signed for ${version}`);

  if (DRY) { log(`\nDry run: would publish ${tag} on ${OWNER}/${REPO} at ${head.slice(0, 7)} with ${FILE} and update.json.`); return; }

  TOKEN = token();
  if (!TOKEN) fail('No GitHub sign-in found. Sign in to GitHub in Git once (git push asks), or set GH_TOKEN.');
  const api = `https://api.github.com/repos/${OWNER}/${REPO}`;
  const existing = await request('GET', `${api}/releases/tags/${tag}`);
  if (existing.status === 200) fail(`${tag} is already released: ${existing.json.html_url}. Raise the version in package.json for a new one.`);

  log(`Making release ${tag} (hidden until its files are up)`);
  const rel = await request('POST', `${api}/releases`, {
    body: { tag_name: tag, target_commitish: head, name: `Siege Clips ${version}`, body: notes + '\n' + FOOTER, draft: true, prerelease: false },
  });
  if (rel.status !== 201) fail(`Could not make the release: ${rel.status} ${rel.text.slice(0, 300)}`);
  const uploadBase = rel.json.upload_url.replace(/\{.*\}$/, '');
  for (const [file, type] of [[INSTALLER, 'application/vnd.microsoft.portable-executable'], [FEED, 'application/json']]) {
    const why = await upload(api, rel.json.id, uploadBase, file, type);
    if (why) {
      await request('DELETE', `${api}/releases/${rel.json.id}`);
      fail(`Upload of ${path.basename(file)} failed 4 times (${why}). The unfinished release was removed; run this again.`);
    }
  }
  const pub = await request('PATCH', `${api}/releases/${rel.json.id}`, { body: { draft: false, make_latest: 'true' } });
  if (pub.status !== 200) fail(`Uploaded, but could not publish: ${pub.status} ${pub.text.slice(0, 200)}. Publish it on GitHub by hand.`);
  log(`Published: ${pub.json.html_url}`);

  // What installed copies will read.
  for (let i = 0; i < 6; i++) {
    const r = await fetchPublic(`https://github.com/${OWNER}/${REPO}/releases/latest/download/update.json`);
    if (r.status === 200) {
      try {
        const seen = openSigned(r.text);
        if (seen.version === version) { log(`Installed copies now see ${version}.`); return; }
      } catch { /* not yet */ }
    }
    await new Promise((res) => setTimeout(res, 5000));
  }
  log('Published, but the update notice is not showing as the latest yet. Check the release page.');
})().catch((e) => fail(e.stack || e.message));
