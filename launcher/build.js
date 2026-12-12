// Builds "stats.cc without ads.exe": fills Siege Clips' ad-domain list into launcher.cs and
// compiles it with the .NET Framework C# compiler that comes with Windows.
//   node launcher/build.js        (tools/build-installer.js runs it)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { resolverRules } = require('../src/statscc-adblock');

const rules = resolverRules();
if (/["\\]/.test(rules)) throw new Error('the rules must not contain quotes or backslashes');
const src = fs.readFileSync(path.join(__dirname, 'launcher.cs'), 'utf8');
if (!src.includes('@@RULES@@')) throw new Error('no @@RULES@@ in launcher.cs');
const obj = path.join(__dirname, 'obj');
fs.mkdirSync(obj, { recursive: true });
fs.writeFileSync(path.join(obj, 'launcher.cs'), src.replace('@@RULES@@', rules));

const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const dist = path.join(__dirname, 'dist');
fs.mkdirSync(dist, { recursive: true });
const out = path.join(dist, 'stats.cc without ads.exe');
execFileSync(csc, ['-nologo', '-optimize', '-target:winexe', '-r:System.Management.dll', '-r:System.Windows.Forms.dll',
  `-out:${out}`, path.join(obj, 'launcher.cs')], { stdio: 'inherit' });
console.log(`built ${out} (${fs.statSync(out).size} bytes, ${rules.split(',').length} rules)`);
