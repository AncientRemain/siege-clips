// siege-audio: rolling audio buffer for Siege Clips.
//
// Records what this PC plays (WASAPI loopback of the default speakers) and, with --mic, the default
// microphone, into folders of 1-second chunks:
//   <dir>\sys\<startMs>_<rate>_<frames>.f32      float32 stereo, interleaved
//   <dir>\mic\<startMs>_<rate>_<frames>.f32
// startMs is the wall-clock time (Unix ms, 3 decimals) of the chunk's first frame, taken from the
// packet's QPC timestamp, so chunks line up with video by time rather than by sample count.
// Chunks older than --keep seconds are deleted. Exits when stdin closes.
//
//   siege-audio.exe --dir <folder> [--keep 600] [--mic]
// Build: csc /nologo /optimize /target:exe /out:siege-audio.exe siege-audio.cs
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace SiegeAudio
{
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumeratorCom { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
        [PreserveSig] int OpenPropertyStore(int access, out IntPtr props);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetState(out int state);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient
    {
        [PreserveSig] int Initialize(int shareMode, int streamFlags, long bufferDuration, long periodicity, IntPtr format, IntPtr sessionGuid);
        [PreserveSig] int GetBufferSize(out uint frames);
        [PreserveSig] int GetStreamLatency(out long latency);
        [PreserveSig] int GetCurrentPadding(out uint padding);
        [PreserveSig] int IsFormatSupported(int shareMode, IntPtr format, out IntPtr closest);
        [PreserveSig] int GetMixFormat(out IntPtr format);
        [PreserveSig] int GetDevicePeriod(out long defaultPeriod, out long minPeriod);
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        [PreserveSig] int Reset();
        [PreserveSig] int SetEventHandle(IntPtr handle);
        [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioCaptureClient
    {
        [PreserveSig] int GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong devicePosition, out ulong qpcPosition);
        [PreserveSig] int ReleaseBuffer(uint frames);
        [PreserveSig] int GetNextPacketSize(out uint frames);
    }

    // Writes 1-second chunks. A chunk ends early when the next packet does not continue it in time.
    class ChunkWriter
    {
        readonly string dir;
        FileStream fs;
        double startMs, endMs, lastEndMs;
        int rate;
        long frames;
        byte[] bytes = new byte[0];

        public ChunkWriter(string dir) { this.dir = dir; }
        public bool IsOpen { get { return fs != null; } }
        public double LastEndMs { get { return fs != null ? endMs : lastEndMs; } }

        public void Write(float[] samples, int count, double atMs, int sampleRate)
        {
            if (count <= 0) return;
            if (fs != null && (sampleRate != rate || Math.Abs(atMs - endMs) > 15)) Close();
            if (fs == null)
            {
                startMs = atMs; rate = sampleRate; frames = 0;
                fs = new FileStream(Path.Combine(dir, "current.part"), FileMode.Create, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete);
            }
            int n = count * 8;
            if (bytes.Length < n) bytes = new byte[n];
            Buffer.BlockCopy(samples, 0, bytes, 0, n);
            fs.Write(bytes, 0, n);
            frames += count;
            endMs = startMs + frames * 1000.0 / rate;
            if (frames >= rate) Close();
        }

        public void Close()
        {
            if (fs == null) return;
            fs.Close();
            fs = null;
            lastEndMs = endMs;
            string name = string.Format(CultureInfo.InvariantCulture, "{0:F3}_{1}_{2}.f32", startMs, rate, frames);
            try { File.Move(Path.Combine(dir, "current.part"), Path.Combine(dir, name)); }
            catch (Exception e) { Program.Log("rename failed " + e.Message); }
        }
    }

    class CaptureStream
    {
        const int CLSCTX_ALL = 23;
        const int AUDCLNT_SHAREMODE_SHARED = 0;
        const int AUDCLNT_STREAMFLAGS_LOOPBACK = 0x00020000;
        const int AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM = unchecked((int)0x80000000);
        const int AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY = 0x08000000;
        const uint AUDCLNT_BUFFERFLAGS_SILENT = 0x2;
        const uint AUDCLNT_BUFFERFLAGS_TIMESTAMP_ERROR = 0x4;
        static readonly Guid IID_IAudioClient = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");
        static readonly Guid IID_IAudioCaptureClient = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");
        static readonly Guid FLOAT_SUBTYPE = new Guid("00000003-0000-0010-8000-00aa00389b71");

        readonly string name;
        readonly bool loopback;
        readonly ChunkWriter writer;
        float[] samples = new float[0];
        byte[] raw = new byte[0];

        public CaptureStream(string name, bool loopback, string dir)
        {
            this.name = name; this.loopback = loopback; writer = new ChunkWriter(dir);
        }

        public void Run()
        {
            while (!Program.Quit)
            {
                try { Capture(); }
                catch (Exception e) { Program.Log(name + " error " + e.Message); }
                try { writer.Close(); } catch { }
                if (!Program.Quit) Thread.Sleep(1000); // device changed or vanished: try again
            }
            try { writer.Close(); } catch { }
        }

        static void Check(int hr, string what) { if (hr < 0) throw new Exception(what + " failed 0x" + hr.ToString("X8")); }

        void Capture()
        {
            var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
            int flow = loopback ? 0 : 1; // eRender / eCapture
            IMMDevice device;
            Check(enumerator.GetDefaultAudioEndpoint(flow, 0, out device), "GetDefaultAudioEndpoint");
            string deviceId; device.GetId(out deviceId);

            object o; var iid = IID_IAudioClient;
            Check(device.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o), "Activate");
            var client = (IAudioClient)o;

            IntPtr mix;
            Check(client.GetMixFormat(out mix), "GetMixFormat");
            int tag = Marshal.ReadInt16(mix, 0) & 0xFFFF;
            int channels = Marshal.ReadInt16(mix, 2);
            int rate = Marshal.ReadInt32(mix, 4);
            int bits = Marshal.ReadInt16(mix, 14);
            bool isFloat = tag == 3;
            if (tag == 0xFFFE)
            {
                var sub = new byte[16]; Marshal.Copy(mix + 24, sub, 0, 16);
                isFloat = new Guid(sub) == FLOAT_SUBTYPE;
            }

            const long bufferHns = 2000000; // 200 ms
            int baseFlags = loopback ? AUDCLNT_STREAMFLAGS_LOOPBACK : 0;
            int hr = client.Initialize(AUDCLNT_SHAREMODE_SHARED, baseFlags, bufferHns, 0, mix, IntPtr.Zero);
            if (hr < 0)
            {
                // Some drivers refuse their own mix format; ask Windows to convert to float stereo 48 kHz.
                Program.Log(name + " init with mix format failed 0x" + hr.ToString("X8") + ", trying converted float");
                Check(device.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o), "Activate");
                client = (IAudioClient)o;
                IntPtr fmt = Marshal.AllocCoTaskMem(18);
                Marshal.WriteInt16(fmt, 0, 3); Marshal.WriteInt16(fmt, 2, 2); Marshal.WriteInt32(fmt, 4, 48000);
                Marshal.WriteInt32(fmt, 8, 48000 * 8); Marshal.WriteInt16(fmt, 12, 8); Marshal.WriteInt16(fmt, 14, 32); Marshal.WriteInt16(fmt, 16, 0);
                Check(client.Initialize(AUDCLNT_SHAREMODE_SHARED, baseFlags | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, bufferHns, 0, fmt, IntPtr.Zero), "Initialize(converted)");
                channels = 2; rate = 48000; bits = 32; isFloat = true;
            }
            Program.Log(name + " format " + rate + " Hz " + channels + " ch " + bits + "-bit " + (isFloat ? "float" : "int"));

            object c; var iidc = IID_IAudioCaptureClient;
            Check(client.GetService(ref iidc, out c), "GetService");
            var capture = (IAudioCaptureClient)c;
            Check(client.Start(), "Start");
            Console.Out.WriteLine("ready " + name + " " + rate);
            Console.Out.Flush();

            var lastDeviceCheck = Environment.TickCount;
            while (!Program.Quit)
            {
                uint next;
                hr = capture.GetNextPacketSize(out next);
                if (hr < 0) throw new Exception("device lost 0x" + hr.ToString("X8"));
                if (next == 0)
                {
                    // Nothing playing: keep time with silence so the buffer has no holes.
                    double now = Program.NowMs();
                    double from = writer.LastEndMs;
                    if (from <= 0 || now - from > 1000) from = now - 20;
                    if (now - from > 30)
                    {
                        int n = (int)Math.Min((now - 10 - from) * rate / 1000.0, rate / 10);
                        WriteFrames(IntPtr.Zero, n, 0, false, 0, from, rate);
                    }
                    if (Environment.TickCount - lastDeviceCheck > 1500)
                    {
                        lastDeviceCheck = Environment.TickCount;
                        IMMDevice nowDev; string nowId = null;
                        if (enumerator.GetDefaultAudioEndpoint(flow, 0, out nowDev) >= 0) nowDev.GetId(out nowId);
                        if (nowId != null && nowId != deviceId) { Program.Log(name + " default device changed"); break; }
                    }
                    Thread.Sleep(5);
                    continue;
                }
                IntPtr data; uint frames, bflags; ulong pos, qpc;
                Check(capture.GetBuffer(out data, out frames, out bflags, out pos, out qpc), "GetBuffer");
                double at = (bflags & AUDCLNT_BUFFERFLAGS_TIMESTAMP_ERROR) != 0 || qpc == 0
                    ? (writer.LastEndMs > 0 ? writer.LastEndMs : Program.NowMs())
                    : Program.WallFromQpc100ns(qpc);
                bool silent = (bflags & AUDCLNT_BUFFERFLAGS_SILENT) != 0;
                WriteFrames(silent ? IntPtr.Zero : data, (int)frames, channels, isFloat, bits, at, rate);
                capture.ReleaseBuffer(frames);
            }
            client.Stop();
        }

        // Converts one buffer to float stereo and hands it to the chunk writer.
        void WriteFrames(IntPtr data, int frames, int channels, bool isFloat, int bits, double atMs, int rate)
        {
            if (frames <= 0) return;
            int n = frames * 2;
            if (samples.Length < n) samples = new float[n];
            if (data == IntPtr.Zero) Array.Clear(samples, 0, n);
            else
            {
                int bytesPer = bits / 8;
                int stride = channels * bytesPer;
                int len = frames * stride;
                if (raw.Length < len) raw = new byte[len];
                Marshal.Copy(data, raw, 0, len);
                for (int f = 0; f < frames; f++)
                {
                    float l = Sample(raw, f * stride, isFloat, bits);
                    float r = channels > 1 ? Sample(raw, f * stride + bytesPer, isFloat, bits) : l;
                    if (channels >= 6)
                    {
                        // 5.1 / 7.1: fold centre and surrounds into stereo
                        float centre = Sample(raw, f * stride + 2 * bytesPer, isFloat, bits) * 0.707f;
                        float sl = Sample(raw, f * stride + 4 * bytesPer, isFloat, bits) * 0.5f;
                        float sr = Sample(raw, f * stride + 5 * bytesPer, isFloat, bits) * 0.5f;
                        l = (l + centre + sl) * 0.6f; r = (r + centre + sr) * 0.6f;
                    }
                    samples[f * 2] = l; samples[f * 2 + 1] = r;
                }
            }
            writer.Write(samples, frames, atMs, rate);
        }

        static float Sample(byte[] b, int i, bool isFloat, int bits)
        {
            if (isFloat) return bits == 64 ? (float)BitConverter.ToDouble(b, i) : BitConverter.ToSingle(b, i);
            if (bits == 16) return BitConverter.ToInt16(b, i) / 32768f;
            if (bits == 24) return ((b[i] << 8 | b[i + 1] << 16 | b[i + 2] << 24) >> 8) / 8388608f;
            if (bits == 32) return BitConverter.ToInt32(b, i) / 2147483648f;
            return 0;
        }
    }

    static class Program
    {
        [DllImport("kernel32.dll")] static extern void GetSystemTimePreciseAsFileTime(out long fileTime);

        public static volatile bool Quit;
        static double baseWallMs, baseQpc100ns;
        static readonly object clockLock = new object();

        public static void Log(string s) { try { Console.Error.WriteLine(s); Console.Error.Flush(); } catch { } }

        public static double NowMs()
        {
            long ft; GetSystemTimePreciseAsFileTime(out ft);
            return (ft - 116444736000000000L) / 10000.0;
        }

        static double Qpc100ns() { return Stopwatch.GetTimestamp() * (10000000.0 / Stopwatch.Frequency); }

        // Pairs the wall clock with QPC; repeated every minute so clock adjustments carry over.
        static void Calibrate()
        {
            double bestSpan = double.MaxValue, wall = 0, qpc = 0;
            for (int i = 0; i < 7; i++)
            {
                double a = Qpc100ns(); double w = NowMs(); double b = Qpc100ns();
                if (b - a < bestSpan) { bestSpan = b - a; wall = w; qpc = (a + b) / 2; }
            }
            lock (clockLock) { baseWallMs = wall; baseQpc100ns = qpc; }
        }

        public static double WallFromQpc100ns(ulong qpc)
        {
            lock (clockLock) return baseWallMs + (qpc - baseQpc100ns) / 10000.0;
        }

        static int Main(string[] args)
        {
            string dir = null; int keep = 600; bool mic = false;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--dir" && i + 1 < args.Length) dir = args[++i];
                else if (args[i] == "--keep" && i + 1 < args.Length) keep = int.Parse(args[++i], CultureInfo.InvariantCulture);
                else if (args[i] == "--mic") mic = true;
            }
            if (dir == null) { Log("usage: siege-audio --dir <folder> [--keep 600] [--mic]"); return 2; }
            Calibrate();

            var watcher = new Thread(() => { try { var s = Console.OpenStandardInput(); var b = new byte[64]; while (s.Read(b, 0, b.Length) > 0) { } } catch { } Quit = true; });
            watcher.IsBackground = true;
            watcher.Start();

            var threads = new System.Collections.Generic.List<Thread>();
            var names = mic ? new[] { "sys", "mic" } : new[] { "sys" };
            foreach (var name in names)
            {
                string sub = Path.Combine(dir, name);
                Directory.CreateDirectory(sub);
                try { File.Delete(Path.Combine(sub, "current.part")); } catch { }
                var st = new CaptureStream(name, name == "sys", sub);
                var t = new Thread(st.Run); t.IsBackground = true; t.Start();
                threads.Add(t);
            }

            int ticks = 0;
            while (!Quit)
            {
                Thread.Sleep(500);
                if (++ticks % 120 == 0) Calibrate();
                if (ticks % 10 == 0)
                {
                    double cutoff = NowMs() - keep * 1000.0;
                    foreach (var name in names) Prune(Path.Combine(dir, name), cutoff);
                }
            }
            foreach (var t in threads) t.Join(2000);
            return 0;
        }

        static void Prune(string sub, double cutoff)
        {
            try
            {
                foreach (var f in Directory.GetFiles(sub, "*.f32"))
                {
                    string n = Path.GetFileNameWithoutExtension(f);
                    int us = n.IndexOf('_');
                    double start;
                    if (us > 0 && double.TryParse(n.Substring(0, us), NumberStyles.Float, CultureInfo.InvariantCulture, out start) && start + 2000 < cutoff)
                    {
                        try { File.Delete(f); } catch { }
                    }
                }
            }
            catch { }
        }
    }
}
