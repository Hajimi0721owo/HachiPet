using System;
using System.ComponentModel;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using MouseKind = Microsoft.Web.WebView2.Core.CoreWebView2MouseEventKind;
using MouseKeys = Microsoft.Web.WebView2.Core.CoreWebView2MouseEventVirtualKeys;

namespace HachiPet
{
    internal static class Desktop
    {
        [StructLayout(LayoutKind.Sequential)]
        private struct Rect { public int Left, Top, Right, Bottom; }

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool SystemParametersInfo(uint action, uint param, out Rect rect, uint flags);
        [DllImport("user32.dll")] internal static extern uint GetDpiForSystem();
        [DllImport("user32.dll")] internal static extern uint GetDpiForWindow(IntPtr window);
        [DllImport("user32.dll")] internal static extern short GetAsyncKeyState(int key);
        [DllImport("user32.dll")] internal static extern IntPtr WindowFromPoint(Point point);
        [DllImport("user32.dll")] internal static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] internal static extern bool DestroyIcon(IntPtr icon);
        [DllImport("user32.dll")] internal static extern IntPtr SendMessage(IntPtr window, int msg, IntPtr keys, IntPtr pos);
        [DllImport("user32.dll", SetLastError = true)]
        internal static extern bool SetLayeredWindowAttributes(IntPtr window, uint color, byte alpha, uint flags);

        public static Rectangle WorkArea()
        {
            Rect rect;
            if (!SystemParametersInfo(0x0030, 0, out rect, 0)) // SPI_GETWORKAREA, primary monitor
                throw new Win32Exception();
            return Rectangle.FromLTRB(rect.Left, rect.Top, rect.Right, rect.Bottom);
        }

        [DllImport("user32.dll")] internal static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] internal static extern int GetClassName(IntPtr hwnd, System.Text.StringBuilder name, int length);
        internal const int ExStyle = -20, Transparent = 0x20, NoActivate = 0x08000000;
        [DllImport("user32.dll", SetLastError = true)]
        private static extern int GetWindowLong(IntPtr hwnd, int index);
        [DllImport("user32.dll", SetLastError = true)]
        private static extern int SetWindowLong(IntPtr hwnd, int index, int value);
        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int width, int height, uint flags);
        [DllImport("kernel32.dll", ExactSpelling = true)]
        private static extern void SetLastError(uint error);
        [DllImport("user32.dll")] internal static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hwnd, out Rect bounds);

        // NOMOVE | NOSIZE | NOZORDER | NOACTIVATE | FRAMECHANGED | NOOWNERZORDER
        private const uint KeepLayoutAndFocus = 0x01 | 0x02 | 0x04 | 0x10 | 0x20 | 0x200;

        // .NET Framework does not clear the thread error before P/Invoke.
        // Zero is a valid extended style and a valid previous style on a write.
        internal static bool TryReadStyle(IntPtr window, out int style)
        {
            SetLastError(0);
            style = GetWindowLong(window, ExStyle);
            return style != 0 || Marshal.GetLastWin32Error() == 0;
        }

        private static bool TryWriteStyle(IntPtr window, int style)
        {
            SetLastError(0);
            int previous = SetWindowLong(window, ExStyle, style);
            if (previous == 0 && Marshal.GetLastWin32Error() != 0) return false;
            int current;
            return TryReadStyle(window, out current) && current == style;
        }

        // Check the root of the hit, not the owner of a popup. The composition
        // viewport can extend a few scaled pixels below the taskbar (see Arrange).
        internal static IntPtr BrowserInputRoot(IntPtr hit, uint browserPid, Rectangle area, int margin)
        {
            if (browserPid == 0 || hit == IntPtr.Zero || area.Width <= 0 || area.Height <= 0)
                return IntPtr.Zero;
            const uint Root = 2; // GA_ROOT
            IntPtr root = GetAncestor(hit, Root);
            uint pid;
            if (root == IntPtr.Zero || GetWindowThreadProcessId(root, out pid) == 0 ||
                pid != browserPid || !IsWindowVisible(root)) return IntPtr.Zero;

            Rect rect;
            if (!GetWindowRect(root, out rect) || rect.Right <= rect.Left || rect.Bottom <= rect.Top ||
                Math.Abs((long)rect.Left - area.Left) > margin || Math.Abs((long)rect.Top - area.Top) > margin ||
                Math.Abs((long)rect.Right - area.Right) > margin || Math.Abs((long)rect.Bottom - area.Bottom) > margin)
                return IntPtr.Zero;

            var name = new System.Text.StringBuilder(128);
            if (GetClassName(root, name, name.Capacity) == 0) return IntPtr.Zero;
            string role = name.ToString();
            return role == "Chrome_WidgetWin_1" || role == "Chrome_WidgetWin_0" ? root : IntPtr.Zero;
        }

        // Called only after the same root intercepted separated blank points.
        // Revalidate before the write in case WebView2 replaced its input window.
        internal static bool TryMakeWebViewClickThrough(IntPtr window, uint browserPid, Rectangle area, int margin)
        {
            int style;
            if (window == IntPtr.Zero || !TryReadStyle(window, out style) ||
                BrowserInputRoot(window, browserPid, area, margin) != window) return false;
            if ((style & Transparent) == 0 && !TryWriteStyle(window, style | Transparent)) return false;

            // Also retry notification if an earlier write succeeded but its frame refresh failed.
            const uint AsyncWindowPos = 0x4000;
            if (!SetWindowPos(window, IntPtr.Zero, 0, 0, 0, 0, KeepLayoutAndFocus | AsyncWindowPos))
                return false;
            int current;
            return TryReadStyle(window, out current) && (current & Transparent) != 0;
        }

        internal static void ResetLayer(IntPtr window, bool display)
        {
            const int Layered = 0x80000;
            int style;
            if (!TryReadStyle(window, out style)) throw new Win32Exception();
            style |= NoActivate | Layered;
            style = display ? style | Transparent : style & ~Transparent;
            if (!TryWriteStyle(window, style) ||
                !SetLayeredWindowAttributes(window, 0, display ? (byte)255 : (byte)1, 2) ||
                !SetWindowPos(window, IntPtr.Zero, 0, 0, 0, 0, KeepLayoutAndFocus))
                throw new Win32Exception();
        }

#if SELFTEST
        // Keep the diagnostic sweep broad so new or unexpected WebView windows fail the grid.
        private delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
        [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);

        private static bool OwnedBy(IntPtr hwnd, uint pid)
        {
            uint owner;
            return hwnd != IntPtr.Zero && GetWindowThreadProcessId(hwnd, out owner) != 0 && owner == pid;
        }

        internal static bool IsBrowserWindow(IntPtr hit, uint browserPid)
        {
            if (browserPid == 0 || hit == IntPtr.Zero) return false;
            if (OwnedBy(hit, browserPid)) return true;
            const uint Root = 2; // GA_ROOT, not the owner of a popup.
            IntPtr root = GetAncestor(hit, Root);
            return root != hit && OwnedBy(root, browserPid);
        }

        internal static bool VisitBrowserWindows(uint browserPid, Action<IntPtr, string> visit)
        {
            if (browserPid == 0) return false;
            return EnumWindows(delegate(IntPtr hwnd, IntPtr context)
            {
                if (!OwnedBy(hwnd, browserPid)) return true;
                var cls = new System.Text.StringBuilder(128);
                if (GetClassName(hwnd, cls, cls.Capacity) == 0) return true;
                string name = cls.ToString();
                if (name.StartsWith("Chrome_", StringComparison.Ordinal)) visit(hwnd, name);
                return true;
            }, IntPtr.Zero);
        }
#endif
    }

    // Only the initial vtable entries used here, in dcomp.h order. The WebView
    // supplies its own surfaces, so no D3D device or frame copies are required.
    [ComImport, Guid("C37EA93A-E7AA-450D-B16F-9746CB0407F3"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IDCompositionDevice
    {
        void Commit();
        void WaitForCommitCompletion();
        void GetFrameStatistics(IntPtr statistics);
        void CreateTargetForHwnd(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool topmost, out IDCompositionTarget target);
        void CreateVisual(out IDCompositionVisual visual);
    }

    [ComImport, Guid("EACDD04C-117E-4E17-88F4-D1B12B0E3D89"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IDCompositionTarget
    {
        void SetRoot(IDCompositionVisual visual);
    }

    [ComImport, Guid("4D93059D-097B-4651-9A60-F0F25116E2F3"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IDCompositionVisual { }

    internal sealed class Composition : IDisposable
    {
        [DllImport("dcomp.dll", PreserveSig = false)]
        private static extern void DCompositionCreateDevice2(IntPtr renderingDevice, ref Guid iid, out IDCompositionDevice device);

        private IDCompositionDevice device;
        private IDCompositionTarget target;
        private IDCompositionVisual root;

        internal Composition(IntPtr hwnd, CoreWebView2CompositionController controller)
        {
            Guid id = typeof(IDCompositionDevice).GUID;
            DCompositionCreateDevice2(IntPtr.Zero, ref id, out device);
            device.CreateTargetForHwnd(hwnd, true, out target);
            device.CreateVisual(out root);
            target.SetRoot(root);
            controller.RootVisualTarget = root;
            device.Commit();
        }

        public void Dispose()
        {
            target.SetRoot(null);
            device.Commit();
            Marshal.ReleaseComObject(root);
            Marshal.ReleaseComObject(target);
            Marshal.ReleaseComObject(device);
        }
    }

    internal class FloatingWindow : Form
    {
        protected const int Layered = 0x80000;
        internal FloatingWindow()
        {
            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            ShowInTaskbar = false;
            TopMost = true;
        }

        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams
        {
            get
            {
                var p = base.CreateParams;
                p.ExStyle |= 0x08000000 | 0x80; // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
                return p;
            }
        }

        protected override void WndProc(ref Message message)
        {
            if (message.Msg == 0x21) // WM_MOUSEACTIVATE
            {
                message.Result = new IntPtr(3); // MA_NOACTIVATE: still deliver the click
                return;
            }
            base.WndProc(ref message);
        }
    }

    // One stationary composition surface. Only the small mouse layer captures input.
    internal sealed class DisplayLayout
    {
        internal readonly Rectangle Bounds;
        internal readonly Rectangle[] WorkAreas;
        private readonly Rectangle[] monitors;

        internal static DisplayLayout Capture(bool primaryOnly)
        {
            var screens = Screen.AllScreens;
            if (primaryOnly || screens.Length == 1)
            {
                var area = Desktop.WorkArea();
                return new DisplayLayout(new[] { area }, new[] { area });
            }
            var ordered = new List<Screen> { Screen.PrimaryScreen };
            foreach (var screen in screens)
                if (!screen.Primary) ordered.Add(screen);
            return new DisplayLayout(ordered.ConvertAll(s => s.Bounds).ToArray(),
                ordered.ConvertAll(s => s.WorkingArea).ToArray());
        }

        internal DisplayLayout(Rectangle[] frames, Rectangle[] areas)
        {
            Bounds = frames[0];
            foreach (var frame in frames) Bounds = Rectangle.Union(Bounds, frame);
            monitors = Array.ConvertAll(frames, Relative);
            WorkAreas = Array.ConvertAll(areas, Relative);
        }

        private Rectangle Relative(Rectangle rect)
        {
            rect.Offset(-Bounds.Left, -Bounds.Top);
            return rect;
        }

        private static double[] Css(Rectangle r, double scale)
        {
            return new[] { r.X / scale, r.Y / scale, r.Width / scale, r.Height / scale };
        }

        internal double[][][] Screens(double scale)
        {
            if (monitors.Length == 1) return null;
            var result = new double[monitors.Length][][];
            for (int i = 0; i < result.Length; i++)
                result[i] = new[] { Css(monitors[i], scale), Css(WorkAreas[i], scale) };
            return result;
        }

        // A bounding rectangle can include gaps between monitors and taskbars.
        internal Rectangle[] ClipHits(Rectangle[] boxes, ref Rectangle bounds)
        {
            if (monitors.Length == 1 || boxes.Length == 0) return boxes;
            var clipped = new List<Rectangle>();
            bounds = Rectangle.Empty;
            foreach (var box in boxes)
                foreach (var area in WorkAreas)
                {
                    var part = Rectangle.Intersect(box, area);
                    if (part.Width <= 0 || part.Height <= 0) continue;
                    clipped.Add(part);
                    bounds = bounds.IsEmpty ? part : Rectangle.Union(bounds, part);
                }
            return clipped.ToArray();
        }
    }

    // Rectangles arrive in CSS pixels. The viewport and Win32 input use physical pixels.
    internal static class HitLayout
    {
        internal const int MaxRects = 32;

        internal static bool Fits(Rectangle bounds, Size area)
        {
            return (long)bounds.Width * bounds.Height * 2 <= (long)area.Width * area.Height;
        }

        internal static Rectangle[] Clip(double[][] rects, Size area, double scale, out Rectangle bounds)
        {
            bounds = Rectangle.Empty;
            if (rects == null || rects.Length > MaxRects || !(scale > 0) || double.IsInfinity(scale))
                return new Rectangle[0];
            var boxes = new Rectangle[rects.Length];
            for (int i = 0; i < rects.Length; i++)
            {
                var r = rects[i];
                if (r == null || r.Length != 4 || !(r[2] > 0 && r[3] > 0) ||
                    Array.Exists(r, v => double.IsInfinity(v) || double.IsNaN(v))) continue;
                double left = Math.Max(0, Math.Floor(r[0] * scale));
                double top = Math.Max(0, Math.Floor(r[1] * scale));
                double right = Math.Min(area.Width, Math.Ceiling((r[0] + r[2]) * scale));
                double bottom = Math.Min(area.Height, Math.Ceiling((r[1] + r[3]) * scale));
                if (!(right > left && bottom > top)) continue;
                var box = Rectangle.FromLTRB((int)left, (int)top, (int)right, (int)bottom);
                boxes[i] = box;
                bounds = bounds.IsEmpty ? box : Rectangle.Union(bounds, box);
            }
            if (bounds.IsEmpty) return new Rectangle[0];
            if (Fits(bounds, area)) return boxes;
            // pet.js sends the head first. A stretched body must not disable the head.
            bounds = boxes[0];
            if (!bounds.IsEmpty && Fits(bounds, area)) return new[] { bounds };
            bounds = Rectangle.Empty;
            return new Rectangle[0];
        }

        internal static Point ViewportPoint(Point local, Point windowOrigin, Point workOrigin)
        {
            return new Point(local.X + windowOrigin.X - workOrigin.X, local.Y + windowOrigin.Y - workOrigin.Y);
        }
    }

    // Small owned window with the union of the actual hit rectangles as its region.
    internal sealed class MouseWindow : FloatingWindow
    {
        internal const int MoveMouse = 0x200, LeftDown = 0x201, LeftUp = 0x202;
        private const int RightDown = 0x204, RightUp = 0x205;
        private readonly CoreWebView2CompositionController controller;
        private readonly Timer drag = new Timer { Interval = 15 };
        private readonly bool test;
        private Point last;
        private bool held;
        private double[][] rects = new double[0][];
        private double scale;
        private DisplayLayout layout;
        private Rectangle[] boxes = new Rectangle[0];
        private bool presented;
        internal bool Dragging { get { return held; } }
        internal bool Empty { get { return boxes.Length == 0; } }
        internal double[][] LastHits { get { return rects; } }

        internal MouseWindow(CoreWebView2CompositionController controller, bool test)
        {
            this.controller = controller;
            this.test = test;
            BackColor = Color.Black;
            Opacity = 1.0 / 255.0; // alpha zero would make even the hit region click-through
            Cursor = Cursors.Hand;
            drag.Tick += delegate
            {
                // A non-foreground window can lose mouse delivery outside its bounds.
                Point p = ToViewport(PointToClient(Cursor.Position));
                if ((Desktop.GetAsyncKeyState(1) & 0x8000) == 0) ReleaseAt(p);
                else if (p != last) MoveTo(p);
            };
        }

        internal void LayoutFor(DisplayLayout next, double dpiScale, bool reset)
        {
            if (held) ReleaseAt(last);
            layout = next;
            scale = dpiScale;
            SetHits(reset ? null : rects);
        }

        internal void SetHits(double[][] next)
        {
            rects = next != null && next.Length <= HitLayout.MaxRects ? next : new double[0][];
            if (held) return;
            Rectangle bounds;
            boxes = HitLayout.Clip(rects, layout.Bounds.Size, scale, out bounds);
            boxes = layout.ClipHits(boxes, ref bounds);
            if (bounds.IsEmpty) Hide();
            var region = new Region();
            region.MakeEmpty();
            foreach (var box in boxes)
                if (!box.IsEmpty) region.Union(box);
            // WinForms can round up very small forms. Trust the resulting origin, not its requested size.
            if (bounds.IsEmpty) bounds.Size = new Size(1, 1);
            bounds.Offset(layout.Bounds.Location);
            if (Bounds != bounds) Bounds = bounds;
            region.Translate(layout.Bounds.Left - Left, layout.Bounds.Top - Top);
            Region = region;
            if (presented && !Empty && !Visible) Show();
        }

        internal void Present(bool show)
        {
            presented = show;
            if (show && !Empty) Show();
            else Hide();
        }

        private Point ToViewport(Point local)
        {
            return HitLayout.ViewportPoint(local, Location, layout.Bounds.Location);
        }

        internal bool Accepts(Point screen)
        {
            if (!Visible || !Bounds.Contains(screen)) return false;
            screen.Offset(-layout.Bounds.Left, -layout.Bounds.Top);
            foreach (var box in boxes)
                if (box.Contains(screen)) return true;
            return false;
        }

        private void MoveTo(Point p)
        {
            last = p;
            controller.SendMouseInput(MouseKind.Move, held ? MouseKeys.LeftButton : MouseKeys.None, 0, p);
        }

        private void ReleaseAt(Point p)
        {
            if (!held) return;
            drag.Stop();
            held = false;
            if (Capture) Capture = false;
            controller.SendMouseInput(MouseKind.LeftButtonUp, MouseKeys.None, 0, p);
            SetHits(rects);
        }

        internal void CancelDrag() { ReleaseAt(last); }

        protected override void WndProc(ref Message m)
        {
            if (controller != null && m.Msg >= MoveMouse && m.Msg <= 0x206)
            {
                int pos = unchecked((int)m.LParam.ToInt64());
                Point local = new Point((short)pos, (short)(pos >> 16));
                Point p = ToViewport(local);
                switch (m.Msg)
                {
                    case MoveMouse: MoveTo(p); break;
                    case LeftDown:
                    case 0x203: // WM_LBUTTONDBLCLK
                        if (held || !Accepts(PointToScreen(local))) return;
                        MoveTo(p);
                        held = true;
                        if (!test)
                        {
                            Capture = true;
                            drag.Start();
                        }
                        controller.SendMouseInput(MouseKind.LeftButtonDown, MouseKeys.LeftButton, 0, p);
                        break;
                    case LeftUp: ReleaseAt(p); break;
                    case RightDown:
                    case 0x206:
                        controller.SendMouseInput(MouseKind.RightButtonDown, MouseKeys.RightButton, 0, p);
                        break;
                    case RightUp:
                        controller.SendMouseInput(MouseKind.RightButtonUp, MouseKeys.None, 0, p);
                        break;
                }
                return;
            }
            if (m.Msg == 0x1F || m.Msg == 0x215) CancelDrag(); // WM_CANCELMODE, WM_CAPTURECHANGED
            base.WndProc(ref m);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) drag.Dispose();
            base.Dispose(disposing);
        }
    }
}
