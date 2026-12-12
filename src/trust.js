'use strict';
// What Siege Clips accepts from the internet: update notices and stats.cc fixes signed with the
// Siege Clips release key. The private half of that key never leaves the owner's PC (see
// tools/sign.js); only the public half is here.
//
// A signed file is {"payload": "<JSON text>", "sig": "<base64 Ed25519 signature of that text>"}.
const crypto = require('crypto');

const PUBLIC_KEY = 'MCowBQYDK2VwAyEAvDa0GOAuqffoIvT9Ge6naYPEhkWAocAoFZPfAdPcllI=';

function keyObject(spkiBase64) {
  return crypto.createPublicKey({ key: Buffer.from(spkiBase64, 'base64'), format: 'der', type: 'spki' });
}

// The payload of a signed file, parsed; throws when the file is not signed with the key.
function openSigned(text, publicKey = PUBLIC_KEY) {
  let outer;
  try { outer = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error('not a signed file'); }
  if (!outer || typeof outer.payload !== 'string' || typeof outer.sig !== 'string') throw new Error('not a signed file');
  let ok = false;
  try { ok = crypto.verify(null, Buffer.from(outer.payload, 'utf8'), keyObject(publicKey), Buffer.from(outer.sig, 'base64')); } catch { ok = false; }
  if (!ok) throw new Error('the signature does not match');
  return JSON.parse(outer.payload);
}

// For tools/sign.js and tests: sign a payload with a private key (KeyObject or PEM).
function seal(payload, privateKey) {
  const text = JSON.stringify(payload);
  const sig = crypto.sign(null, Buffer.from(text, 'utf8'), privateKey).toString('base64');
  return { payload: text, sig };
}

function publicKeyOf(privateKey) {
  return crypto.createPublicKey(privateKey).export({ format: 'der', type: 'spki' }).toString('base64');
}

module.exports = { PUBLIC_KEY, openSigned, seal, publicKeyOf };
