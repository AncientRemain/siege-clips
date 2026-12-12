// stats.cc without ads: opens stats.cc with its ad servers blocked, for stats.cc only.
//
// stats.cc's files are not changed. It is started with Chromium's --host-resolver-rules switch, which
// makes the ad and tracking domains unreachable for stats.cc alone. The list is Siege Clips' own:
// the one it last wrote to %LOCALAPPDATA%\Siege Clips\adblock-rules.txt (with any fixes from
// GitHub), else the one filled in by build.js. An open stats.cc without the block is closed and
// opened again with it.
//
// Safety net: if stats.cc closes right away, or its page reports that its ad loader failed (it then
// stays blank), stats.cc is opened normally, and this stats.cc version is not blocked again (see
// refused.txt in %LOCALAPPDATA%\stats.cc without ads). An update of stats.cc clears that.
//
// Build: node launcher/build.js (C# 5, the .NET Framework compiler that comes with Windows).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Management;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

static class Program
{
    const string Mark = "siege-clips-adblock.invalid";
    const string Rules = "@@RULES@@";
    const string Title = "stats.cc without ads";
    const string PageFailed = "Failed to load ads script";
    const string PageOk = "Ads script loaded successfully";

    // Siege Clips' current list if it wrote one (only "MAP <server> ~NOTFOUND" rules count), else the
    // list this launcher was built with.
    static string CurrentRules()
    {
        try
        {
            string f = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Siege Clips", "adblock-rules.txt");
            if (File.Exists(f))
            {
                string t = File.ReadAllText(f).Trim();
                var rule = new Regex(@"^MAP (\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+ ~NOTFOUND$");
                bool ok = t.Length < 200000 && t.StartsWith("MAP " + Mark + " ~NOTFOUND,");
                if (ok) foreach (var x in t.Split(',')) if (!rule.IsMatch(x)) { ok = false; break; }
                if (ok) return t;
            }
        }
        catch { }
        return Rules;
    }

    [STAThread]
    static int Main()
    {
        try { return Run(); }
        catch (Exception e)
        {
            MessageBox.Show("Could not open stats.cc: " + e.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }

    static int Run()
    {
        string runningPath;
        int pid;
        bool blocked;
        FindMain(out pid, out runningPath, out blocked);
        string exe = runningPath ?? FindExe();
        if (exe == null)
        {
            MessageBox.Show("stats.cc is not installed in the usual place (Program Files\\stats.cc).", Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
        if (pid != 0)
        {
            if (blocked) { Start(exe, null); return 0; } // already without ads: just shows its window
            if (!Close(pid))
            {
                MessageBox.Show("stats.cc could not be closed (it may be running as administrator). Close it from its tray icon and try again.", Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return 1;
            }
        }
        if (Refused() == Key(exe)) { Start(exe, null); return 0; }

        var sizes = LogSizes();
        var p = Start(exe, "--host-resolver-rules=\"" + CurrentRules() + "\"");
        var t0 = DateTime.UtcNow;
        while ((DateTime.UtcNow - t0).TotalSeconds < 60)
        {
            Thread.Sleep(1000);
            if (p.HasExited && (DateTime.UtcNow - t0).TotalSeconds < 6) return StandDown(exe, 0);
            string text = NewLogText(sizes);
            if (text.Contains(PageFailed)) return StandDown(exe, p.HasExited ? 0 : p.Id);
            if (text.Contains(PageOk)) return 0;
        }
        return 0;
    }

    // stats.cc did not work with the block: open it normally and leave this version alone.
    static int StandDown(string exe, int pid)
    {
        if (pid != 0) Close(pid);
        else { int other; string path; bool b; FindMain(out other, out path, out b); if (other != 0) Close(other); }
        try
        {
            Directory.CreateDirectory(StateDir());
            File.WriteAllText(Path.Combine(StateDir(), "refused.txt"), Key(exe));
        }
        catch { }
        Start(exe, null);
        return 2;
    }

    static Process Start(string exe, string args)
    {
        var si = new ProcessStartInfo(exe) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(exe) };
        if (args != null) si.Arguments = args;
        return Process.Start(si);
    }

    // stats.cc's main process (the one without --type=), its exe and whether it runs with the block.
    static void FindMain(out int pid, out string path, out bool blocked)
    {
        pid = 0; path = null; blocked = false;
        using (var q = new ManagementObjectSearcher("SELECT ProcessId, CommandLine, ExecutablePath FROM Win32_Process WHERE Name='stats.cc.exe'"))
        {
            foreach (ManagementObject o in q.Get())
            {
                string cmd = (o["CommandLine"] as string) ?? "";
                if (cmd.Contains(" --type=")) continue;
                pid = Convert.ToInt32(o["ProcessId"]);
                path = o["ExecutablePath"] as string;
                blocked = cmd.Contains(Mark);
                if (cmd.Length == 0) blocked = false;
                return;
            }
        }
    }

    static string FindExe()
    {
        var places = new[] {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "stats.cc", "stats.cc.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "stats.cc", "stats.cc.exe"),
        };
        foreach (var f in places) if (File.Exists(f)) return f;
        return null;
    }

    static bool Close(int pid)
    {
        try
        {
            var k = Process.Start(new ProcessStartInfo("taskkill", "/PID " + pid + " /T /F") { UseShellExecute = false, CreateNoWindow = true });
            k.WaitForExit(10000);
        }
        catch { }
        var t0 = DateTime.UtcNow;
        while ((DateTime.UtcNow - t0).TotalSeconds < 8)
        {
            try { Process.GetProcessById(pid); } catch (ArgumentException) { return true; }
            Thread.Sleep(200);
        }
        return false;
    }

    static string StateDir() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Title); }

    static string Refused()
    {
        try { return File.ReadAllText(Path.Combine(StateDir(), "refused.txt")).Trim(); } catch { return null; }
    }

    static string Key(string exe)
    {
        try { return exe.ToLowerInvariant() + "|" + File.GetLastWriteTimeUtc(exe).Ticks; } catch { return exe.ToLowerInvariant(); }
    }

    // stats.cc's page console logs (browser-windows-<date>.log), with their sizes now.
    static Dictionary<string, long> LogSizes()
    {
        var d = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
        foreach (var f in LogFiles()) { try { d[f] = new FileInfo(f).Length; } catch { } }
        return d;
    }

    static IEnumerable<string> LogFiles()
    {
        string apps = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "overlayed", "apps");
        var all = new List<string>();
        try
        {
            foreach (var app in Directory.GetDirectories(apps))
            {
                string logs = Path.Combine(app, "logs");
                if (Directory.Exists(logs)) all.AddRange(Directory.GetFiles(logs, "browser-windows-*.log"));
            }
        }
        catch { }
        return all;
    }

    static string NewLogText(Dictionary<string, long> sizes)
    {
        var sb = new StringBuilder();
        foreach (var f in LogFiles())
        {
            long from;
            if (!sizes.TryGetValue(f, out from)) from = 0;
            try
            {
                using (var s = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                {
                    if (s.Length <= from) continue;
                    from = Math.Max(from, s.Length - 262144);
                    s.Seek(from, SeekOrigin.Begin);
                    var buf = new byte[s.Length - from];
                    int n = s.Read(buf, 0, buf.Length);
                    sb.Append(Encoding.UTF8.GetString(buf, 0, n));
                }
            }
            catch { }
        }
        return sb.ToString();
    }
}
