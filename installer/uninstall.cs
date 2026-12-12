// Uninstall Siege Clips.exe, put in the install folder by the installer. Removes the app, its shortcuts,
// its start-with-Windows entry and its entry in Windows' installed apps. Clips and settings stay.
//   Uninstall Siege Clips.exe            the window (Windows' installed apps runs this)
//   ... --quiet [--log <file>]           no window; it finishes after this program has exited, the
//                                        log's last line says when ("removed ..." or "FAILED: ...")
//   ... --snap <folder>                  pictures of every page, for checking the look
// A program cannot delete the folder it runs from, so it first copies itself to the temp folder and
// carries on from there (--from <install folder> --parent <pid>) once the first copy has exited;
// that copy deletes itself when it is done.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace SiegeClipsSetup
{
    class UserError : Exception { public UserError(string m) : base(m) { } }

    class Remover
    {
        readonly string dir;
        public int ParentPid;
        public Action<string, double> Report = delegate { };
        public Remover(string dir) { this.dir = Path.GetFullPath(dir).TrimEnd('\\'); }

        public void Run()
        {
            string bad = Install.Unsafe(dir);
            if (bad != null) throw new UserError(bad);
            string ini = Path.Combine(dir, "uninstall.ini");
            if (!File.Exists(ini) && !File.Exists(Path.Combine(dir, Install.Exe)))
                throw new UserError("Siege Clips is not installed in " + dir + ".");
            if (Install.HasVideos(dir))
                throw new UserError("The folder " + dir + " has videos in it. Move them out first, then uninstall again.");
            var rec = Install.ReadIni(ini);
            // The first copy runs from this folder: let it exit, or its file cannot be deleted.
            if (ParentPid > 0)
                try { using (var pp = Process.GetProcessById(ParentPid)) pp.WaitForExit(15000); } catch { }

            Report("Closing Siege Clips", 0.05);
            Install.CloseRunning(dir, false);

            Report("Removing the start-with-Windows entry", 0.2);
            using (var run = Registry.CurrentUser.OpenSubKey(Install.RunKey, true))
            using (var approved = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run", true))
                if (run != null)
                    foreach (var n in Install.RunNames)
                    {
                        var v = run.GetValue(n) as string;
                        if (v == null || v.IndexOf(dir + "\\", StringComparison.OrdinalIgnoreCase) < 0) continue;
                        run.DeleteValue(n, false);
                        if (approved != null) approved.DeleteValue(n, false);
                    }

            Report("Removing shortcuts", 0.3);
            var links = new List<string>();
            List<string> listed;
            if (rec.TryGetValue("shortcut", out listed)) links.AddRange(listed);
            string programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
            links.Add(Path.Combine(programs, "Siege Clips.lnk"));
            links.Add(Path.Combine(programs, "stats.cc without ads.lnk"));
            links.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Siege Clips.lnk"));
            foreach (var lnk in links)
            {
                if (!lnk.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase) || !File.Exists(lnk)) continue;
                // Only shortcuts to this install: another copy's shortcuts stay.
                if (!Install.Inside(Shortcut.Target(lnk), dir)) continue;
                try { File.Delete(lnk); } catch { }
            }
            // A test install keeps its shortcuts next to the install folder: remove that folder once empty.
            RemoveEmpty(dir + "-shortcuts");

            Report("Removing files", 0.45);
            string key = Install.First(rec, "regkey");
            Install.DeleteDir(dir);

            Report("Removing the installed-apps entry", 0.95);
            if (key == "SiegeClips" || key == "SiegeClips-Test")
            {
                bool mine;
                using (var k = Registry.CurrentUser.OpenSubKey(Install.UninstallKey + key))
                    mine = k != null && string.Equals(((k.GetValue("InstallLocation") as string) ?? "").TrimEnd('\\'), dir, StringComparison.OrdinalIgnoreCase);
                if (mine) Registry.CurrentUser.DeleteSubKeyTree(Install.UninstallKey + key, false);
            }
            Report("Done", 1);
        }

        static void RemoveEmpty(string folder)
        {
            if (!Directory.Exists(folder)) return;
            try
            {
                foreach (var sub in Directory.GetDirectories(folder)) RemoveEmpty(sub);
                if (Directory.GetFileSystemEntries(folder).Length == 0) Directory.Delete(folder);
            }
            catch { }
        }
    }

    class UninstallForm : Frame
    {
        readonly string dir;
        public int ParentPid;
        Progress bar;
        Label step;
        Btn primary;
        bool busy;

        public UninstallForm(string dir) : base("Siege Clips", 560, 360) { this.dir = dir; ShowAsk(); }

        protected override void OnFormClosing(FormClosingEventArgs e) { if (busy) e.Cancel = true; base.OnFormClosing(e); }
        protected override void OnKeyDown(KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Enter && primary != null && !busy && !(ActiveControl is Btn)) { e.Handled = true; primary.PerformClick(); }
            else if (e.KeyCode == Keys.Escape && !busy) Close();
            base.OnKeyDown(e);
        }

        void ShowAsk()
        {
            Clear();
            int y = Theme.S(22);
            Heading("Uninstall Siege Clips", y);
            Para("Removes Siege Clips, its shortcuts and its start-with-Windows entry. Your clips and settings stay.", y + Theme.S(38), 2);
            var card = new Card();
            card.SetBounds(Pad, y + Theme.S(94), Body.Width - Pad * 2, 10);
            Body.Controls.Add(card);
            card.Add(new InfoRow("Folder", dir));
            if (Install.RunningFrom(dir))
            {
                var run = new Status { Dot = Theme.Text3, Text = "Siege Clips is running. It will be closed." };
                run.SetBounds(Pad, card.Bottom + Theme.S(16), Body.Width - Pad * 2, run.Height);
                Body.Controls.Add(run);
            }
            primary = new Btn("Uninstall", true);
            primary.Click += delegate { Start(); };
            var cancel = new Btn("Cancel", false);
            cancel.Click += delegate { Close(); };
            Buttons(primary, cancel);
            ActiveControl = cancel;
        }

        void ShowProgress()
        {
            Clear();
            int y = Theme.S(22);
            Heading("Uninstalling", y);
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
            Heading("Siege Clips is uninstalled", y);
            string clips = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Videos", "Siege Clips");
            Para("Your clips are still in " + clips + ", and your settings are kept for a reinstall.", y + Theme.S(38), 2);
            primary = new Btn("Close", true);
            primary.Click += delegate { Close(); };
            Buttons(primary);
            ActiveControl = primary;
        }

        void ShowError(Exception e)
        {
            Clear();
            int y = Theme.S(22);
            Heading("Siege Clips could not be uninstalled", y);
            Para(e is UserError ? e.Message : e.Message + " (" + e.GetType().Name + ")", y + Theme.S(38), 4);
            primary = new Btn("Try again", true);
            primary.Click += delegate { ShowAsk(); };
            var close = new Btn("Close", false);
            close.Click += delegate { Close(); };
            Buttons(primary, close);
            ActiveControl = primary;
        }

        void Start()
        {
            ShowProgress();
            busy = true;
            var r = new Remover(dir) { ParentPid = ParentPid };
            r.Report = (text, v) =>
            {
                if (!IsHandleCreated) return;
                BeginInvoke((Action)delegate { if (step != null && !step.IsDisposed) { step.Text = text; bar.Value = v; } });
            };
            var t = new Thread(delegate ()
            {
                Exception err = null;
                try { r.Run(); } catch (Exception ex) { err = ex; }
                BeginInvoke((Action)delegate { busy = false; if (err == null) ShowDone(); else ShowError(err); });
            });
            t.SetApartmentState(ApartmentState.STA);
            t.IsBackground = true;
            t.Start();
        }

        public static int Snap(string dir, string outDir)
        {
            Directory.CreateDirectory(outDir);
            using (var f = new UninstallForm(dir))
            {
                f.ShowOffScreen();
                f.SavePicture(Path.Combine(outDir, "u1-ask.png"));
                f.ShowProgress();
                f.step.Text = "Removing files";
                f.bar.Value = 0.6;
                f.SavePicture(Path.Combine(outDir, "u2-removing.png"));
                f.ShowDone();
                f.SavePicture(Path.Combine(outDir, "u3-done.png"));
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
            string from = null, log = null, snap = null;
            bool quiet = false;
            int parent = 0;
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i], next = i + 1 < args.Length ? args[i + 1] : null;
                if (a == "--quiet") quiet = true;
                else if (a == "--from" && next != null) { from = next; i++; }
                else if (a == "--log" && next != null) { log = next; i++; }
                else if (a == "--snap" && next != null) { snap = next; i++; }
                else if (a == "--parent" && next != null) { int.TryParse(next, out parent); i++; }
            }
            string here = Path.GetDirectoryName(Application.ExecutablePath);
            if (snap != null) return UninstallForm.Snap(here, snap);

            if (from == null)
            {
                // Carry on from a copy in the temp folder, so this folder can be deleted.
                string tmp = Path.Combine(Path.GetTempPath(), "Uninstall Siege Clips " + Guid.NewGuid().ToString("N").Substring(0, 8) + ".exe");
                File.Copy(Application.ExecutablePath, tmp, true);
                var sb = new StringBuilder("--from \"" + here.TrimEnd('\\') + "\" --parent " + Process.GetCurrentProcess().Id);
                if (quiet) sb.Append(" --quiet");
                if (log != null) sb.Append(" --log \"" + log + "\"");
                using (Process.Start(new ProcessStartInfo(tmp, sb.ToString()) { UseShellExecute = false, WorkingDirectory = Path.GetTempPath() })) { }
                return 0;
            }

            int code = 0;
            try
            {
                if (quiet)
                {
                    var text = new StringBuilder();
                    var r = new Remover(from) { ParentPid = parent };
                    r.Report = (t, v) => text.AppendLine(((int)(v * 100)).ToString().PadLeft(3) + "% " + t);
                    try { r.Run(); text.AppendLine("removed " + from); }
                    catch (Exception e) { text.AppendLine("FAILED: " + e.Message); code = 1; }
                    if (log != null) try { File.WriteAllText(log, text.ToString()); } catch { }
                }
                else Application.Run(new UninstallForm(Path.GetFullPath(from).TrimEnd('\\')) { ParentPid = parent });
            }
            finally
            {
                // This copy in the temp folder deletes itself once it has closed.
                if (Install.Inside(Application.ExecutablePath, Path.GetTempPath()))
                    try
                    {
                        Process.Start(new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & del /f /q \"" + Application.ExecutablePath + "\"")
                        { CreateNoWindow = true, UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden });
                    }
                    catch { }
            }
            return code;
        }
    }
}
