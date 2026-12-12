// Builds the helper programs in native/ (siege-dock.exe, siege-audio.exe) from their C# source,
// with the .NET Framework compiler that comes with Windows.   npm run build:native
'use strict';
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');

function buildNative() {
  for (const [name, target] of [['siege-dock', 'winexe'], ['siege-audio', 'exe']]) {
    execFileSync(csc, ['-nologo', '-optimize', `-target:${target}`, `-out:${path.join(root, 'native', `${name}.exe`)}`, path.join(root, 'native', `${name}.cs`)], { stdio: 'inherit' });
  }
}

if (require.main === module) buildNative();
module.exports = { buildNative };
