// The Siege Clips release key: signs update notices (tools/release.js) and stats.cc fixes
// (compat/compat.json). Installed copies only accept files signed with it.
//
//   node tools/sign.js --make-key    make the key (once; refuses to replace one)
//   node tools/sign.js compat        sign compat/rules.json into compat/compat.json
//
// The key file is private: it lives outside the project, in ../siege-clips-private/signing-key.pem
// (or where SIEGE_CLIPS_KEY points), and is never committed. Without it no update can be published
// that installed copies accept, so keep a copy somewhere safe.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { seal, publicKeyOf, openSigned, PUBLIC_KEY } = require('../src/trust');
const { validRules } = require('../src/compat');

const ROOT = path.join(__dirname, '..');
const KEY_FILE = process.env.SIEGE_CLIPS_KEY || path.join(ROOT, '..', 'siege-clips-private', 'signing-key.pem');

function loadKey() {
  if (!fs.existsSync(KEY_FILE)) {
    throw new Error(`No signing key at ${KEY_FILE}. Put the key file there (or set SIEGE_CLIPS_KEY to it). `
      + 'Without the same key, installed copies refuse what is published.');
  }
  const key = crypto.createPrivateKey(fs.readFileSync(KEY_FILE));
  if (publicKeyOf(key) !== PUBLIC_KEY) throw new Error(`${KEY_FILE} is not the key this version of Siege Clips trusts (src/trust.js).`);
  return key;
}

function makeKey() {
  if (fs.existsSync(KEY_FILE)) throw new Error(`${KEY_FILE} already exists. It is not replaced: copies in use trust it.`);
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true });
  fs.writeFileSync(KEY_FILE, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });
  const pub = publicKeyOf(privateKey);
  const trust = path.join(ROOT, 'src', 'trust.js');
  const src = fs.readFileSync(trust, 'utf8');
  if (src.includes("'@@PUBLIC_KEY@@'")) fs.writeFileSync(trust, src.replace("'@@PUBLIC_KEY@@'", `'${pub}'`));
  console.log(`Made ${KEY_FILE}\nPublic key (in src/trust.js): ${pub}`);
}

function signCompat() {
  const src = path.join(ROOT, 'compat', 'rules.json');
  const out = path.join(ROOT, 'compat', 'compat.json');
  const rules = JSON.parse(fs.readFileSync(src, 'utf8'));
  const problem = validRules(rules);
  if (problem) throw new Error(`compat/rules.json: ${problem}`);
  rules.date = new Date().toISOString();
  const signed = seal(rules, loadKey());
  openSigned(JSON.stringify(signed)); // check it opens with the key in src/trust.js
  fs.writeFileSync(out, `${JSON.stringify(signed, null, 2)}\n`);
  console.log(`Signed ${path.relative(ROOT, out)}. Commit and push it: installed copies read it from GitHub within a few hours.`);
}

if (require.main === module) {
  try {
    const cmd = process.argv[2];
    if (cmd === '--make-key') makeKey();
    else if (cmd === 'compat') signCompat();
    else { console.log('node tools/sign.js --make-key | compat'); process.exitCode = 1; }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

module.exports = { loadKey, KEY_FILE };
