// Shared by the Siege Clips installer and uninstaller: the stats.cc look (near-black greys, flat cards
// with a 1px edge, one gold accent), a window with its own title bar, a few drawn controls, shortcuts
// with an app ID (so Windows shows Siege Clips' notifications), and the install bookkeeping.
// C# 5, built with the compiler in Windows (see tools/build-installer.js).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace SiegeClipsSetup
{
    static class Theme
    {
        // stats.cc's own colours: its base greys (800 the darkest to 100), its contrast greys (100 the lightest
        // to 900), its gold (primary 100, 300 and 500), and its success, warning, error and critical.
        public static readonly Color Bar = Rgb(0x0f0f10), Page = Rgb(0x19191a), Inset = Rgb(0x1e1e1f), Card = Rgb(0x232324),
            Edge = Rgb(0x282829), Group = Rgb(0x2e2d2e), Line = Rgb(0x333234),
            Text = Rgb(0xf2f2f2), Knob = Rgb(0xe6e6e6), ButtonText = Rgb(0xcccccc), Text2 = Rgb(0xbfbfbf), KnobEdge = Rgb(0xa6a6a6),
            Hint = Rgb(0x999999), Text3 = Rgb(0x8c8c8c), White = Rgb(0xffffff),
            Gold = Rgb(0xd9ba87), GoldLink = Rgb(0xcfa868), GoldDeep = Rgb(0xc59649),
            Good = Rgb(0x36d399), Warn = Rgb(0xddc455), Bad = Rgb(0xdb5757), Close = Rgb(0xd42b2b);

        public static float Scale = 1f;
        public static int S(double v) { return (int)Math.Round(v * Scale); }
        public static Color Rgb(int v) { return Color.FromArgb((v >> 16) & 255, (v >> 8) & 255, v & 255); }
        public static Color Mix(Color a, Color b, double t)
        {
            return Color.FromArgb((int)(a.R + (b.R - a.R) * t), (int)(a.G + (b.G - a.G) * t), (int)(a.B + (b.B - a.B) * t));
        }
        // A colour at some strength, as stats.cc's gold at 15% and the like.
        public static Color A(Color c, double strength) { return Color.FromArgb((int)Math.Round(strength * 255), c); }

        static readonly Dictionary<string, Font> fonts = new Dictionary<string, Font>();
        public static Font Font(float px, bool strong)
        {
            string key = px.ToString(System.Globalization.CultureInfo.InvariantCulture) + (strong ? "s" : "");
            Font f;
            if (!fonts.TryGetValue(key, out f))
            {
                f = new Font(strong ? "Segoe UI Semibold" : "Segoe UI", px * Scale, FontStyle.Regular, GraphicsUnit.Pixel);
                fonts[key] = f;
            }
            return f;
        }

        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        public static void Init()
        {
            try { SetProcessDPIAware(); } catch { }
            using (var g = Graphics.FromHwnd(IntPtr.Zero)) Scale = Math.Max(1f, g.DpiX / 96f);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
        }

        public static GraphicsPath Round(RectangleF r, float radius)
        {
            var p = new GraphicsPath();
            float d = radius * 2;
            if (d <= 0) { p.AddRectangle(r); return p; }
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        public static void Draw(Graphics g, string text, Font font, Rectangle r, Color c, TextFormatFlags extra)
        {
            TextRenderer.DrawText(g, text, font, r, c, TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix | extra);
        }
    }

    // Base for every drawn control: double buffered, painted on its parent's colour.
    class Drawn : Control
    {
        public Drawn()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            Font = Theme.Font(14, false);
        }
        protected Color Under { get { return Parent != null ? Parent.BackColor : Theme.Page; } }
        // What is under the control. A row of a card paints the card there, so its rounded corners and edge show.
        protected void PaintUnder(Graphics g)
        {
            var card = Parent as Card;
            if (card != null) card.PaintCard(g, Location); else g.Clear(Under);
        }
    }

    class Btn : Drawn
    {
        public bool Primary;
        bool hover;
        public Btn(string text, bool primary)
        {
            Text = text;
            Primary = primary;
            Cursor = Cursors.Hand;
            TabStop = true;
            Size = new Size(Math.Max(Theme.S(92), TextRenderer.MeasureText(text, Font, Size.Empty, TextFormatFlags.NoPadding).Width + Theme.S(24)), Theme.S(34));
        }
        public void PerformClick() { if (Enabled) OnClick(EventArgs.Empty); }
        protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { hover = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnEnabledChanged(EventArgs e) { Invalidate(); base.OnEnabledChanged(e); }
        protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
        protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }
        protected override void OnKeyDown(KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Space || e.KeyCode == Keys.Enter) { e.Handled = true; OnClick(EventArgs.Empty); }
            base.OnKeyDown(e);
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(Under);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            bool h = hover && Enabled;
            Color bg, edge, fg;
            if (Primary)
            {
                // stats.cc's primary button: its deep gold at 15% (30% under the mouse), a gold edge at 30%, gold
                // text; switched off, 10% and 15% with the text at 60%.
                bg = Theme.A(Theme.GoldDeep, !Enabled ? .10 : h ? .30 : .15);
                edge = Theme.A(Theme.Gold, Enabled ? .30 : .15);
                fg = Enabled ? Theme.Gold : Theme.Mix(Theme.Mix(Under, Theme.GoldDeep, .10), Theme.Gold, .60);
            }
            else
            {
                // Its plain button: grey with a lighter edge, the text gold under the mouse, all at half when off.
                bg = Theme.Group;
                edge = Theme.Line;
                fg = h ? Theme.Gold : Theme.ButtonText;
                if (!Enabled) { bg = Theme.Mix(Under, bg, .5); edge = Theme.Mix(Under, edge, .5); fg = Theme.Mix(Under, fg, .5); }
            }
            if (Focused && ShowFocusCues) edge = Theme.Gold;
            using (var path = Theme.Round(new RectangleF(0, 0, Width - 1, Height - 1), Theme.S(6) - 0.5f))
            {
                using (var b = new SolidBrush(bg)) g.FillPath(b, path);
                using (var p = new Pen(edge)) g.DrawPath(p, path);
            }
            g.SmoothingMode = SmoothingMode.None;
            Theme.Draw(g, Text, Font, ClientRectangle, fg, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
        }
    }

    // A row with a label, an optional hint under it and a switch at the right, like stats.cc's settings rows.
    class Toggle : Drawn
    {
        bool on, hover;
        public string Hint;
        public event EventHandler Changed;
        public Toggle(string text, string hint, bool value)
        {
            Text = text;
            Hint = hint;
            on = value;
            Cursor = Cursors.Hand;
            TabStop = true;
            Height = Theme.S(hint == null ? 52 : 72);
        }
        public bool On { get { return on; } set { if (on == value) return; on = value; Invalidate(); if (Changed != null) Changed(this, EventArgs.Empty); } }
        protected override void OnClick(EventArgs e) { On = !On; base.OnClick(e); }
        protected override void OnKeyDown(KeyEventArgs e) { if (e.KeyCode == Keys.Space) { e.Handled = true; On = !On; } base.OnKeyDown(e); }
        protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
        protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }
        protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { hover = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            PaintUnder(g);
            int pad = Theme.S(16);
            int tw = Theme.S(48), th = Theme.S(24);
            int textW = Width - pad * 3 - tw;
            if (Hint == null)
                Theme.Draw(g, Text, Theme.Font(14, false), new Rectangle(pad, 0, textW, Height), Theme.Text, TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis);
            else
            {
                int top = Theme.S(14);
                Theme.Draw(g, Text, Theme.Font(14, false), new Rectangle(pad, top, textW, Theme.S(20)), Theme.Text, TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis);
                Theme.Draw(g, Hint, Theme.Font(12, false), new Rectangle(pad, top + Theme.S(24), textW, Theme.S(20)), Theme.Hint, TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis);
            }
            // stats.cc's toggle: a 48x24 box with a faint edge, grey or deep gold, and a 16px knob that moves
            // 24px to the right when it is on and turns white under the mouse.
            g.SmoothingMode = SmoothingMode.AntiAlias;
            int x = Width - pad - tw, y = (Height - th) / 2;
            float r = Theme.S(6) - 0.5f;
            using (var path = Theme.Round(new RectangleF(x, y, tw - 1, th - 1), r))
            {
                using (var b = new SolidBrush(on ? Theme.GoldDeep : Theme.Line)) g.FillPath(b, path);
                using (var p = new Pen(Theme.A(Theme.Text3, .3))) g.DrawPath(p, path);
            }
            if (Focused && ShowFocusCues)
                using (var path = Theme.Round(new RectangleF(x - 2, y - 2, tw + 3, th + 3), r + 2))
                using (var p = new Pen(Theme.Gold)) g.DrawPath(p, path);
            int k = Theme.S(16);
            int kx = x + Theme.S(5) + (on ? Theme.S(24) : 0), ky = y + Theme.S(3);
            using (var path = Theme.Round(new RectangleF(kx, ky, k - 1, k - 1), r))
            {
                using (var b = new SolidBrush(hover ? Theme.White : Theme.Knob)) g.FillPath(b, path);
                using (var p = new Pen(Theme.KnobEdge)) g.DrawPath(p, path);
            }
            g.SmoothingMode = SmoothingMode.None;
        }
    }

    // A group of rows, as stats.cc groups its settings: rows on its card grey, 1px apart, a 1px edge around
    // and 8px corners, the lines and the edge a little lighter.
    class Card : Panel
    {
        readonly List<Control> rows = new List<Control>();
        public Card()
        {
            BackColor = Theme.Card;
            DoubleBuffered = true;
            Padding = new Padding(1);
        }
        public void Add(Control c)
        {
            int y = 1;
            foreach (var r in rows) y = r.Bottom + 1;
            c.SetBounds(1, y, Width - 2, c.Height);
            c.BackColor = Theme.Card;
            c.Anchor = AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top;
            rows.Add(c);
            Controls.Add(c);
            Height = c.Bottom + 1;
        }
        protected override void OnPaint(PaintEventArgs e) { PaintCard(e.Graphics, Point.Empty); }
        // The card, drawn from a point in it: its rows call this too, so their corners show the card's.
        public void PaintCard(Graphics g, Point at)
        {
            g.Clear(Parent != null ? Parent.BackColor : Theme.Page);
            g.TranslateTransform(-at.X, -at.Y);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (var path = Theme.Round(new RectangleF(0, 0, Width - 1, Height - 1), Theme.S(8) - 0.5f))
            {
                using (var b = new SolidBrush(Theme.Card)) g.FillPath(b, path);
                using (var p = new Pen(Theme.Group)) g.DrawPath(p, path);
            }
            g.SmoothingMode = SmoothingMode.None;
            using (var p = new Pen(Theme.Group))
                for (int i = 1; i < rows.Count; i++) g.DrawLine(p, 1, rows[i].Top - 1, Width - 2, rows[i].Top - 1);
            g.ResetTransform();
        }
    }

    // A label and a value in a card row, with an optional button at the right.
    class InfoRow : Drawn
    {
        public string Label;
        public InfoRow(string label, string value) { Label = label; Text = value; Height = Theme.S(48); }
        public Control Side;
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            PaintUnder(g);
            int pad = Theme.S(16), lw = Theme.S(70);
            int right = Side != null ? Side.Left - Theme.S(10) : Width - pad;
            Theme.Draw(g, Label, Theme.Font(14, false), new Rectangle(pad, 0, lw, Height), Theme.Text2, TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
            Theme.Draw(g, Text, Theme.Font(13, false), new Rectangle(pad + lw, 0, right - pad - lw, Height), Theme.Text, TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.PathEllipsis);
        }
        protected override void OnTextChanged(EventArgs e) { Invalidate(); base.OnTextChanged(e); }
    }

    class Progress : Drawn
    {
        double value;
        public Progress() { Height = Theme.S(4); }
        public double Value { get { return value; } set { this.value = Math.Max(0, Math.Min(1, value)); Invalidate(); } }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(Theme.Line);
            int w = (int)Math.Round(Width * value);
            if (w > 0) using (var b = new SolidBrush(Theme.Gold)) g.FillRectangle(b, 0, 0, w, Height);
        }
    }

    // One line of text with a dot in front: a status line.
    class Status : Drawn
    {
        public Color Dot = Theme.Good;
        public string Link;
        public event EventHandler LinkClicked;
        Rectangle linkRect;
        bool overLink;
        Font under;
        public Status() { Height = Theme.S(22); }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(Under);
            int d = Theme.S(7);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (var b = new SolidBrush(Dot)) g.FillEllipse(b, 0, (Height - d) / 2f, d, d);
            g.SmoothingMode = SmoothingMode.None;
            var f = Theme.Font(13, false);
            int x = d + Theme.S(9);
            int tw = TextRenderer.MeasureText(g, Text, f, Size.Empty, TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix).Width;
            Theme.Draw(g, Text, f, new Rectangle(x, 0, Width - x, Height), Theme.Text2, TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis);
            linkRect = Rectangle.Empty;
            if (!string.IsNullOrEmpty(Link))
            {
                // stats.cc's link: its lighter gold, bold.
                var lf = Theme.Font(13, true);
                int lx = x + tw + Theme.S(8);
                int lw = TextRenderer.MeasureText(g, Link, lf, Size.Empty, TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix).Width;
                linkRect = new Rectangle(lx, 0, lw, Height);
                if (under == null) under = new Font(lf, FontStyle.Underline);
                Theme.Draw(g, Link, overLink ? under : lf, linkRect, Theme.GoldLink, TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
            }
        }
        protected override void OnMouseMove(MouseEventArgs e)
        {
            bool over = linkRect.Contains(e.Location);
            if (over != overLink) { overLink = over; Cursor = over ? Cursors.Hand : Cursors.Default; Invalidate(); }
            base.OnMouseMove(e);
        }
        protected override void OnMouseLeave(EventArgs e) { if (overLink) { overLink = false; Cursor = Cursors.Default; Invalidate(); } base.OnMouseLeave(e); }
        protected override void OnMouseClick(MouseEventArgs e) { if (linkRect.Contains(e.Location) && LinkClicked != null) LinkClicked(this, EventArgs.Empty); base.OnMouseClick(e); }
        protected override void OnTextChanged(EventArgs e) { Invalidate(); base.OnTextChanged(e); }
    }

    // The title bar: the app icon and name, minimize and close.
    class TitleBar : Drawn
    {
        readonly Form form;
        readonly Icon icon;
        int hot = -1; // 0 minimize, 1 close
        public TitleBar(Form form, Icon icon) { this.form = form; this.icon = icon; Height = Theme.S(44); BackColor = Theme.Bar; }
        Rectangle BoxOf(int i) { int w = Theme.S(46); return new Rectangle(Width - w * (2 - i), 0, w, Height - 1); }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(Theme.Bar);
            int x = Theme.S(16);
            if (icon != null)
            {
                int s = Theme.S(18);
                using (var ic = new Icon(icon, s, s)) g.DrawIcon(ic, new Rectangle(x, (Height - s) / 2, s, s));
                x += s + Theme.S(10);
            }
            var nf = Theme.Font(15, true);
            int nw = TextRenderer.MeasureText(g, form.Text, nf, Size.Empty, TextFormatFlags.NoPadding).Width;
            Theme.Draw(g, form.Text, nf, new Rectangle(x, 0, nw + 4, Height), Theme.Text, TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
            Theme.Draw(g, BuildInfo.Version, Theme.Font(13, false), new Rectangle(x + nw + Theme.S(10), 0, Theme.S(120), Height), Theme.Text2, TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
            for (int i = 0; i < 2; i++)
            {
                var r = BoxOf(i);
                if (hot == i) using (var b = new SolidBrush(i == 1 ? Theme.Close : Theme.Line)) g.FillRectangle(b, r);
                float cx = r.X + r.Width / 2f, cy = r.Y + r.Height / 2f, h = Theme.S(5);
                g.SmoothingMode = SmoothingMode.AntiAlias;
                using (var p = new Pen(hot == i ? Theme.Text : Theme.Text2, Math.Max(1f, Theme.Scale)))
                {
                    if (i == 0) g.DrawLine(p, cx - h, cy, cx + h, cy);
                    else { g.DrawLine(p, cx - h, cy - h, cx + h, cy + h); g.DrawLine(p, cx + h, cy - h, cx - h, cy + h); }
                }
                g.SmoothingMode = SmoothingMode.None;
            }
            using (var p = new Pen(Theme.Inset)) g.DrawLine(p, 0, Height - 1, Width, Height - 1);
        }
        protected override void OnMouseMove(MouseEventArgs e)
        {
            int h = BoxOf(0).Contains(e.Location) ? 0 : BoxOf(1).Contains(e.Location) ? 1 : -1;
            if (h != hot) { hot = h; Invalidate(); }
            base.OnMouseMove(e);
        }
        protected override void OnMouseLeave(EventArgs e) { if (hot != -1) { hot = -1; Invalidate(); } base.OnMouseLeave(e); }
        [DllImport("user32.dll")] static extern bool ReleaseCapture();
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left) return;
            if (BoxOf(0).Contains(e.Location)) { form.WindowState = FormWindowState.Minimized; return; }
            if (BoxOf(1).Contains(e.Location)) { form.Close(); return; }
            ReleaseCapture();
            SendMessage(form.Handle, 0xA1 /* WM_NCLBUTTONDOWN */, new IntPtr(2) /* HTCAPTION */, IntPtr.Zero);
        }
    }

    // A borderless window with stats.cc's title bar and a 1px edge.
    class Frame : Form
    {
        protected readonly Panel Body;
        public bool NoActivate;
        protected override bool ShowWithoutActivation { get { return NoActivate; } }

        // For pictures of the pages: shown far off the screen, without taking focus or a taskbar button.
        public void ShowOffScreen()
        {
            NoActivate = true;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            Location = new Point(-32000, -32000);
            Show();
            Application.DoEvents();
        }
        public void SavePicture(string file)
        {
            Application.DoEvents();
            using (var bmp = new Bitmap(Width, Height))
            {
                DrawToBitmap(bmp, new Rectangle(0, 0, Width, Height));
                bmp.Save(file, System.Drawing.Imaging.ImageFormat.Png);
            }
        }
        public Frame(string title, int w, int h)
        {
            Text = title;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.None;
            BackColor = Theme.Edge;
            ClientSize = new Size(Theme.S(w), Theme.S(h));
            Font = Theme.Font(14, false);
            KeyPreview = true;
            Icon appIcon = null;
            try { appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); Icon = appIcon; } catch { }
            var bar = new TitleBar(this, appIcon);
            bar.SetBounds(1, 1, ClientSize.Width - 2, bar.Height);
            Body = new Panel { BackColor = Theme.Page };
            Body.SetBounds(1, bar.Bottom, ClientSize.Width - 2, ClientSize.Height - bar.Bottom - 1);
            Controls.Add(Body);
            Controls.Add(bar);
        }
        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                cp.ClassStyle |= 0x20000; // CS_DROPSHADOW
                cp.Style |= 0x00020000 | 0x00080000; // WS_MINIMIZEBOX | WS_SYSMENU: minimize from the taskbar
                return cp;
            }
        }

        // Page parts, laid out from the top left of the body.
        protected int Pad { get { return Theme.S(24); } }
        protected Label Heading(string text, int y)
        {
            var l = new Label { Text = text, Font = Theme.Font(20, true), ForeColor = Theme.Text, BackColor = Theme.Page, AutoSize = false, UseMnemonic = false };
            l.SetBounds(Pad, y, Body.Width - Pad * 2, Theme.S(30));
            Body.Controls.Add(l);
            return l;
        }
        protected Label Para(string text, int y, int lines)
        {
            var l = new Label { Text = text, Font = Theme.Font(14, false), ForeColor = Theme.Text2, BackColor = Theme.Page, AutoSize = false, UseMnemonic = false };
            l.SetBounds(Pad, y, Body.Width - Pad * 2, Theme.S(20) * lines + Theme.S(2));
            Body.Controls.Add(l);
            return l;
        }
        // Buttons at the bottom right, the first one rightmost.
        protected void Buttons(params Btn[] buttons)
        {
            int x = Body.Width - Pad;
            foreach (var b in buttons)
            {
                x -= b.Width;
                b.Location = new Point(x, Body.Height - Pad - b.Height);
                Body.Controls.Add(b);
                x -= Theme.S(10);
            }
        }
        protected void Clear()
        {
            var old = new List<Control>();
            foreach (Control c in Body.Controls) old.Add(c);
            Body.Controls.Clear();
            foreach (var c in old) c.Dispose();
        }
    }

    // ---------------------------------------------------------------- shortcuts with an app ID
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class CShellLink { }

    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
    interface IShellLinkW
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int max, IntPtr fd, uint flags);
        void GetIDList(out IntPtr pidl);
        void SetIDList(IntPtr pidl);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder name, int max);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder dir, int max);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args, int max);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
        void GetHotkey(out short key);
        void SetHotkey(short key);
        void GetShowCmd(out int cmd);
        void SetShowCmd(int cmd);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int max, out int index);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string rel, uint reserved);
        void Resolve(IntPtr hwnd, uint flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
    }

    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
    interface IPropertyStore
    {
        void GetCount(out uint count);
        void GetAt(uint index, out PropertyKey key);
        void GetValue(ref PropertyKey key, out PropVariant value);
        void SetValue(ref PropertyKey key, ref PropVariant value);
        void Commit();
    }

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    struct PropertyKey { public Guid Fmt; public uint Pid; }

    [StructLayout(LayoutKind.Explicit, Size = 24)]
    struct PropVariant { [FieldOffset(0)] public ushort Vt; [FieldOffset(8)] public IntPtr Ptr; }

    static class Shortcut
    {
        // appId: the AppUserModelID the app sets for itself, so its notifications show.
        public static void Create(string lnk, string target, string args, string description, string appId)
        {
            var link = (IShellLinkW)new CShellLink();
            try
            {
                link.SetPath(target);
                link.SetWorkingDirectory(Path.GetDirectoryName(target));
                if (!string.IsNullOrEmpty(args)) link.SetArguments(args);
                if (!string.IsNullOrEmpty(description)) link.SetDescription(description);
                link.SetIconLocation(target, 0);
                if (!string.IsNullOrEmpty(appId))
                {
                    var store = (IPropertyStore)link;
                    var key = new PropertyKey { Fmt = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), Pid = 5 };
                    var v = new PropVariant { Vt = 31 /* VT_LPWSTR */, Ptr = Marshal.StringToCoTaskMemUni(appId) };
                    try { store.SetValue(ref key, ref v); store.Commit(); }
                    finally { Marshal.FreeCoTaskMem(v.Ptr); }
                }
                Directory.CreateDirectory(Path.GetDirectoryName(lnk));
                ((IPersistFile)link).Save(lnk, true);
            }
            finally { Marshal.ReleaseComObject(link); }
        }

        public static string Target(string lnk)
        {
            var link = (IShellLinkW)new CShellLink();
            try
            {
                ((IPersistFile)link).Load(lnk, 0);
                var sb = new StringBuilder(1024);
                link.GetPath(sb, sb.Capacity, IntPtr.Zero, 0);
                return sb.ToString();
            }
            catch { return null; }
            finally { Marshal.ReleaseComObject(link); }
        }
    }

    // ---------------------------------------------------------------- install bookkeeping
    static class Install
    {
        public const string AppId = "Siege Clips"; // src/main.js: app.setAppUserModelId('Siege Clips')
        public const string Exe = "Siege Clips.exe";
        public const string Uninstaller = "Uninstall Siege Clips.exe";
        public const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        public const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\";
        public static readonly string[] RunNames = { "Siege Clips", "electron.app.Siege Clips" };

        public static string DefaultDir { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Siege Clips"); } }

        public static bool Inside(string path, string dir)
        {
            if (string.IsNullOrEmpty(path) || string.IsNullOrEmpty(dir)) return false;
            try
            {
                string p = Path.GetFullPath(path), d = Path.GetFullPath(dir).TrimEnd('\\') + "\\";
                return p.StartsWith(d, StringComparison.OrdinalIgnoreCase);
            }
            catch { return false; }
        }

        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder name, ref int size);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

        public static string ImagePath(int pid)
        {
            IntPtr h = OpenProcess(0x1000 /* PROCESS_QUERY_LIMITED_INFORMATION */, false, pid);
            if (h == IntPtr.Zero) return null;
            try
            {
                var sb = new StringBuilder(1024);
                int n = sb.Capacity;
                return QueryFullProcessImageName(h, 0, sb, ref n) ? sb.ToString() : null;
            }
            finally { CloseHandle(h); }
        }

        // Stops programs running from dir (the app, its helper, FFmpeg). With alsoApp, also every other
        // Siege Clips and the programs in its folder (two copies cannot run at once). stats.cc is
        // never in those folders, so it keeps running.
        public static int CloseRunning(string dir, bool alsoApp)
        {
            int self = Process.GetCurrentProcess().Id;
            var procs = new List<KeyValuePair<Process, string>>();
            foreach (var p in Process.GetProcesses())
            {
                if (p.Id == self || p.Id == 0 || p.Id == 4) { p.Dispose(); continue; }
                procs.Add(new KeyValuePair<Process, string>(p, ImagePath(p.Id)));
            }
            var folders = new List<string> { dir };
            if (alsoApp)
                foreach (var kv in procs)
                    if (kv.Value != null && string.Equals(Path.GetFileName(kv.Value), Exe, StringComparison.OrdinalIgnoreCase))
                        folders.Add(Path.GetDirectoryName(kv.Value));
            var victims = new List<Process>();
            foreach (var kv in procs)
            {
                // Never the uninstaller: its first copy waits in the install folder for the one in temp.
                bool match = false;
                if (IsUninstaller(kv.Value)) { kv.Key.Dispose(); continue; }
                foreach (var f in folders) if (Inside(kv.Value, f)) { match = true; break; }
                if (match) victims.Add(kv.Key); else kv.Key.Dispose();
            }
            foreach (var p in victims) try { p.Kill(); } catch { }
            foreach (var p in victims) try { p.WaitForExit(6000); p.Dispose(); } catch { }
            return victims.Count;
        }

        // Folders a slip must never delete, and folders that hold clips.
        // Where an earlier version is installed (its installed-apps entry), when the app is still there:
        // an update goes into the same folder instead of leaving the old copy behind.
        public static string PreviousDir()
        {
            try
            {
                using (var k = Registry.CurrentUser.OpenSubKey(UninstallKey + "SiegeClips"))
                {
                    string loc = k == null ? null : k.GetValue("InstallLocation") as string;
                    if (string.IsNullOrEmpty(loc)) return null;
                    loc = Path.GetFullPath(loc).TrimEnd('\\');
                    if (!File.Exists(Path.Combine(loc, Exe)) || Unsafe(loc) != null) return null;
                    return loc;
                }
            }
            catch (Exception) { return null; }
        }

        // In a folder the installer fills before it becomes the install folder (setup.cs).
        public const string StageMark = ".siege-clips-new";

        // A folder Siege Clips was installed in, or one the installer was filling.
        public static bool IsOurs(string dir)
        {
            return File.Exists(Path.Combine(dir, Exe)) || File.Exists(Path.Combine(dir, "uninstall.ini")) || File.Exists(Path.Combine(dir, StageMark));
        }

        // Renames a folder, trying again while closed programs still let go of their files.
        public static bool MoveDir(string from, string to)
        {
            for (int i = 0; i < 24; i++)
            {
                try { Directory.Move(from, to); return true; }
                catch (Exception) { Thread.Sleep(500); }
            }
            return false;
        }

        // Whether the copy installed in dir has a shortcut in the desktop folder (null: no copy there).
        public static bool? HadDesktopShortcut(string dir, string desktop)
        {
            try
            {
                string ini = Path.Combine(dir, "uninstall.ini");
                if (!File.Exists(ini)) return null;
                string desk = desktop.TrimEnd('\\') + "\\";
                List<string> list;
                if (!ReadIni(ini).TryGetValue("shortcut", out list)) return false;
                foreach (var lnk in list)
                    if (lnk.StartsWith(desk, StringComparison.OrdinalIgnoreCase) && File.Exists(lnk)) return true;
                return false;
            }
            catch (Exception) { return null; }
        }

        // The version installed in dir, or null.
        public static string InstalledVersion(string dir)
        {
            try { return First(ReadIni(Path.Combine(dir, "uninstall.ini")), "version"); }
            catch (Exception) { return null; }
        }

        public static string Unsafe(string dir)
        {
            string full;
            try { full = Path.GetFullPath(dir).TrimEnd('\\'); } catch { return "The folder name is not valid."; }
            if (full.Length < 4 || Path.GetPathRoot(full).TrimEnd('\\').Equals(full, StringComparison.OrdinalIgnoreCase)) return "Siege Clips cannot be installed in the top of a drive.";
            foreach (Environment.SpecialFolder sf in Enum.GetValues(typeof(Environment.SpecialFolder)))
            {
                string p;
                try { p = Environment.GetFolderPath(sf); } catch { continue; }
                if (!string.IsNullOrEmpty(p) && p.TrimEnd('\\').Equals(full, StringComparison.OrdinalIgnoreCase))
                    return "Siege Clips needs a folder of its own, not " + full + ".";
            }
            if (full.Equals(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs"), StringComparison.OrdinalIgnoreCase))
                return "Siege Clips needs a folder of its own, not " + full + ".";
            return null;
        }

        public static bool HasVideos(string dir)
        {
            if (!Directory.Exists(dir)) return false;
            try
            {
                foreach (var ext in new[] { "*.mp4", "*.mkv", "*.mov", "*.webm" })
                    foreach (var f in Directory.EnumerateFiles(dir, ext, SearchOption.AllDirectories)) return true;
            }
            catch { }
            return false;
        }

        // True when a program from dir is running.
        public static bool RunningFrom(string dir)
        {
            foreach (var p in Process.GetProcesses())
            {
                using (p)
                {
                    if (p.Id == 0 || p.Id == 4) continue;
                    string path = ImagePath(p.Id);
                    if (Inside(path, dir) && !IsUninstaller(path)) return true;
                }
            }
            return false;
        }

        static bool IsUninstaller(string path)
        {
            return path != null && string.Equals(Path.GetFileName(path), Uninstaller, StringComparison.OrdinalIgnoreCase);
        }

        public static bool AppRunning()
        {
            foreach (var p in Process.GetProcessesByName("Siege Clips")) { p.Dispose(); return true; }
            return false;
        }

        // Deletes a folder, trying again while files are still let go of.
        public static void DeleteDir(string dir)
        {
            for (int i = 0; ; i++)
            {
                try
                {
                    if (Directory.Exists(dir))
                    {
                        foreach (var f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories)) File.SetAttributes(f, FileAttributes.Normal);
                        Directory.Delete(dir, true);
                    }
                    return;
                }
                catch (Exception)
                {
                    if (i >= 12) throw;
                    Thread.Sleep(500);
                }
            }
        }

        public static string FindStatscc()
        {
            foreach (var p in new[] {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "stats.cc", "stats.cc.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "stats.cc", "stats.cc.exe") })
                if (File.Exists(p)) return p;
            return null;
        }

        // The record of what was installed, read by the uninstaller: key=value lines.
        public static Dictionary<string, List<string>> ReadIni(string file)
        {
            var d = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            if (!File.Exists(file)) return d;
            foreach (var line in File.ReadAllLines(file, Encoding.UTF8))
            {
                int i = line.IndexOf('=');
                if (i <= 0) continue;
                string k = line.Substring(0, i).Trim(), v = line.Substring(i + 1).Trim();
                List<string> list;
                if (!d.TryGetValue(k, out list)) d[k] = list = new List<string>();
                list.Add(v);
            }
            return d;
        }

        public static string First(Dictionary<string, List<string>> ini, string key)
        {
            List<string> l;
            return ini.TryGetValue(key, out l) && l.Count > 0 ? l[0] : null;
        }
    }
}
