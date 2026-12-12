// siege-dock: keeps the Siege Clips "Clips" tab lined up with the stats.cc window.
//
// stats.cc's own files are sealed (its exe checks them), so nothing in stats.cc is changed. Instead
// this helper finds the stats.cc window, measures its tab bar from a picture of the window
// (PrintWindow), and moves Siege Clips' windows (the tab and the page) into place with SetWindowPos.
// While the page is open it also covers stats.cc's highlighted tab with a grey copy of it, made
// from stats.cc's own pixels; clicks go through that copy to stats.cc. Towards stats.cc it only
// reads: no clicks, typing, injection or file changes. The one exception is the "raise" command
// (the user clicked the Clips tab or opened Siege Clips from the tray), which lifts the stats.cc
// window to sit under the page.
//
// It also reports stats.cc's main process (its path, start arguments and age) for the ad block,
// which starts stats.cc with its ad servers blocked.
//
//   siege-dock.exe --track [--no-tab]   run for the app: commands on stdin, JSON lines on stdout
//   siege-dock.exe --procs              print stats.cc's main process as the app would hear of it
//   siege-dock.exe --snap <file.png>    save a picture of the stats.cc window and print the layout
//   siege-dock.exe --analyze <file.png> [grey.png]   print what the tab-bar finder sees in a picture
//
// stdin:  hwnds <tab> <panel> <seq> | place | panel 1|0 | capture | raise | tab 1|0 | watch <a.exe>,.. | quit
// stdout: {"type":"ready"} {"type":"state",...} {"type":"layout",...} {"type":"placed","seq":..}
//         {"type":"front","on":..} (stats.cc or one of our windows is the active window)
//         {"type":"header-click"} (a press on a control in stats.cc's own header while the page is open)
//         {"type":"proc","pid":..,"ageMs":..,"path":..,"version":..,"args":[..]} (stats.cc's main process, when found)
//         {"type":"proc-exit","pid":..}
//         {"type":"running","names":[..]} (which watched programs run, when that changes)
// With the tab off ("--no-tab", "tab 0") only the process lines go out.
//
// Build (in-box compiler, C# 5): csc -nologo -optimize -target:winexe -out:siege-dock.exe siege-dock.cs
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class Native
{
    public delegate bool EnumWindowsProc(IntPtr h, IntPtr l);
    public delegate void WinEventProc(IntPtr hook, uint ev, IntPtr hwnd, int idObject, int idChild, uint thread, uint time);

    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }

    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int index);
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vk);
    [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr SetWinEventHook(uint evMin, uint evMax, IntPtr mod, WinEventProc proc, uint pid, uint tid, uint flags);
    [DllImport("user32.dll")] public static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int value, int size);
    [DllImport("kernel32.dll")] public static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] public static extern uint WaitForSingleObject(IntPtr h, uint ms);
    [DllImport("kernel32.dll")] public static extern bool GetProcessTimes(IntPtr h, out long created, out long exited, out long kernel, out long user);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder sb, ref int size);
    [DllImport("kernel32.dll")] public static extern IntPtr LocalFree(IntPtr p);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr CommandLineToArgvW(string cmd, out int n);
    [DllImport("ntdll.dll")] public static extern int NtQueryInformationProcess(IntPtr h, int cls, IntPtr buf, int len, out int ret);

    public const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40, SWP_HIDEWINDOW = 0x80, SWP_NOOWNERZORDER = 0x200;
    public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1), HWND_NOTOPMOST = new IntPtr(-2);
    public const uint GW_HWNDPREV = 3;
    public const uint EVENT_SYSTEM_FOREGROUND = 0x3, EVENT_SYSTEM_MINIMIZESTART = 0x16, EVENT_SYSTEM_MINIMIZEEND = 0x17;
    public const uint EVENT_OBJECT_DESTROY = 0x8001, EVENT_OBJECT_SHOW = 0x8002, EVENT_OBJECT_HIDE = 0x8003, EVENT_OBJECT_LOCATIONCHANGE = 0x800B;
    public const uint WINEVENT_OUTOFCONTEXT = 0, WINEVENT_SKIPOWNPROCESS = 2;

    public static string Text(IntPtr h) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); return sb.ToString(); }
    public static string Class(IntPtr h) { var sb = new StringBuilder(256); GetClassName(h, sb, 256); return sb.ToString(); }
    public static bool Topmost(IntPtr h) { return (GetWindowLong(h, -20) & 0x8) != 0; }

    public const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000, SYNCHRONIZE = 0x00100000, WAIT_TIMEOUT = 0x102;

    // A process's command line (ProcessCommandLineInformation, Windows 8.1 and later).
    public static string CommandLine(IntPtr h)
    {
        int len;
        NtQueryInformationProcess(h, 60, IntPtr.Zero, 0, out len);
        if (len <= 0 || len > (1 << 20)) return null;
        IntPtr buf = Marshal.AllocHGlobal(len);
        try
        {
            if (NtQueryInformationProcess(h, 60, buf, len, out len) != 0) return null;
            int bytes = Marshal.ReadInt16(buf) & 0xffff; // UNICODE_STRING: Length, MaximumLength, Buffer
            IntPtr text = Marshal.ReadIntPtr(buf, IntPtr.Size);
            return text == IntPtr.Zero ? "" : Marshal.PtrToStringUni(text, bytes / 2);
        }
        finally { Marshal.FreeHGlobal(buf); }
    }

    // The arguments after the program, split the way Chromium splits them.
    public static string[] Args(string cmd)
    {
        int n;
        IntPtr a = CommandLineToArgvW(cmd, out n);
        if (a == IntPtr.Zero) return new string[0];
        try
        {
            var r = new string[Math.Max(0, n - 1)];
            for (int i = 1; i < n; i++) r[i - 1] = Marshal.PtrToStringUni(Marshal.ReadIntPtr(a, i * IntPtr.Size));
            return r;
        }
        finally { LocalFree(a); }
    }

    public static string ImagePath(IntPtr h)
    {
        var sb = new StringBuilder(1024);
        int n = sb.Capacity;
        return QueryFullProcessImageName(h, 0, sb, ref n) ? sb.ToString(0, n) : null;
    }

    public static long AgeMs(IntPtr h)
    {
        long created, exited, kernel, user;
        if (!GetProcessTimes(h, out created, out exited, out kernel, out user)) return -1;
        return (DateTime.UtcNow.ToFileTimeUtc() - created) / 10000;
    }

    // The visible part of a window (GetWindowRect includes invisible resize borders).
    public static RECT Visible(IntPtr h, RECT fallback)
    {
        RECT r;
        if (DwmGetWindowAttribute(h, 9 /* DWMWA_EXTENDED_FRAME_BOUNDS */, out r, Marshal.SizeOf(typeof(RECT))) == 0 && r.R > r.L) return r;
        return fallback;
    }

    // Is window a above window b in the z-order?
    public static bool Above(IntPtr a, IntPtr b)
    {
        int guard = 0;
        for (IntPtr h = GetWindow(b, GW_HWNDPREV); h != IntPtr.Zero && guard < 20000; h = GetWindow(h, GW_HWNDPREV), guard++)
            if (h == a) return true;
        return false;
    }
}

class Item
{
    public int L, R, Top, Bottom, Ink, Gold;
    public int Peak;                      // brightest colour of the label: its text colour
    public bool Box; public int BoxBg, BoxDiff, BoxL, BoxR; // a lighter box behind the label
}

// A red notification dot on a tab (Live Match while a match is on): its area with a margin for the
// soft edge, and its full colour.
class Dot
{
    public Rectangle Area;
    public int Color;
}

// Where things are, in pixels relative to the stats.cc window rectangle.
class Layout
{
    public bool Ok;
    public string Why = "";
    public int VisL, VisT, VisR, VisB;
    public int TitleBottom, BandTop, BandBottom, ContentTop;
    public int BandBg;
    public double Scale = 1;
    public List<Item> Items = new List<Item>();
    public int Active = -1, Spacing;
    public int TabX, TabW, MaskX, MaskW;
    public Bitmap Grey;
    public byte[] Px; public int Stride, PxW, PxH; // header pixels for click tests

    public string Key()
    {
        var sb = new StringBuilder();
        sb.Append(Ok).Append('|').Append(Why).Append('|').Append(BandTop).Append('|').Append(BandBottom).Append('|').Append(ContentTop).Append('|').Append(Active)
          .Append('|').Append(TabX).Append('|').Append(TabW).Append('|').Append(MaskX).Append('|').Append(MaskW).Append('|').Append(VisR - VisL).Append('|').Append(VisB);
        foreach (var it in Items) sb.Append('|').Append(it.L).Append('-').Append(it.R);
        return sb.ToString();
    }
}

static class Finder
{
    public const double TabCssWidth = 86; // ui/tab.html is laid out for this width at a 50 px tall tab bar
    public const double TabCssCompact = 42; // the icon alone, for a narrow stats.cc window

    static int Px(byte[] px, int stride, int x, int y) { int i = y * stride + x * 4; return (px[i + 2] << 16) | (px[i + 1] << 8) | px[i]; }

    static double Lum(int c) { return 0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255); }

    public static int Diff(int a, int b)
    {
        return Math.Max(Math.Abs(((a >> 16) & 255) - ((b >> 16) & 255)), Math.Max(Math.Abs(((a >> 8) & 255) - ((b >> 8) & 255)), Math.Abs((a & 255) - (b & 255))));
    }

    public static Bitmap Capture(IntPtr h, out Native.RECT wr)
    {
        Native.GetWindowRect(h, out wr);
        int w = wr.R - wr.L, hh = wr.B - wr.T;
        if (w <= 0 || hh <= 0 || w > 16384 || hh > 16384) return null;
        // Only the top of the window is needed.
        hh = Math.Min(hh, 480);
        var bmp = new Bitmap(w, hh, PixelFormat.Format32bppArgb);
        bool ok;
        using (var g = Graphics.FromImage(bmp))
        {
            IntPtr dc = g.GetHdc();
            ok = Native.PrintWindow(h, dc, 2 /* PW_RENDERFULLCONTENT */);
            g.ReleaseHdc(dc);
        }
        if (!ok) { bmp.Dispose(); return null; }
        return bmp;
    }

    // The stats.cc header is a title bar and a tab bar on the same dark colour, each closed by a
    // one-pixel line, with the page below. The tabs are icon+label groups on the left of the tab bar;
    // more controls sit at the right end.
    public static Layout Analyze(Bitmap bmp, int visL, int visT, int visR, int visB)
    {
        var L = new Layout { VisL = visL, VisT = visT, VisR = visR, VisB = visB };
        int w = bmp.Width;
        visL = Math.Max(0, visL); visT = Math.Max(0, visT); visR = Math.Min(w, visR);
        int maxY = Math.Min(Math.Min(visB, bmp.Height), visT + 420);
        if (visR - visL < 200 || maxY - visT < 60) { L.Why = "window too small"; return L; }
        var data = bmp.LockBits(new Rectangle(0, 0, w, maxY), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        int stride = data.Stride;
        var px = new byte[stride * maxY];
        Marshal.Copy(data.Scan0, px, 0, px.Length);
        bmp.UnlockBits(data);
        L.Px = px; L.Stride = stride; L.PxW = w; L.PxH = maxY;

        // Most common colour of each row and how much of the row it covers.
        var col = new int[maxY];
        var frac = new double[maxY];
        var counts = new Dictionary<int, int>();
        for (int y = visT; y < maxY; y++)
        {
            counts.Clear();
            int n = 0;
            for (int x = visL; x < visR; x += 2)
            {
                int c = Px(px, stride, x, y);
                int v;
                counts.TryGetValue(c, out v);
                counts[c] = v + 1;
                n++;
            }
            int best = 0, bestN = 0;
            foreach (var kv in counts) if (kv.Value > bestN) { bestN = kv.Value; best = kv.Key; }
            col[y] = best;
            frac[y] = (double)bestN / Math.Max(1, n);
        }

        int Y = visT, T = -1;
        for (; Y < maxY; Y++) if (frac[Y] >= 0.9) { T = col[Y]; break; }
        if (T < 0) { L.Why = "no title bar"; return L; }
        if (((T >> 16) & 255) > 60 || ((T >> 8) & 255) > 60 || (T & 255) > 60) { L.Why = "header is not dark"; return L; }
        int s1 = -1;
        for (Y = Y + 1; Y < maxY; Y++) if (frac[Y] >= 0.97 && Diff(col[Y], T) >= 6) { s1 = Y; break; }
        if (s1 < 0) { L.Why = "no line under the title bar"; return L; }
        int s1End = s1;
        while (s1End + 1 < maxY && s1End - s1 < 3 && Diff(col[s1End + 1], T) >= 6) s1End++;
        int bandTop = s1End + 1;
        if (bandTop >= maxY || Diff(col[bandTop], T) > 4) { L.Why = "no tab bar under the title bar"; return L; }
        int s2 = -1;
        for (Y = bandTop + 1; Y < maxY; Y++) if (frac[Y] >= 0.97 && Diff(col[Y], T) >= 6) { s2 = Y; break; }
        if (s2 < 0) { L.Why = "no line under the tab bar"; return L; }
        int bandH = s2 - bandTop;
        if (bandH < 24 || bandH > 200) { L.Why = "tab bar height " + bandH; return L; }
        int s2End = s2;
        while (s2End + 1 < maxY && s2End - s2 < 3 && Diff(col[s2End + 1], col[s2]) <= 3) s2End++;

        L.TitleBottom = s1; L.BandTop = bandTop; L.BandBottom = s2; L.ContentTop = s2End + 1; L.BandBg = T;
        L.Scale = bandH / 50.0;

        // Ink per column across the tab bar. A red dot is not part of a tab's label: counted, it would
        // push the Clips tab to the right while it shows and hide which tab is open.
        var dots = RedDots(px, stride, visL, visR, bandTop, s2, L.Scale);
        var ink = new int[w]; var gold = new int[w]; var top = new int[w]; var bot = new int[w];
        for (int x = visL; x < visR; x++)
        {
            top[x] = int.MaxValue; bot[x] = -1;
            for (int y = bandTop; y < s2; y++)
            {
                int c = Px(px, stride, x, y);
                if (Diff(c, T) <= 40) continue;
                if (dots.Count > 0 && DotAt(dots, x, y) != null) continue;
                ink[x]++;
                if (((c >> 16) & 255) - (c & 255) > 40) gold[x]++;
                if (y < top[x]) top[x] = y;
                if (y > bot[x]) bot[x] = y;
            }
        }
        int mergeGap = Math.Max(3, (int)Math.Round(14 * L.Scale));
        var clusters = new List<Item>();
        Item cur = null;
        int gap = 0;
        for (int x = visL; x < visR; x++)
        {
            if (ink[x] > 0)
            {
                if (cur != null && gap <= mergeGap) cur.R = x;
                else { cur = new Item { L = x, R = x, Top = int.MaxValue, Bottom = -1 }; clusters.Add(cur); }
                cur.Ink += ink[x]; cur.Gold += gold[x];
                cur.Top = Math.Min(cur.Top, top[x]); cur.Bottom = Math.Max(cur.Bottom, bot[x]);
                gap = 0;
            }
            else gap++;
        }
        // The tabs are the first run of clusters with tab-sized gaps between them.
        int groupGap = (int)Math.Round(60 * L.Scale);
        int next = -1;
        for (int i = 0; i < clusters.Count; i++)
        {
            if (L.Items.Count > 0 && clusters[i].L - L.Items[L.Items.Count - 1].R > groupGap) { next = clusters[i].L; break; }
            L.Items.Add(clusters[i]);
        }
        if (L.Items.Count < 3) { L.Why = "found " + L.Items.Count + " tabs"; return L; }
        if (L.Items[0].L - visL > 200 * L.Scale) { L.Why = "tabs do not start at the left"; return L; }
        foreach (var it in L.Items) if (it.R - it.L > 6 * bandH) { L.Why = "tab too wide"; return L; }
        var gaps = new List<int>();
        for (int i = 1; i < L.Items.Count; i++) gaps.Add(L.Items[i].L - L.Items[i - 1].R);
        gaps.Sort();
        L.Spacing = gaps[gaps.Count / 2];

        // The open tab: stats.cc 0.16 puts it on a lighter box with brighter text, older versions
        // drew it in gold. With two boxes (one only hovered), the brighter label wins.
        foreach (var it in L.Items) Measure(px, stride, it, T, L.Scale, visL, visR);
        for (int i = 0; i < L.Items.Count; i++)
        {
            var it = L.Items[i];
            if (!it.Box) continue;
            if (L.Active < 0) { L.Active = i; continue; }
            var b = L.Items[L.Active];
            double d = Lum(it.Peak) - Lum(b.Peak);
            if (d > 8 || (d >= -8 && it.BoxDiff > b.BoxDiff)) L.Active = i;
        }
        if (L.Active < 0)
            for (int i = 0; i < L.Items.Count; i++) if (L.Items[i].Gold > L.Items[i].Ink * 0.5) L.Active = i;

        var last = L.Items[L.Items.Count - 1];
        int pad = (int)Math.Round(15 * L.Scale);
        L.TabX = last.R + L.Spacing - pad;
        L.TabW = (int)Math.Round(TabCssWidth * L.Scale);
        int limit = next >= 0 ? next : visR;
        if (L.TabX + L.TabW > limit - (int)Math.Round(8 * L.Scale)) L.TabW = (int)Math.Round(TabCssCompact * L.Scale);
        if (L.TabX + L.TabW > limit - (int)Math.Round(8 * L.Scale)) { L.Why = "no room for the tab"; return L; }

        if (L.Active >= 0)
        {
            var a = L.Items[L.Active];
            int left = L.Active > 0 ? (L.Items[L.Active - 1].R + a.L) / 2 : a.L - L.Spacing / 2;
            int right = L.Active < L.Items.Count - 1 ? (a.R + L.Items[L.Active + 1].L) / 2 : Math.Min(a.R + L.Spacing / 2, L.TabX);
            if (a.Box)
            {
                // The whole box, but nothing of the tabs beside it.
                int lo = L.Active > 0 ? L.Items[L.Active - 1].R + 1 : visL;
                int hi = L.Active < L.Items.Count - 1 ? L.Items[L.Active + 1].L - 1 : L.TabX;
                left = Math.Max(lo, Math.Min(left, a.BoxL - 2));
                right = Math.Min(hi, Math.Max(right, a.BoxR + 3));
            }
            left = Math.Max(visL, left);
            L.MaskX = left;
            L.MaskW = Math.Max(1, right - left);
            int inactive = 0;
            double best = -1;
            for (int i = 0; i < L.Items.Count; i++)
                if (i != L.Active && L.Items[i].Peak != 0 && Lum(L.Items[i].Peak) > best) { best = Lum(L.Items[i].Peak); inactive = L.Items[i].Peak; }
            if (best < 0) inactive = 0xbfbfbf;
            L.Grey = Grey(px, stride, left, bandTop, L.MaskW, bandH, T, a.Box ? a.BoxBg : T, a.Peak, inactive, a, dots);
        }
        L.Ok = true;
        return L;
    }

    // Text colour of a tab label, and whether a box sits behind it (the same not-quite-background
    // colour just left and right of the label).
    static void Measure(byte[] px, int stride, Item it, int bg, double scale, int visL, int visR)
    {
        double best = -1;
        for (int y = it.Top; y <= it.Bottom; y++)
            for (int x = it.L; x <= it.R; x++)
            {
                int c = Px(px, stride, x, y);
                if (Diff(c, bg) <= 40) continue;
                double l = Lum(c);
                if (l > best) { best = l; it.Peak = c; }
            }
        int d = Math.Max(2, (int)Math.Round(4 * scale));
        int my = (it.Top + it.Bottom) / 2, xl = it.L - d, xr = it.R + d;
        if (xl < visL || xr >= visR) return;
        int cl = Px(px, stride, xl, my), cr = Px(px, stride, xr, my);
        int dl = Diff(cl, bg), dr = Diff(cr, bg);
        if (dl < 4 || dl > 40 || dr < 4 || dr > 40 || Diff(cl, cr) > 3) return;
        it.Box = true; it.BoxBg = cl; it.BoxDiff = Math.Min(dl, dr);
        int reach = (int)Math.Round(40 * scale);
        int bl = xl, br = xr;
        while (bl - 1 >= visL && it.L - bl < reach && Diff(Px(px, stride, bl - 1, my), bg) >= 4) bl--;
        while (br + 1 < visR && br - it.R < reach && Diff(Px(px, stride, br + 1, my), bg) >= 4) br++;
        it.BoxL = bl; it.BoxR = br;
    }

    // Small round blobs of strong red in the tab bar: stats.cc's notification dots. Thin red edges of
    // text (ClearType) are lines, not blobs, and gold text is not red enough.
    static List<Dot> RedDots(byte[] px, int stride, int x0, int x1, int y0, int y1, double scale)
    {
        var dots = new List<Dot>();
        int w = x1 - x0, h = y1 - y0;
        if (w <= 0 || h <= 0) return dots;
        var red = new bool[w * h];
        bool any = false;
        for (int y = y0; y < y1; y++)
            for (int x = x0; x < x1; x++)
            {
                int c = Px(px, stride, x, y);
                int r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
                if (r >= 150 && r - Math.Max(g, b) >= 80) { red[(y - y0) * w + (x - x0)] = true; any = true; }
            }
        if (!any) return dots;
        int minSide = Math.Max(3, (int)Math.Round(4 * scale)), maxSide = Math.Max(8, (int)Math.Round(20 * scale));
        int margin = Math.Max(2, (int)Math.Round(2 * scale));
        var stack = new Stack<int>();
        for (int i = 0; i < red.Length; i++)
        {
            if (!red[i]) continue;
            int minX = int.MaxValue, maxX = -1, minY = int.MaxValue, maxY = -1, best = -1, color = 0;
            red[i] = false;
            stack.Push(i);
            while (stack.Count > 0)
            {
                int j = stack.Pop();
                int jx = j % w, jy = j / w;
                minX = Math.Min(minX, jx); maxX = Math.Max(maxX, jx); minY = Math.Min(minY, jy); maxY = Math.Max(maxY, jy);
                int c = Px(px, stride, x0 + jx, y0 + jy);
                int s = ((c >> 16) & 255) - Math.Max((c >> 8) & 255, c & 255);
                if (s > best) { best = s; color = c; }
                if (jx > 0 && red[j - 1]) { red[j - 1] = false; stack.Push(j - 1); }
                if (jx < w - 1 && red[j + 1]) { red[j + 1] = false; stack.Push(j + 1); }
                if (jy > 0 && red[j - w]) { red[j - w] = false; stack.Push(j - w); }
                if (jy < h - 1 && red[j + w]) { red[j + w] = false; stack.Push(j + w); }
            }
            int bw = maxX - minX + 1, bh = maxY - minY + 1;
            if (bw < minSide || bh < minSide || bw > maxSide || bh > maxSide) continue;
            if (Math.Abs(bw - bh) > Math.Max(2, Math.Min(bw, bh) / 3)) continue; // round, not a bar or a word
            dots.Add(new Dot { Area = new Rectangle(x0 + minX - margin, y0 + minY - margin, bw + 2 * margin, bh + 2 * margin), Color = color });
        }
        return dots;
    }

    static Dot DotAt(List<Dot> dots, int x, int y)
    {
        foreach (var d in dots) if (d.Area.Contains(x, y)) return d;
        return null;
    }

    // stats.cc's highlighted tab redrawn the way it draws the other tabs, from its own pixels: the
    // label (icon and text) in their colour on the plain tab bar. A box behind it goes; a red dot on
    // it stays.
    static Bitmap Grey(byte[] px, int stride, int x0, int y0, int w, int h, int bg, int under, int text, int inactive, Item a, List<Dot> dots)
    {
        int bgR = (bg >> 16) & 255, bgG = (bg >> 8) & 255, bgB = bg & 255;
        int gR = (inactive >> 16) & 255, gG = (inactive >> 8) & 255, gB = inactive & 255;
        int uR = (under >> 16) & 255;
        double lu = Lum(under), span = Math.Max(1, Lum(text) - lu);
        int il = a.L - 2, ir = a.R + 2, it = a.Top - 2, ib = a.Bottom + 2;
        var outBmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        var d = outBmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        var o = new byte[d.Stride * h];
        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                int sx = x0 + x, sy = y0 + y;
                int j = y * d.Stride + x * 4;
                Dot dot = dots.Count > 0 ? DotAt(dots, sx, sy) : null;
                if (dot != null)
                {
                    int c = Px(px, stride, sx, sy);
                    int r = (c >> 16) & 255;
                    if (r - Math.Max((c >> 8) & 255, c & 255) >= 10)
                    {
                        // How much of the dot this pixel is (its soft edge is mixed with the box), put
                        // back onto the plain tab bar.
                        int dR = (dot.Color >> 16) & 255, dG = (dot.Color >> 8) & 255, dB = dot.Color & 255;
                        double k = Math.Max(0, Math.Min(1, (double)(r - uR) / Math.Max(1, dR - uR)));
                        o[j + 2] = (byte)Math.Round(bgR + k * (dR - bgR));
                        o[j + 1] = (byte)Math.Round(bgG + k * (dG - bgG));
                        o[j] = (byte)Math.Round(bgB + k * (dB - bgB));
                        o[j + 3] = 255;
                        continue;
                    }
                }
                double t = 0;
                if (sx >= il && sx <= ir && sy >= it && sy <= ib)
                {
                    int i = sy * stride + sx * 4;
                    double l = 0.299 * px[i + 2] + 0.587 * px[i + 1] + 0.114 * px[i];
                    t = Math.Max(0, Math.Min(1, (l - lu) / span));
                }
                o[j + 2] = (byte)Math.Round(bgR + t * (gR - bgR));
                o[j + 1] = (byte)Math.Round(bgG + t * (gG - bgG));
                o[j] = (byte)Math.Round(bgB + t * (gB - bgB));
                o[j + 3] = 255;
            }
        }
        Marshal.Copy(o, 0, d.Scan0, o.Length);
        outBmp.UnlockBits(d);
        return outBmp;
    }

    // Is there anything drawn (a button, text, the search box) near this point of the header?
    public static bool InkNear(Layout L, int x, int y)
    {
        if (L.Px == null) return true;
        int r = Math.Max(2, (int)Math.Round(4 * L.Scale));
        for (int yy = Math.Max(0, y - r); yy <= Math.Min(L.PxH - 1, y + r); yy++)
            for (int xx = Math.Max(0, x - r); xx <= Math.Min(L.PxW - 1, x + r); xx++)
                if (Diff(Px(L.Px, L.Stride, xx, yy), L.BandBg) > 8) return true;
        return false;
    }
}

// The grey copy of stats.cc's highlighted tab, shown while the Clips page is open. Clicks go through it.
class MaskForm : Form
{
    Bitmap img;

    public MaskForm()
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.FromArgb(15, 15, 16);
        Left = -32000; Top = -32000; Width = 1; Height = 1;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);
    }

    public void SetImage(Bitmap b)
    {
        var old = img;
        img = b;
        if (old != null) old.Dispose();
        Invalidate();
    }

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get
        {
            var p = base.CreateParams;
            p.ExStyle |= 0x80 /* TOOLWINDOW */ | 0x08000000 /* NOACTIVATE */ | 0x20 /* TRANSPARENT */ | 0x80000 /* LAYERED */;
            return p;
        }
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        Native.SetLayeredWindowAttributes(Handle, 0, 255, 2 /* LWA_ALPHA */);
        int pref = 1; // DWMWCP_DONOTROUND
        Native.DwmSetWindowAttribute(Handle, 33, ref pref, 4);
    }

    protected override void OnPaintBackground(PaintEventArgs e) { e.Graphics.Clear(BackColor); }
    protected override void OnPaint(PaintEventArgs e) { if (img != null) e.Graphics.DrawImageUnscaled(img, 0, 0); }
}

class Tracker
{
    IntPtr stats = IntPtr.Zero, tab = IntPtr.Zero, panel = IntPtr.Zero;
    uint statsPid;
    bool panelOn, lastVisible, lastMinimized, btnDown, pending, capturing, maskShown, lastFront;
    int lastW, lastH, layW, layH, failStreak;
    Layout lay;
    string lastKey = "";
    long lastFind = -10000, lastCapture, captureAt, lastStateCheck, lastZCheck, failSince;
    readonly List<IntPtr> procHooks = new List<IntPtr>();
    IntPtr fgHook = IntPtr.Zero;
    Native.WinEventProc proc;
    Control ui;
    MaskForm mask;
    System.Windows.Forms.Timer timer;
    bool tabOn = true; // the Clips tab is wanted; off, only stats.cc's process is watched
    IntPtr mainProc = IntPtr.Zero; // stats.cc's main process, kept open to see it end
    uint mainPid;
    long lastProcScan = -10000;
    HashSet<string> watchNames; // programs the app wants to know are running ("watch" command)
    string lastRunning;
    long lastWatch = -10000;
    readonly object outLock = new object();

    static long Now() { return Environment.TickCount & 0x7fffffff; }

    void Emit(string json) { lock (outLock) { Console.Out.WriteLine(json); Console.Out.Flush(); } }
    public static string Q(string s)
    {
        var sb = new StringBuilder("\"");
        foreach (char c in s ?? "")
        {
            if (c == '"' || c == '\\') sb.Append('\\').Append(c);
            else if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
            else sb.Append(c);
        }
        return sb.Append('"').ToString();
    }
    static string Rect(int x, int y, int w, int h) { return "{\"x\":" + x + ",\"y\":" + y + ",\"w\":" + w + ",\"h\":" + h + "}"; }

    public void Run(bool withTab)
    {
        tabOn = withTab;
        proc = OnEvent;
        ui = new Control();
        ui.CreateControl();
        mask = new MaskForm();
        timer = new System.Windows.Forms.Timer { Interval = 250 };
        timer.Tick += delegate { Tick(); };
        timer.Start();
        fgHook = Native.SetWinEventHook(Native.EVENT_SYSTEM_FOREGROUND, Native.EVENT_SYSTEM_FOREGROUND, IntPtr.Zero, proc, 0, 0, Native.WINEVENT_OUTOFCONTEXT);
        var reader = new Thread(ReadCommands) { IsBackground = true };
        reader.Start();
        Emit("{\"type\":\"ready\"}");
        Application.Run();
    }

    void ReadCommands()
    {
        try
        {
            string line;
            while ((line = Console.In.ReadLine()) != null)
            {
                string l = line;
                ui.BeginInvoke(new Action(delegate { Command(l); }));
            }
        }
        catch { }
        // The app is gone: stop too.
        try { ui.BeginInvoke(new Action(delegate { Application.Exit(); })); } catch { Environment.Exit(0); }
    }

    static IntPtr H(string s) { long v; return long.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out v) ? new IntPtr(v) : IntPtr.Zero; }

    void Command(string line)
    {
        var p = line.Trim().Split(' ');
        if (p.Length == 0) return;
        switch (p[0])
        {
            case "hwnds":
                // hwnds <tab> <panel> <seq>: our two windows, still hidden. They are lined up and put
                // just above stats.cc before "placed" goes out, so the app can show them in place.
                if (p.Length < 3) return;
                tab = H(p[1]); panel = H(p[2]);
                foreach (var h in new[] { tab, panel })
                {
                    if (h == IntPtr.Zero) continue;
                    int pref = 1; // DWMWCP_DONOTROUND: square corners like the stats.cc parts they sit on
                    Native.DwmSetWindowAttribute(h, 33, ref pref, 4);
                }
                Place();
                PutAboveStats();
                Emit("{\"type\":\"placed\",\"seq\":" + Q(p.Length > 3 ? p[3] : "") + "}");
                break;
            case "place":
                Place();
                PutAboveStats();
                break;
            case "panel":
                panelOn = p.Length > 1 && p[1] == "1";
                pending = false;
                if (panelOn) { Place(); PutAboveStats(); StartCapture(); }
                UpdateMask();
                break;
            case "capture":
                StartCapture();
                break;
            case "raise":
                // The user clicked the Clips tab, or opened Siege Clips from the tray or a notification,
                // and the page is now the active window: lift the page to the top (a "panel 1" sent
                // just before may have put it under a window that covers stats.cc), then put stats.cc
                // right under it so the tab bar shows with it. Never done to an always-on-top
                // stats.cc, which would lose that setting.
                if (stats != IntPtr.Zero && panel != IntPtr.Zero && !Native.Topmost(stats) && Native.IsWindowVisible(panel))
                {
                    uint rf = Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE | Native.SWP_NOOWNERZORDER;
                    Native.SetWindowPos(panel, Native.HWND_TOPMOST, 0, 0, 0, 0, rf);
                    Native.SetWindowPos(panel, Native.HWND_NOTOPMOST, 0, 0, 0, 0, rf);
                    Native.SetWindowPos(stats, panel, 0, 0, 0, 0, rf);
                }
                Place();
                PutAboveStats();
                break;
            case "tab":
                // tab 1|0: the Clips tab was turned on or off in Siege Clips' settings.
                bool on = p.Length > 1 && p[1] == "1";
                if (on == tabOn) break;
                tabOn = on;
                if (on) { lastFind = -10000; break; }
                panelOn = false;
                if (stats != IntPtr.Zero) Lost();
                tab = IntPtr.Zero; panel = IntPtr.Zero;
                break;
            case "watch":
                // watch <a.exe>,<b.exe>,...: report which of these programs run (the game, stats.cc).
                watchNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                if (p.Length > 1) foreach (var n in p[1].Split(',')) if (n.Length > 0) watchNames.Add(n.ToLowerInvariant());
                lastRunning = null;
                lastWatch = -10000;
                WatchNames(Now());
                break;
            case "quit":
                Application.Exit();
                break;
        }
    }

    // Which watched programs run, checked every 2 s: one process list, no new processes started.
    // Goes out when it changes.
    void WatchNames(long now)
    {
        if (watchNames == null || now - lastWatch < 2000) return;
        lastWatch = now;
        var found = new List<string>();
        Process[] ps;
        try { ps = Process.GetProcesses(); } catch { return; }
        foreach (var pr in ps)
        {
            try
            {
                string n = pr.ProcessName.ToLowerInvariant() + ".exe";
                if (watchNames.Contains(n) && !found.Contains(n)) found.Add(n);
            }
            catch { }
            finally { pr.Dispose(); }
        }
        found.Sort(StringComparer.Ordinal);
        var sb = new StringBuilder("{\"type\":\"running\",\"names\":[");
        for (int i = 0; i < found.Count; i++) { if (i > 0) sb.Append(','); sb.Append(Q(found[i])); }
        string json = sb.Append("]}").ToString();
        if (json == lastRunning) return;
        lastRunning = json;
        Emit(json);
    }

    // stats.cc's main process, for the ad block: looked for every 2 s while there is none, then
    // watched through its handle until it ends.
    void WatchProcs(long now)
    {
        if (mainProc != IntPtr.Zero)
        {
            if (Native.WaitForSingleObject(mainProc, 0) == Native.WAIT_TIMEOUT) return;
            Native.CloseHandle(mainProc);
            mainProc = IntPtr.Zero;
            Emit("{\"type\":\"proc-exit\",\"pid\":" + mainPid + "}");
            mainPid = 0;
            lastProcScan = now - 1500; // a restarted stats.cc is looked for half a second later
            return;
        }
        if (now - lastProcScan < 2000) return;
        lastProcScan = now;
        var pi = Program.FindStatsProcess();
        if (pi == null) return;
        mainProc = pi.Handle;
        mainPid = pi.Pid;
        Emit(Program.ProcJson(pi));
    }

    // Quick ticks only while the user is at stats.cc (presses on its header, its pages) or a
    // picture of it is due; otherwise four a second.
    void Pace(bool fast)
    {
        int ms = fast ? 15 : 250;
        if (timer != null && timer.Interval != ms) timer.Interval = ms;
    }

    bool IsOurs(IntPtr h) { return h != IntPtr.Zero && (h == tab || h == panel || (mask.IsHandleCreated && h == mask.Handle)); }

    void Tick()
    {
        long now = Now();
        WatchProcs(now);
        WatchNames(now);
        if (!tabOn) { Pace(false); return; }
        if (stats == IntPtr.Zero || !Native.IsWindow(stats))
        {
            if (stats != IntPtr.Zero) Lost();
            if (now - lastFind > 2000)
            {
                lastFind = now;
                IntPtr h = Program.FindStatsWindow();
                if (h != IntPtr.Zero) Found(h);
            }
            Pace(captureAt > 0);
            return;
        }
        if (now - lastStateCheck > 250) { lastStateCheck = now; CheckState(false); }
        IntPtr fg = Native.GetForegroundWindow();
        bool looking = fg == stats || IsOurs(fg);
        // The app shows our windows only while the user is looking at stats.cc, so they can never
        // appear on top of the game or another app.
        if (looking != lastFront) { lastFront = looking; Emit("{\"type\":\"front\",\"on\":" + (looking ? "true" : "false") + "}"); }
        if (!lastMinimized && lastVisible)
        {
            if (captureAt > 0 && now >= captureAt) { captureAt = 0; StartCapture(); }
            // While the user looks at stats.cc: every 3 s to follow its pages, every second until
            // its tab bar has been found (it may still have been loading when it was first seen).
            else if (looking && now - lastCapture > (lay != null && lay.Ok ? 3000 : 1000) && !CursorOverTabs()) StartCapture();
        }
        // stats.cc can be raised over our windows without becoming the active window anew (its tray
        // icon, a notification): put them back just above it.
        if (fg == stats && now - lastZCheck > 200) { lastZCheck = now; if (OursOutOfPlace()) PutAboveStats(); }
        if (panelOn && fg == stats) PollMouse();
        else { btnDown = false; pending = false; }
        Pace(looking || captureAt > 0);
    }

    // Is the mouse over stats.cc's own tabs? A hovered tab can look like the open one, so the
    // regular re-reading waits until the mouse has left them.
    bool CursorOverTabs()
    {
        if (lay == null || !lay.Ok) return false;
        Native.POINT pt;
        Native.RECT wr;
        if (!Native.GetCursorPos(out pt) || !Native.GetWindowRect(stats, out wr)) return false;
        int x = pt.X - wr.L, y = pt.Y - wr.T;
        return y >= lay.BandTop && y < lay.BandBottom && x >= lay.VisL && x < lay.TabX;
    }

    void Found(IntPtr h)
    {
        stats = h;
        Native.GetWindowThreadProcessId(h, out statsPid);
        foreach (var hk in procHooks) Native.UnhookWinEvent(hk);
        procHooks.Clear();
        uint f = Native.WINEVENT_OUTOFCONTEXT | Native.WINEVENT_SKIPOWNPROCESS;
        procHooks.Add(Native.SetWinEventHook(Native.EVENT_SYSTEM_MINIMIZESTART, Native.EVENT_SYSTEM_MINIMIZEEND, IntPtr.Zero, proc, statsPid, 0, f));
        procHooks.Add(Native.SetWinEventHook(Native.EVENT_OBJECT_DESTROY, Native.EVENT_OBJECT_HIDE, IntPtr.Zero, proc, statsPid, 0, f));
        procHooks.Add(Native.SetWinEventHook(Native.EVENT_OBJECT_LOCATIONCHANGE, Native.EVENT_OBJECT_LOCATIONCHANGE, IntPtr.Zero, proc, statsPid, 0, f));
        lay = null; lastKey = "";
        CheckState(true);
        captureAt = Now();
    }

    void Lost()
    {
        foreach (var hk in procHooks) Native.UnhookWinEvent(hk);
        procHooks.Clear();
        stats = IntPtr.Zero; lay = null; lastKey = ""; pending = false; btnDown = false; failStreak = 0;
        UpdateMask();
        if (lastFront) { lastFront = false; Emit("{\"type\":\"front\",\"on\":false}"); }
        Emit("{\"type\":\"state\",\"found\":false}");
    }

    void CheckState(bool force)
    {
        bool vis = Native.IsWindowVisible(stats), min = Native.IsIconic(stats);
        Native.RECT wr;
        Native.GetWindowRect(stats, out wr);
        int w = wr.R - wr.L, h = wr.B - wr.T;
        bool sized = w != lastW || h != lastH;
        if (!force && vis == lastVisible && min == lastMinimized && !sized) return;
        if (sized || (lastMinimized && !min) || (!lastVisible && vis)) captureAt = Now() + 250;
        lastVisible = vis; lastMinimized = min; lastW = w; lastH = h;
        uint dpi = 96;
        try { dpi = Native.GetDpiForWindow(stats); } catch { }
        Place(); // before the app hears that stats.cc is back, so it shows our windows in the right place
        UpdateMask();
        Emit("{\"type\":\"state\",\"found\":true,\"visible\":" + (vis ? "true" : "false") + ",\"minimized\":" + (min ? "true" : "false")
            + ",\"dpi\":" + dpi + ",\"window\":" + Rect(wr.L, wr.T, w, h) + "}");
    }

    // Takes the picture and measures it off the UI thread so window moves stay smooth.
    void StartCapture()
    {
        if (capturing || stats == IntPtr.Zero || lastMinimized || !lastVisible) return;
        capturing = true;
        lastCapture = Now();
        IntPtr h = stats;
        ThreadPool.QueueUserWorkItem(delegate
        {
            Layout L = null;
            Native.RECT wr = new Native.RECT();
            try
            {
                using (var bmp = Finder.Capture(h, out wr))
                {
                    if (bmp != null)
                    {
                        var vis = Native.Visible(h, wr);
                        L = Finder.Analyze(bmp, vis.L - wr.L, vis.T - wr.T, vis.R - wr.L, vis.B - wr.T);
                    }
                }
            }
            catch (Exception) { L = null; }
            try
            {
                ui.BeginInvoke(new Action(delegate
                {
                    capturing = false;
                    if (L == null || h != stats) return;
                    Apply(L, wr);
                }));
            }
            catch { }
        });
    }

    void Apply(Layout L, Native.RECT wr)
    {
        // A tooltip, menu, dialog or page change over the header can spoil pictures for a while. The
        // tab bar only moves when the window changes size, so while it keeps its size the last good
        // reading stays, and the tab with it, until a picture reads well again. Only stats.cc showing
        // no tab bar for a long time (a sign-in screen) takes the tab away.
        if (!L.Ok && lay != null && lay.Ok && wr.R - wr.L == layW && wr.B - wr.T == layH)
        {
            long now = Now();
            if (failStreak == 0) failSince = now;
            failStreak++;
            if (now - failSince < 45000)
            {
                captureAt = now + (failStreak < 3 ? 400 : 2000);
                return;
            }
        }
        failStreak = 0;
        if (L.Ok) { layW = wr.R - wr.L; layH = wr.B - wr.T; }
        var old = lay;
        lay = L;
        string key = L.Key();
        bool changed = key != lastKey;
        lastKey = key;
        if (L.Ok && L.Grey != null) { mask.SetImage(L.Grey); L.Grey = null; }
        if (old != null && old.Grey != null) { old.Grey.Dispose(); old.Grey = null; }
        if (!changed) return;
        Place(); // first, so the app never shows a window that is not lined up yet
        EmitLayout(wr);
        UpdateMask();
    }

    void EmitLayout(Native.RECT wr)
    {
        var L = lay;
        if (!L.Ok) { Emit("{\"type\":\"layout\",\"ok\":false,\"why\":" + Q(L.Why) + "}"); return; }
        uint dpi = 96;
        try { dpi = Native.GetDpiForWindow(stats); } catch { }
        int bandH = L.BandBottom - L.BandTop;
        var sb = new StringBuilder();
        sb.Append("{\"type\":\"layout\",\"ok\":true,\"scale\":").Append(L.Scale.ToString("0.####", CultureInfo.InvariantCulture))
          .Append(",\"dpi\":").Append(dpi)
          .Append(",\"tabs\":").Append(L.Items.Count)
          .Append(",\"active\":").Append(L.Active)
          .Append(",\"tab\":").Append(Rect(wr.L + L.TabX, wr.T + L.BandTop, L.TabW, bandH))
          .Append(",\"content\":").Append(Rect(wr.L + L.VisL, wr.T + L.ContentTop, L.VisR - L.VisL, L.VisB - L.ContentTop))
          .Append('}');
        Emit(sb.ToString());
    }

    // Lines our windows up with stats.cc (no change to the stacking order).
    void Place()
    {
        if (stats == IntPtr.Zero || lay == null || !lay.Ok || Native.IsIconic(stats)) return;
        Native.RECT wr;
        if (!Native.GetWindowRect(stats, out wr)) return;
        var vis = Native.Visible(stats, wr);
        uint flags = Native.SWP_NOACTIVATE | Native.SWP_NOOWNERZORDER | Native.SWP_NOZORDER;
        int bandY = wr.T + lay.BandTop, bandH = lay.BandBottom - lay.BandTop;
        int contentY = wr.T + lay.ContentTop;
        if (panel != IntPtr.Zero) Native.SetWindowPos(panel, IntPtr.Zero, vis.L, contentY, vis.R - vis.L, Math.Max(1, vis.B - contentY), flags);
        if (tab != IntPtr.Zero) Native.SetWindowPos(tab, IntPtr.Zero, wr.L + lay.TabX, bandY, lay.TabW, bandH, flags);
        if (maskShown && lay.MaskW > 0) Native.SetWindowPos(mask.Handle, IntPtr.Zero, wr.L + lay.MaskX, bandY, lay.MaskW, bandH, flags);
    }

    // Is one of our shown windows not just above stats.cc?
    bool OursOutOfPlace()
    {
        if (stats == IntPtr.Zero || lastMinimized || !lastVisible) return false;
        bool statsTop = Native.Topmost(stats);
        foreach (var h in new[] { tab, panel, maskShown ? mask.Handle : IntPtr.Zero })
        {
            if (h == IntPtr.Zero || !Native.IsWindowVisible(h)) continue;
            if (!JustAboveStats(h) || Native.Topmost(h) != statsTop) return true;
        }
        return false;
    }

    // True when h sits above stats.cc with nothing but our own windows in between.
    bool JustAboveStats(IntPtr h)
    {
        int guard = 0;
        for (IntPtr w = Native.GetWindow(stats, Native.GW_HWNDPREV); w != IntPtr.Zero && guard < 64; w = Native.GetWindow(w, Native.GW_HWNDPREV), guard++)
        {
            if (w == h) return true;
            if (!IsOurs(w)) return false;
        }
        return false;
    }

    // Puts our windows (shown or hidden) just above stats.cc in the stacking order: above it, but
    // below every other window that is above it, such as the game. A background app cannot move a
    // window above the active window directly, but turning "always on top" on and straight off
    // again does that, and is only used when stats.cc is the top normal window.
    void PutAboveStats()
    {
        if (stats == IntPtr.Zero) return;
        var ours = new List<IntPtr>();
        if (panel != IntPtr.Zero) ours.Add(panel);
        if (maskShown) ours.Add(mask.Handle);
        if (tab != IntPtr.Zero) ours.Add(tab);
        uint f = Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE | Native.SWP_NOOWNERZORDER;
        bool statsTop = Native.Topmost(stats);
        foreach (var h in ours)
        {
            if (JustAboveStats(h) && Native.Topmost(h) == statsTop) continue;
            if (statsTop) { Native.SetWindowPos(h, Native.HWND_TOPMOST, 0, 0, 0, 0, f); continue; }
            IntPtr above = Native.GetWindow(stats, Native.GW_HWNDPREV);
            while (above != IntPtr.Zero && IsOurs(above)) above = Native.GetWindow(above, Native.GW_HWNDPREV);
            if (above != IntPtr.Zero && !Native.Topmost(above))
            {
                Native.SetWindowPos(h, above, 0, 0, 0, 0, f);
                if (JustAboveStats(h) && !Native.Topmost(h)) continue;
            }
            Native.SetWindowPos(h, Native.HWND_TOPMOST, 0, 0, 0, 0, f);
            Native.SetWindowPos(h, Native.HWND_NOTOPMOST, 0, 0, 0, 0, f);
        }
    }

    void UpdateMask()
    {
        bool want = panelOn && stats != IntPtr.Zero && lastVisible && !lastMinimized && lay != null && lay.Ok && lay.Active >= 0 && lay.MaskW > 0;
        if (want == maskShown) return;
        maskShown = want;
        uint f = Native.SWP_NOACTIVATE | Native.SWP_NOOWNERZORDER;
        if (want)
        {
            Native.RECT wr;
            Native.GetWindowRect(stats, out wr);
            Native.SetWindowPos(mask.Handle, IntPtr.Zero, wr.L + lay.MaskX, wr.T + lay.BandTop, lay.MaskW, lay.BandBottom - lay.BandTop, f | Native.SWP_NOZORDER | Native.SWP_SHOWWINDOW);
            PutAboveStats();
        }
        else Native.SetWindowPos(mask.Handle, IntPtr.Zero, 0, 0, 0, 0, f | Native.SWP_NOZORDER | Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_HIDEWINDOW);
    }

    void OnEvent(IntPtr hook, uint ev, IntPtr hwnd, int idObject, int idChild, uint thread, uint time)
    {
        if (ev == Native.EVENT_SYSTEM_FOREGROUND)
        {
            if (!tabOn) return;
            if (stats != IntPtr.Zero && hwnd == stats)
            {
                PutAboveStats();
                captureAt = Now() + 150;
                if (panelOn && ButtonDown()) { btnDown = true; OnDown(); }
            }
            Tick(); // tell the app at once, and tick quickly again while stats.cc is in front
            return;
        }
        if (hwnd != stats || stats == IntPtr.Zero || idObject != 0) return;
        if (ev == Native.EVENT_OBJECT_LOCATIONCHANGE) { Place(); CheckState(false); }
        else if (ev == Native.EVENT_OBJECT_DESTROY) Lost();
        else CheckState(false);
    }

    static bool ButtonDown()
    {
        int vk = Native.GetSystemMetrics(23 /* SM_SWAPBUTTON */) != 0 ? 0x02 : 0x01;
        return (Native.GetAsyncKeyState(vk) & 0x8000) != 0;
    }

    void PollMouse()
    {
        bool down = ButtonDown();
        if (down && !btnDown) { btnDown = true; OnDown(); }
        else if (!down && btnDown) { btnDown = false; if (pending) { pending = false; Emit("{\"type\":\"header-click\"}"); } }
    }

    // A press on a control in the stats.cc header (a tab, the search box, a button) means the user is
    // going back to stats.cc. Presses on empty title bar (moving the window), on the window buttons
    // at the top right and on our own tab do not.
    void OnDown()
    {
        pending = false;
        if (lay == null || !lay.Ok) return;
        Native.POINT pt;
        Native.GetCursorPos(out pt);
        Native.RECT wr;
        Native.GetWindowRect(stats, out wr);
        int x = pt.X - wr.L, y = pt.Y - wr.T;
        if (x < lay.VisL || x >= lay.VisR || y < lay.VisT || y >= lay.BandBottom) return;
        if (y < lay.TitleBottom && x > lay.VisR - (int)Math.Round(140 * lay.Scale)) return;
        if (y >= lay.BandTop && x >= lay.TabX && x < lay.TabX + lay.TabW) return;
        if (!Finder.InkNear(lay, x, y)) return;
        pending = true;
    }
}

class ProcInfo { public uint Pid; public IntPtr Handle; public long AgeMs; public string Path; public string[] Args; }

static class Program
{
    // stats.cc's main process: the stats.cc.exe whose command line has no --type= (Chromium's helper
    // processes all have one). Its handle stays open for the caller.
    public static ProcInfo FindStatsProcess()
    {
        Process[] ps;
        try { ps = Process.GetProcessesByName("stats.cc"); } catch { return null; }
        ProcInfo found = null;
        foreach (var p in ps)
        {
            try
            {
                if (found != null) continue;
                uint pid = (uint)p.Id;
                IntPtr h = Native.OpenProcess(Native.PROCESS_QUERY_LIMITED_INFORMATION | Native.SYNCHRONIZE, false, pid);
                if (h == IntPtr.Zero) continue;
                string cmd = Native.CommandLine(h);
                if (cmd == null || cmd.IndexOf(" --type=", StringComparison.Ordinal) >= 0) { Native.CloseHandle(h); continue; }
                found = new ProcInfo { Pid = pid, Handle = h, AgeMs = Native.AgeMs(h), Path = Native.ImagePath(h), Args = Native.Args(cmd) };
            }
            catch { }
            finally { p.Dispose(); }
        }
        return found;
    }

    // The product version of an exe ("0.16.2.0"), or null.
    static string FileVersion(string path)
    {
        if (string.IsNullOrEmpty(path)) return null;
        try { var v = FileVersionInfo.GetVersionInfo(path).ProductVersion; return string.IsNullOrEmpty(v) ? null : v.Trim(); }
        catch { return null; }
    }

    public static string ProcJson(ProcInfo pi)
    {
        var sb = new StringBuilder("{\"type\":\"proc\",\"pid\":");
        sb.Append(pi.Pid).Append(",\"ageMs\":").Append(pi.AgeMs).Append(",\"path\":").Append(Tracker.Q(pi.Path)).Append(",\"version\":").Append(Tracker.Q(FileVersion(pi.Path))).Append(",\"args\":[");
        for (int i = 0; i < pi.Args.Length; i++) { if (i > 0) sb.Append(','); sb.Append(Tracker.Q(pi.Args[i])); }
        return sb.Append("]}").ToString();
    }

    // The main stats.cc window: a visible Chromium top-level window of stats.cc.exe, preferring
    // the one titled "stats.cc", else the largest.
    // For tests, SIEGE_DOCK_PROCESS names another process to look in (only a window titled "stats.cc"
    // counts then), so a stand-in window can be used without stats.cc.
    public static IntPtr FindStatsWindow()
    {
        string name = Environment.GetEnvironmentVariable("SIEGE_DOCK_PROCESS");
        bool test = !string.IsNullOrEmpty(name);
        if (!test) name = "stats.cc";
        var pids = new HashSet<uint>();
        foreach (var p in Process.GetProcessesByName(name)) { pids.Add((uint)p.Id); p.Dispose(); }
        if (pids.Count == 0) return IntPtr.Zero;
        IntPtr titled = IntPtr.Zero, largest = IntPtr.Zero;
        long bestArea = 0;
        Native.EnumWindows(delegate (IntPtr h, IntPtr l)
        {
            uint pid;
            Native.GetWindowThreadProcessId(h, out pid);
            if (!pids.Contains(pid) || !Native.IsWindowVisible(h)) return true;
            if (Native.Class(h) != "Chrome_WidgetWin_1") return true;
            Native.RECT r;
            Native.GetWindowRect(h, out r);
            long area = (long)(r.R - r.L) * (r.B - r.T);
            if (area < 300 * 200) return true;
            if (Native.Text(h) == "stats.cc" && titled == IntPtr.Zero) titled = h;
            if (area > bestArea) { bestArea = area; largest = h; }
            return true;
        }, IntPtr.Zero);
        return titled != IntPtr.Zero ? titled : (test ? IntPtr.Zero : largest);
    }

    static void PrintLayout(Layout L)
    {
        Console.WriteLine("ok=" + L.Ok + (L.Ok ? "" : " (" + L.Why + ")") + " scale=" + L.Scale.ToString("0.###", CultureInfo.InvariantCulture)
            + " title<" + L.TitleBottom + " band=" + L.BandTop + ".." + L.BandBottom + " content>=" + L.ContentTop
            + " bg=#" + L.BandBg.ToString("x6") + " spacing=" + L.Spacing + " active=" + L.Active);
        for (int i = 0; i < L.Items.Count; i++) Console.WriteLine("  tab " + i + ": x " + L.Items[i].L + ".." + L.Items[i].R + " y " + L.Items[i].Top + ".." + L.Items[i].Bottom + (i == L.Active ? " (active)" : ""));
        if (L.Ok) Console.WriteLine("  clips tab: x " + L.TabX + " w " + L.TabW + (L.MaskW > 0 ? "; grey cover x " + L.MaskX + " w " + L.MaskW : ""));
    }

    [STAThread]
    static int Main(string[] args)
    {
        try { Native.SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { } // per-monitor v2: real pixels
        if (args.Length >= 1 && args[0] == "--track")
        {
            // Built as a windowed program, so there is no console: talk over the pipes directly.
            Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)));
            Console.SetIn(new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)));
            new Tracker().Run(Array.IndexOf(args, "--no-tab") < 0);
            return 0;
        }
        if (args.Length >= 1 && args[0] == "--procs")
        {
            var pi = FindStatsProcess();
            Console.WriteLine(pi == null ? "stats.cc is not running" : ProcJson(pi));
            if (pi != null) Native.CloseHandle(pi.Handle);
            return 0;
        }
        if (args.Length >= 2 && args[0] == "--analyze")
        {
            using (var bmp = new Bitmap(args[1]))
            {
                var L = Finder.Analyze(bmp, 0, 0, bmp.Width, bmp.Height);
                PrintLayout(L);
                if (L.Grey != null && args.Length >= 3) L.Grey.Save(args[2], ImageFormat.Png);
            }
            return 0;
        }
        IntPtr h = FindStatsWindow();
        if (h == IntPtr.Zero) { Console.Error.WriteLine("stats.cc window not found"); return 2; }
        if (args.Length >= 2 && args[0] == "--snap")
        {
            Native.RECT wr;
            using (var bmp = Finder.Capture(h, out wr))
            {
                if (bmp == null) { Console.Error.WriteLine("capture failed"); return 3; }
                bmp.Save(args[1], ImageFormat.Png);
                var vis = Native.Visible(h, wr);
                Console.WriteLine("saved " + args[1] + " " + (wr.R - wr.L) + "x" + (wr.B - wr.T) + " at " + wr.L + "," + wr.T
                    + "; visible " + (vis.L - wr.L) + "," + (vis.T - wr.T) + " to " + (vis.R - wr.L) + "," + (vis.B - wr.T)
                    + "; dpi " + Native.GetDpiForWindow(h));
                PrintLayout(Finder.Analyze(bmp, vis.L - wr.L, vis.T - wr.T, vis.R - wr.L, vis.B - wr.T));
            }
            return 0;
        }
        Console.Error.WriteLine("usage: siege-dock.exe --track | --snap <file.png> | --analyze <file.png> [grey.png]");
        return 1;
    }
}
