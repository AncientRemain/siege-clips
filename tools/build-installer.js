// Builds the Windows installer, dist/Siege-Clips-Setup-<version>.exe, with everything in it:
// the app, its helpers (native/*.cs, built here), FFmpeg (the one on PATH, so NVIDIA/AMD/Intel
// encoding works), the "stats.cc without ads" launcher (launcher/) and the uninstaller.
//   node tools/build-installer.js               everything
//   node tools/build-installer.js --skip-app    only the installer, around the app already in dist/app
// The installer is our own (installer/*.cs, built with the C# compiler in Windows) so it looks like
// stats.cc; the app itself is packed by electron-builder into dist/app/win-unpacked first.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const res = path.join(root, 'build', 'resources');
const out = path.join(root, 'dist', 'app');
const unpacked = path.join(out, 'win-unpacked');
const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const run = (cmd, args, opts) => execFileSync(cmd, args, { stdio: 'inherit', ...opts });
const skipApp = process.argv.includes('--skip-app');

if (!skipApp) {
  // The helpers, from their source.
  require('./build-native').buildNative();

  fs.rmSync(res, { recursive: true, force: true });
  fs.mkdirSync(path.join(res, 'ffmpeg'), { recursive: true });

  // FFmpeg from PATH.
  const where = execFileSync('where', ['ffmpeg.exe']).toString().split(/\r?\n/).find((l) => l.trim());
  if (!where) throw new Error('ffmpeg.exe is not on PATH');
  fs.copyFileSync(where.trim(), path.join(res, 'ffmpeg', 'ffmpeg.exe'));
  const license = path.join(path.dirname(where.trim()), '..', 'LICENSE');
  if (fs.existsSync(license)) fs.copyFileSync(license, path.join(res, 'ffmpeg', 'LICENSE.txt'));
  console.log(`FFmpeg: ${where.trim()}`);

  // The stats.cc launcher.
  const launcherDir = path.join(root, 'launcher');
  run(process.execPath, [path.join(launcherDir, 'build.js')]);
  fs.copyFileSync(path.join(launcherDir, 'dist', 'stats.cc without ads.exe'), path.join(res, 'stats.cc without ads.exe'));

  // The app, unpacked. Its own output folder, so a copy running from dist/win-unpacked is left alone.
  fs.rmSync(out, { recursive: true, force: true });
  run(process.execPath, [require.resolve('electron-builder/cli.js'), '--win', 'dir', '--x64', `-c.directories.output=${path.relative(root, out)}`], { cwd: root });
}
if (!fs.existsSync(path.join(unpacked, 'Siege Clips.exe'))) throw new Error(`no Siege Clips.exe in ${unpacked}`);

// Installer and uninstaller.
const work = path.join(out, 'obj');
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });
const info = path.join(work, 'buildinfo.cs');
fs.writeFileSync(info, `namespace SiegeClipsSetup { static class BuildInfo { public const string Version = ${JSON.stringify(pkg.version)}; } }\n`);
const src = (f) => path.join(root, 'installer', f);
const compile = (exe, files, refs) => run(csc, ['-nologo', '-optimize', '-target:winexe', `-win32icon:${path.join(root, 'assets', 'icon.ico')}`,
  ...refs.map((r) => `-r:${r}`), `-out:${exe}`, ...files]);
compile(path.join(unpacked, 'Uninstall Siege Clips.exe'), [src('uninstall.cs'), src('common.cs'), info], ['System.Windows.Forms.dll', 'System.Drawing.dll']);
const stub = path.join(work, 'setup.exe');
compile(stub, [src('setup.cs'), src('common.cs'), info], ['System.Windows.Forms.dll', 'System.Drawing.dll', 'System.IO.Compression.dll', 'System.Web.Extensions.dll']);

// The app folder as a zip.
const zip = path.join(work, 'app.zip');
run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  'Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory($env:SC_FROM, $env:SC_ZIP, [IO.Compression.CompressionLevel]::Optimal, $false)'],
  { env: { ...process.env, SC_FROM: unpacked, SC_ZIP: zip } });

// setup.exe + zip + [zip offset][zip length]["SCSETUP1"]
const setup = path.join(root, 'dist', `Siege-Clips-Setup-${pkg.version}.exe`);
const stubBytes = fs.readFileSync(stub);
const zipSize = fs.statSync(zip).size;
const tail = Buffer.alloc(24);
tail.writeBigInt64LE(BigInt(stubBytes.length), 0);
tail.writeBigInt64LE(BigInt(zipSize), 8);
tail.write('SCSETUP1', 16, 'ascii');
const fd = fs.openSync(setup, 'w');
try {
  fs.writeSync(fd, stubBytes);
  const rs = fs.openSync(zip, 'r');
  const buf = Buffer.alloc(1 << 20);
  let n;
  while ((n = fs.readSync(rs, buf, 0, buf.length)) > 0) fs.writeSync(fd, buf, 0, n);
  fs.closeSync(rs);
  fs.writeSync(fd, tail);
} finally { fs.closeSync(fd); }
fs.rmSync(work, { recursive: true, force: true });
console.log(`\n${setup}  ${(fs.statSync(setup).size / 1048576).toFixed(1)} MB`);
