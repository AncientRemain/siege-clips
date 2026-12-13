// The Siege Clips installer: one exe with the whole app packed at its end. Installs for the current
// user (no admin), into %LOCALAPPDATA%\Programs\Siege Clips by default, with Start menu and desktop
// shortcuts, an entry in Windows' installed apps, and an uninstaller.
//   Siege Clips Setup.exe                      the window
//   ... --quiet [--dir <folder>] [--no-desktop] [--log <file>]
//   ... --quiet --update [--wait-pid <pid>] [--relaunch [--show]]
//                                              how Siege Clips updates itself: into the folder of the
//                                              installed copy, keeping its shortcut and start choices;
//                                              waits for that pid to close, then starts the app again
//                                              (in the tray unless --show)
//   ... --test-dir <folder> --quiet            install there for a test: shortcuts go to <folder>-shortcuts,
//                                              a test entry in installed apps, no start-with-Windows change
//   ... --snap <folder>                        pictures of every page, for checking the look
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

namespace SiegeClipsSetup
{
    class UserError : Exception { public UserError(string m) : base(m) { } }

    class Options
    {
        public string Dir = Install.PreviousDir() ?? Install.DefaultDir;
        public bool StartWithWindows = true, Desktop = true;
        public bool Test, Quiet, Update, Relaunch, Show, DesktopGiven;
        public int WaitPid;
        public string Log;
    }

    // The app, packed at the end of this exe: [installer][zip][offset 8][length 8]["SCSETUP1"].
    class Payload : Stream
    {
        readonly FileStream fs;
        readonly long start, length;
        long pos;
        Payload(FileStream fs, long start, long length) { this.fs = fs; this.start = start; this.length = length; }

        public static Payload Open()
        {
            var fs = new FileStream(Application.ExecutablePath, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete, 1 << 16);
            try
            {
                if (fs.Length < 24) throw Damaged();
                var tail = new byte[24];
                fs.Seek(-24, SeekOrigin.End);
                int got = 0;
                while (got < 24) { int n = fs.Read(tail, got, 24 - got); if (n <= 0) throw Damaged(); got += n; }
                long off = BitConverter.ToInt64(tail, 0), len = BitConverter.ToInt64(tail, 8);
                if (Encoding.ASCII.GetString(tail, 16, 8) != "SCSETUP1" || off <= 0 || len <= 0 || off + len > fs.Length - 24) throw Damaged();
                return new Payload(fs, off, len);
            }
            catch { fs.Dispose(); throw; }
        }
        static Exception Damaged() { return new UserError("This installer is damaged or incomplete. Download it again."); }

        public override bool CanRead { get { return true; } }
        public override bool CanSeek { get { return true; } }
        public override bool CanWrite { get { return false; } }
        public override long Length { get { return length; } }
        public override long Position { get { return pos; } set { pos = value; } }
        public override int Read(byte[] buffer, int offset, int count)
        {
            if (pos >= length) return 0;
            if (count > length - pos) count = (int)(length - pos);
            fs.Position = start + pos;
            int n = fs.Read(buffer, offset, count);
            pos += n;
            return n;
        }
        public override long Seek(long offset, SeekOrigin origin)
        {
            pos = origin == SeekOrigin.Begin ? offset : origin == SeekOrigin.Current ? pos + offset : length + offset;
            return pos;
        }
        public override void Flush() { }
        public override void SetLength(long value) { throw new NotSupportedException(); }
        public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
        protected override void Dispose(bool disposing) { if (disposing) fs.Dispose(); base.Dispose(disposing); }
    }

    class Installer
    {
        readonly Options o;
        public Action<string, double> Report = delegate { };
        public string ExePath;
        public Installer(Options o) { this.o = o; }

        string Folder(Environment.SpecialFolder f)
        {
            return o.Test ? Path.Combine(o.Dir.TrimEnd('\\') + "-shortcuts", f.ToString()) : Environment.GetFolderPath(f);
        }

        public void Run()
        {
            string dir = Path.GetFullPath(o.Dir).TrimEnd('\\');
            string exe = Path.Combine(dir, Install.Exe);
            ExePath = exe;
            string bad = Install.Unsafe(dir);
            if (bad != null) throw new UserError(bad);
            using (var probe = Payload.Open()) { }

            // Everything that could refuse the install is checked before anything is closed or changed.
            bool had = Directory.Exists(dir);
            if (had)
            {
                if (!Install.IsOurs(dir) && Directory.GetFileSystemEntries(dir).Length > 0)
                    throw new UserError("The folder " + dir + " already has other files in it. Pick an empty folder or a new one.");
                if (Install.HasVideos(dir))
                    throw new UserError("The folder " + dir + " has videos in it. Move them out first, or pick another folder.");
            }
            // The new version goes into a folder next to it first; the old one is only swapped out once
            // the new one is complete, so a failed update leaves the old version working.
            string stage = dir + ".new", old = dir + ".old";
            foreach (var d in new[] { stage, old })
                if (Directory.Exists(d) && !Install.IsOurs(d) && Directory.GetFileSystemEntries(d).Length > 0)
                    throw new UserError("The folder " + d + " is in the way. Move or delete it, then try again.");

            Report("Closing Siege Clips", 0);
            if (o.WaitPid > 0)
            {
                try { using (var p = Process.GetProcessById(o.WaitPid)) p.WaitForExit(20000); }
                catch (ArgumentException) { } // already closed
            }
            Install.CloseRunning(dir, !o.Test);
            foreach (var d in new[] { stage, old })
                if (Directory.Exists(d)) try { Install.DeleteDir(d); } catch (Exception) { throw new UserError("Could not clear " + d + ". Close any window showing it and try again."); }
            Directory.CreateDirectory(stage);
            File.WriteAllText(Path.Combine(stage, Install.StageMark), "");
            try { Fill(stage); }
            catch (Exception) { try { Install.DeleteDir(stage); } catch { } throw; }

            Report("Replacing the old version", 0.91);
            if (had)
            {
                if (!Install.MoveDir(dir, old))
                {
                    try { Install.DeleteDir(stage); } catch { }
                    throw new UserError("Some files in " + dir + " are in use. Close Siege Clips and try again.");
                }
            }
            if (!Install.MoveDir(stage, dir))
            {
                if (had) Install.MoveDir(old, dir);
                try { Install.DeleteDir(stage); } catch { }
                throw new UserError("Could not put the new version in " + dir + ". Try again.");
            }
            try { File.Delete(Path.Combine(dir, Install.StageMark)); } catch { }
            if (had) try { Install.DeleteDir(old); } catch { } // left for the next install to clear
            Finish(dir, exe);
        }

        // Unpacks the app into the stage folder.
        void Fill(string stage)
        {
            string root = stage + "\\";
            long total = 0, done = 0, lastReport = 0;
            using (var zs = Payload.Open())
            using (var zip = new ZipArchive(zs, ZipArchiveMode.Read))
            {
                foreach (var e in zip.Entries) total += e.Length;
                var buf = new byte[1 << 16];
                foreach (var e in zip.Entries)
                {
                    string full = Path.GetFullPath(Path.Combine(stage, e.FullName.Replace('/', '\\')));
                    if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new UserError("This installer is damaged. Download it again.");
                    if (e.FullName.EndsWith("/") || e.FullName.EndsWith("\\")) { Directory.CreateDirectory(full); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(full));
                    using (var src = e.Open())
                    using (var dst = new FileStream(full, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16))
                    {
                        int n;
                        while ((n = src.Read(buf, 0, buf.Length)) > 0)
                        {
                            dst.Write(buf, 0, n);
                            done += n;
                            if (done - lastReport > (2 << 20)) { lastReport = done; Report("Copying files", 0.03 + 0.87 * done / Math.Max(1, total)); }
                        }
                    }
                    try { File.SetLastWriteTimeUtc(full, e.LastWriteTime.UtcDateTime); } catch { }
                }
            }
            if (!File.Exists(Path.Combine(stage, Install.Exe))) throw new UserError("This installer is damaged. Download it again.");
        }

        // Shortcuts, start with Windows, the installed-apps entry and the record for the uninstaller.
        void Finish(string dir, string exe)
        {
            long total = 0;
            try { foreach (var f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories)) total += new FileInfo(f).Length; } catch { }
            Report("Adding shortcuts", 0.92);
            var made = new List<string>();
            string programs = Folder(Environment.SpecialFolder.Programs);
            string main = Path.Combine(programs, "Siege Clips.lnk");
            Shortcut.Create(main, exe, null, "Clips of your Siege highlights", Install.AppId);
            made.Add(main);
            string launcher = Path.Combine(dir, "resources", "stats.cc without ads.exe");
            if (File.Exists(launcher))
            {
                string lnk = Path.Combine(programs, "stats.cc without ads.lnk");
                Shortcut.Create(lnk, launcher, null, "Starts stats.cc with its ads blocked", null);
                made.Add(lnk);
            }
            if (o.Desktop)
            {
                string lnk = Path.Combine(Folder(Environment.SpecialFolder.DesktopDirectory), "Siege Clips.lnk");
                Shortcut.Create(lnk, exe, null, "Clips of your Siege highlights", Install.AppId);
                made.Add(lnk);
            }

            Report("Finishing", 0.96);
            if (!o.Test) StartWithWindows(exe);
            string regName = o.Test ? "SiegeClips-Test" : "SiegeClips";
            string un = Path.Combine(dir, Install.Uninstaller);
            using (var k = Registry.CurrentUser.CreateSubKey(Install.UninstallKey + regName))
            {
                k.SetValue("DisplayName", o.Test ? "Siege Clips (test)" : "Siege Clips");
                k.SetValue("DisplayVersion", BuildInfo.Version);
                k.SetValue("Publisher", "Siege Clips");
                k.SetValue("DisplayIcon", "\"" + exe + "\",0");
                k.SetValue("InstallLocation", dir);
                k.SetValue("UninstallString", "\"" + un + "\"");
                k.SetValue("QuietUninstallString", "\"" + un + "\" --quiet");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                k.SetValue("EstimatedSize", (int)Math.Min(int.MaxValue, total / 1024), RegistryValueKind.DWord);
                k.SetValue("InstallDate", DateTime.Now.ToString("yyyyMMdd"));
            }
            var ini = new StringBuilder();
            ini.AppendLine("version=" + BuildInfo.Version);
            ini.AppendLine("regkey=" + regName);
            foreach (var m in made) ini.AppendLine("shortcut=" + m);
            File.WriteAllText(Path.Combine(dir, "uninstall.ini"), ini.ToString(), new UTF8Encoding(false));
            Report("Done", 1);
        }

        // The app keeps this choice in its settings and writes its start entry itself when it runs; both
        // are set here so the choice holds from the next sign-in, even before Siege Clips first starts.
        void StartWithWindows(string exe)
        {
            SetSetting("launchAtLogin", o.StartWithWindows);
            using (var run = Registry.CurrentUser.CreateSubKey(Install.RunKey))
            {
                foreach (var n in Install.RunNames)
                {
                    var v = run.GetValue(n) as string;
                    if (v != null && v.IndexOf(exe, StringComparison.OrdinalIgnoreCase) >= 0) run.DeleteValue(n, false);
                }
                if (o.StartWithWindows) run.SetValue(Install.RunNames[0], "\"" + exe + "\" --hidden");
            }
        }

        static string SettingsFile { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Siege Clips", "settings.json"); } }

        // The current choice in Siege Clips' settings, or null when there are none yet.
        public static bool? CurrentStartSetting()
        {
            try
            {
                if (!File.Exists(SettingsFile)) return null;
                var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(SettingsFile, Encoding.UTF8));
                object v;
                if (d != null && d.TryGetValue("launchAtLogin", out v) && v is bool) return (bool)v;
            }
            catch { }
            return null;
        }

        static void SetSetting(string key, object value)
        {
            string file = SettingsFile;
            var js = new JavaScriptSerializer();
            Dictionary<string, object> d = null;
            if (File.Exists(file))
            {
                try { d = js.Deserialize<Dictionary<string, object>>(File.ReadAllText(file, Encoding.UTF8)); }
                catch { return; } // unreadable: the app's own defaults decide
            }
            if (d == null) d = new Dictionary<string, object>();
            d[key] = value;
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            string tmp = file + ".setup.tmp";
            File.WriteAllText(tmp, js.Serialize(d), new UTF8Encoding(false));
            if (File.Exists(file)) File.Replace(tmp, file, null);
            else File.Move(tmp, file);
        }
    }

    class SetupForm : Frame
    {
        readonly Options o;
        Toggle tStart, tDesktop, tLaunch;
        Progress bar;
        Label step;
        Btn primary;
        bool busy;
        string exe;

        public SetupForm(Options o) : base("Siege Clips", 580, 490) { this.o = o; ShowOptions(); }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (busy) e.Cancel = true; // half an install helps no one
            base.OnFormClosing(e);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Enter && primary != null && primary.Enabled && !busy && !(ActiveControl is Btn)) { e.Handled = true; primary.PerformClick(); }
            else if (e.KeyCode == Keys.Escape && !busy) Close();
            base.OnKeyDown(e);
        }

        static string StatsccVersion(string exePath)
        {
            try
            {
                var v = (FileVersionInfo.GetVersionInfo(exePath).ProductVersion ?? "").Trim();
                var parts = v.Split('.');
                return parts.Length == 4 && parts[3] == "0" ? string.Join(".", parts, 0, 3) : v;
            }
            catch { return ""; }
        }

        public void ShowOptions()
        {
            Clear();
            int y = Theme.S(22);
            string prev = File.Exists(Path.Combine(o.Dir, Install.Exe)) ? Install.InstalledVersion(o.Dir) : null;
            Heading(prev != null ? "Update Siege Clips" : "Install Siege Clips", y);
            Para(prev != null
                ? "Siege Clips " + prev + " is installed here. This replaces it with " + BuildInfo.Version + ". Your clips and settings stay as they are."
                : "Saves clips of your kills, aces and clutches from the stats.cc overlay, and adds a Clips tab to the stats.cc window.", y + Theme.S(38), 2);
            var card = new Card();
            card.SetBounds(Pad, y + Theme.S(94), Body.Width - Pad * 2, 10);
            Body.Controls.Add(card);
            tStart = new Toggle("Start with Windows", "Starts in the tray.", o.StartWithWindows);
            card.Add(tStart);
            tDesktop = new Toggle("Desktop shortcut", null, o.Desktop);
            card.Add(tDesktop);
            var folder = new InfoRow("Folder", o.Dir);
            folder.Height = Theme.S(56);
            card.Add(folder);
            // stats.cc's extra small button: 28px tall, 8px either side of the text.
            var change = new Btn("Change", false);
            change.Size = new Size(TextRenderer.MeasureText(change.Text, change.Font, Size.Empty, TextFormatFlags.NoPadding).Width + Theme.S(16), Theme.S(28));
            change.Location = new Point(folder.Width - Theme.S(16) - change.Width, (folder.Height - change.Height) / 2);
            change.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            folder.Controls.Add(change);
            folder.Side = change;
            change.Click += delegate
            {
                using (var d = new FolderBrowserDialog { Description = "Install Siege Clips in this folder", ShowNewFolderButton = true })
                {
                    try { d.SelectedPath = Path.GetDirectoryName(o.Dir); } catch { }
                    if (d.ShowDialog(this) != DialogResult.OK || string.IsNullOrEmpty(d.SelectedPath)) return;
                    string p = d.SelectedPath.TrimEnd('\\');
                    if (!string.Equals(Path.GetFileName(p), "Siege Clips", StringComparison.OrdinalIgnoreCase)) p = Path.Combine(p, "Siege Clips");
                    o.Dir = p;
                    folder.Text = p;
                }
            };

            int sy = card.Bottom + Theme.S(18);
            var st = new Status();
            st.SetBounds(Pad, sy, Body.Width - Pad * 2, st.Height);
            string sc = Install.FindStatscc();
            if (sc != null)
            {
                string v = StatsccVersion(sc);
                st.Dot = Theme.Good;
                st.Text = "stats.cc" + (v.Length > 0 ? " " + v : "") + " is installed";
            }
            else
            {
                st.Dot = Theme.Warn;
                st.Text = "stats.cc is not installed. Siege Clips needs its overlay.";
                st.Link = "Get stats.cc";
                st.LinkClicked += delegate { try { Process.Start("https://stats.cc"); } catch { } };
            }
            Body.Controls.Add(st);
            if (Install.AppRunning())
            {
                var run = new Status { Dot = Theme.Text3, Text = "Siege Clips is running. Setup closes it first." };
                run.SetBounds(Pad, st.Bottom + Theme.S(6), Body.Width - Pad * 2, run.Height);
                Body.Controls.Add(run);
            }

            primary = new Btn(prev != null ? "Update" : "Install", true);
            primary.Click += delegate { Start(); };
            var cancel = new Btn("Cancel", false);
            cancel.Click += delegate { Close(); };
            Buttons(primary, cancel);
            ActiveControl = primary;
        }

        void ShowProgress()
        {
            Clear();
            int y = Theme.S(22);
            Heading("Installing", y);
            step = Para("Closing Siege Clips", y + Theme.S(38), 1);
            bar = new Progress();
            bar.SetBounds(Pad, y + Theme.S(74), Body.Width - Pad * 2, bar.Height);
            Body.Controls.Add(bar);
            primary = null;
        }

        void ShowDone()
        {
            Clear();
            int y = Theme.S(22);
            Heading("Siege Clips is installed", y);
            Para("Open the Clips tab in the stats.cc window, or Siege Clips from the Start menu. Clips are saved in Videos\\Siege Clips.", y + Theme.S(38), 2);
            var card = new Card();
            card.SetBounds(Pad, y + Theme.S(94), Body.Width - Pad * 2, 10);
            Body.Controls.Add(card);
            tLaunch = new Toggle("Open Siege Clips now", null, true);
            card.Add(tLaunch);
            primary = new Btn("Finish", true);
            primary.Click += delegate
            {
                if (tLaunch.On && exe != null && File.Exists(exe))
                    try { Process.Start(new ProcessStartInfo(exe) { WorkingDirectory = Path.GetDirectoryName(exe), UseShellExecute = true }); } catch { }
                Close();
            };
            Buttons(primary);
            ActiveControl = primary;
        }

        void ShowError(Exception e)
        {
            Clear();
            int y = Theme.S(22);
            Heading("Siege Clips could not be installed", y);
            string msg = e is UserError ? e.Message : e.Message + " (" + e.GetType().Name + ")";
            Para(msg, y + Theme.S(38), 4);
            primary = new Btn("Back", true);
            primary.Click += delegate { ShowOptions(); };
            var close = new Btn("Close", false);
            close.Click += delegate { Close(); };
            Buttons(primary, close);
            ActiveControl = primary;
        }

        void Start()
        {
            o.StartWithWindows = tStart.On;
            o.Desktop = tDesktop.On;
            ShowProgress();
            busy = true;
            var inst = new Installer(o);
            inst.Report = (text, v) =>
            {
                if (!IsHandleCreated) return;
                BeginInvoke((Action)delegate { if (step != null && !step.IsDisposed) { step.Text = text; bar.Value = v; } });
            };
            var t = new Thread(delegate ()
            {
                Exception err = null;
                try { inst.Run(); } catch (Exception ex) { err = ex; }
                BeginInvoke((Action)delegate
                {
                    busy = false;
                    exe = inst.ExePath;
                    if (err == null) ShowDone(); else ShowError(err);
                });
            });
            t.SetApartmentState(ApartmentState.STA);
            t.IsBackground = true;
            t.Start();
        }

        // Pictures of every page, without showing the window.
        public static int Snap(Options o, string outDir)
        {
            Directory.CreateDirectory(outDir);
            using (var f = new SetupForm(o))
            {
                f.ShowOffScreen();
                f.SavePicture(Path.Combine(outDir, "1-options.png"));
                f.ShowProgress();
                f.step.Text = "Copying files";
                f.bar.Value = 0.42;
                f.SavePicture(Path.Combine(outDir, "2-installing.png"));
                f.ShowDone();
                f.SavePicture(Path.Combine(outDir, "3-done.png"));
                f.ShowError(new UserError("Some files in " + o.Dir + " are in use. Close Siege Clips and try again."));
                f.SavePicture(Path.Combine(outDir, "4-error.png"));
            }
            return 0;
        }

    }

    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            Theme.Init();
            var o = new Options();
            string snap = null;
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i], next = i + 1 < args.Length ? args[i + 1] : null;
                if (a == "--quiet") o.Quiet = true;
                else if (a == "--update") o.Update = true;
                else if (a == "--relaunch") o.Relaunch = true;
                else if (a == "--show") o.Show = true;
                else if (a == "--wait-pid" && next != null) { int.TryParse(next, out o.WaitPid); i++; }
                else if (a == "--no-desktop") { o.Desktop = false; o.DesktopGiven = true; }
                else if (a == "--dir" && next != null) { o.Dir = Path.GetFullPath(next); i++; }
                else if (a == "--test-dir" && next != null) { o.Dir = Path.GetFullPath(next); o.Test = true; i++; }
                else if (a == "--log" && next != null) { o.Log = next; i++; }
                else if (a == "--snap" && next != null) { snap = next; i++; }
            }
            // Not in an install's folder (the app starts its updates from its own folder otherwise).
            try { Environment.CurrentDirectory = Path.GetTempPath(); } catch { }
            bool? current = Installer.CurrentStartSetting();
            o.StartWithWindows = current ?? true;
            if (!o.DesktopGiven)
            {
                string desk = o.Test ? Path.Combine(o.Dir.TrimEnd('\\') + "-shortcuts", Environment.SpecialFolder.DesktopDirectory.ToString())
                    : Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                bool? had = Install.HadDesktopShortcut(o.Dir, desk);
                if (had.HasValue) o.Desktop = had.Value;
            }
            if (snap != null) return SetupForm.Snap(o, snap);
            if (o.Quiet)
            {
                var log = new StringBuilder();
                var inst = new Installer(o);
                inst.Report = (text, v) => log.AppendLine(((int)(v * 100)).ToString().PadLeft(3) + "% " + text);
                int code = 0;
                try { inst.Run(); log.AppendLine("installed in " + o.Dir); }
                catch (Exception e) { log.AppendLine("FAILED: " + e.Message); code = 1; }
                // Siege Clips comes back either way: the new version, or the old one when this failed.
                if (o.Relaunch)
                {
                    string exe = Path.Combine(Path.GetFullPath(o.Dir).TrimEnd('\\'), Install.Exe);
                    string startArgs = o.Show ? "" : "--hidden";
                    if (o.Test) log.AppendLine("would start: " + exe + (startArgs.Length > 0 ? " " + startArgs : ""));
                    else if (File.Exists(exe))
                    {
                        try { Process.Start(new ProcessStartInfo(exe, startArgs) { WorkingDirectory = Path.GetDirectoryName(exe), UseShellExecute = true }); log.AppendLine("started Siege Clips"); }
                        catch (Exception e) { log.AppendLine("could not start Siege Clips: " + e.Message); }
                    }
                }
                if (o.Log != null) try { File.WriteAllText(o.Log, log.ToString()); } catch { }
                return code;
            }
            Application.Run(new SetupForm(o));
            return 0;
        }
    }
}
