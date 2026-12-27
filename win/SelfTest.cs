using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace HachiPet
{
    internal sealed partial class Pet
    {
        private void Log(string line)
        {
            File.AppendAllText(Path.Combine(shots, "selftest.txt"), line + Environment.NewLine);
        }

        partial void RoutingLog(string action, string layer)
        {
            if (shots == null) return;
            try
            {
                File.AppendAllText(Path.Combine(shots, "routing.log"), Diagnostic.Routing(action, layer) + Environment.NewLine);
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }

        private void Check(string title, bool ok)
        {
            Log((ok ? "PASS " : "FAIL ") + title);
            if (!ok) exitCode = 1;
        }

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentProcessId();

        private void CheckHit(string title, bool ok, IntPtr hit)
        {
            Check(title, ok);
            if (!ok) LogHit(hit);
        }

        // Record only ownership and transparency, never an external process or window name.
        private void LogHit(IntPtr hit)
        {
            uint pid;
            if (hit == IntPtr.Zero || Desktop.GetWindowThreadProcessId(hit, out pid) == 0)
            {
                Log(Diagnostic.Hit(null, null));
                return;
            }
            int flags;
            bool? transparent = Desktop.TryReadStyle(hit, out flags) ?
                (bool?)((flags & Desktop.Transparent) != 0) : null;
            Log(Diagnostic.Hit(pid == GetCurrentProcessId(), transparent));
        }

        private async Task<double> Number(string script)
        {
            string result = await web.ExecuteScriptAsync(script);
            if (result == "null") throw new InvalidDataException("Expected a number from " + script);
            return json.Deserialize<double>(result);
        }

        private async Task<bool> WaitFor(string condition, int timeout = 2500, Func<bool> hostReady = null)
        {
            Stopwatch clock = Stopwatch.StartNew();
            bool pendingMessage = false;
            do
            {
                // ExecuteScriptAsync and WebMessageReceived complete independently.
                // Require both sides to agree in one poll, within the original deadline.
                if (await web.ExecuteScriptAsync("Boolean(" + condition + ")") == "true")
                {
                    if (hostReady == null || hostReady()) return true;
                    if (!pendingMessage)
                        Log("Waiting for host message, toy=" + state.toy +
                            ", pointer=" + wantPointer + ", interval=" + pointer.Interval);
                    pendingMessage = true;
                }
                await Task.Delay(50);
            } while (clock.ElapsedMilliseconds < timeout);
            return false;
        }

        private async Task Shot(string name)
        {
            using (var stream = new MemoryStream())
            {
                await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
                stream.Position = 0;
                using (var frame = new Bitmap(stream))
                {
                    if (frame.Width != ClientSize.Width || frame.Height < ClientSize.Height)
                        throw new InvalidDataException("Unexpected capture size " + frame.Size);
                    using (var image = frame.Clone(ClientRectangle, System.Drawing.Imaging.PixelFormat.Format32bppArgb))
                    {
                        image.Save(Path.Combine(shots, name + ".png"), System.Drawing.Imaging.ImageFormat.Png);
                        CheckPixels(name, image);
                    }
                }
            }
        }

        private void CheckPixels(string name, Bitmap image)
        {
            // Check more than the corners: a completely blank GPU frame must fail.
            int solid = 0, transparent = 0, soft = 0;
            for (int y = 0; y < image.Height; y += 4)
            {
                for (int x = 0; x < image.Width; x += 4)
                {
                    int alpha = image.GetPixel(x, y).A;
                    if (alpha == 0) transparent++;
                    else if (alpha >= 250) solid++;
                    else soft++;
                }
            }
            Check(name + " 有角色、透明背景和半透明像素",
                image.Size == ClientSize && transparent > image.Width * image.Height / 32 &&
                solid > 100 && soft > 5 && image.GetPixel(0, 0).A == 0);
        }

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
        [DllImport("user32.dll")] private static extern IntPtr GetDC(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern int ReleaseDC(IntPtr hwnd, IntPtr dc);
        [DllImport("gdi32.dll")] private static extern uint GetPixel(IntPtr dc, int x, int y);

        private static bool Matches(IntPtr dc, Point p, Color color)
        {
            uint pixel = GetPixel(dc, p.X, p.Y);
            if (pixel == uint.MaxValue) throw new InvalidOperationException("Desktop pixel unavailable");
            return Math.Abs((int)(pixel & 255) - color.R) < 12 &&
                Math.Abs((int)((pixel >> 8) & 255) - color.G) < 12 &&
                Math.Abs((int)((pixel >> 16) & 255) - color.B) < 12;
        }

        // WebView snapshots alone cannot detect an opaque host or a missing DComp tree.
        // Probe just two points over our own panel. Never save desktop pixels.
        private async Task CheckComposition(Point inside, Point outside)
        {
            using (var panel = new FloatingWindow())
            {
                panel.Bounds = Rectangle.FromLTRB(outside.X - 24, inside.Y - 90, inside.X + 80, inside.Y + 40);
                panel.Show();
                if (!SetWindowPos(panel.Handle, Handle, 0, 0, 0, 0, 0x13)) // NOMOVE | NOSIZE | NOACTIVATE
                    throw new InvalidOperationException("Test panel z-order");
                foreach (Color color in new[] { Color.FromArgb(32, 50, 76), Color.FromArgb(204, 240, 214) })
                {
                    panel.BackColor = color;
                    panel.Refresh();
                    await Task.Delay(200);
                    IntPtr panelHit = Desktop.WindowFromPoint(outside);
                    IntPtr petHit = Desktop.WindowFromPoint(inside);
                    bool routed = panelHit == panel.Handle && petHit == mouse.Handle;
                    IntPtr dc = GetDC(IntPtr.Zero);
                    bool composed;
                    try { composed = routed && Matches(dc, outside, color) && !Matches(dc, inside, color); }
                    finally { ReleaseDC(IntPtr.Zero, dc); }
                    CheckHit("桌面合成与穿透 " + color.Name, composed,
                        panelHit != panel.Handle ? panelHit : petHit);
                }
            }
        }

        private Point Pixels(double x, double y)
        {
            return new Point((int)Math.Round(x * scale), (int)Math.Round(y * scale));
        }

        private void SendMouse(int message, double x, double y)
        {
            Point point = mouse.PointToClient(PointToScreen(Pixels(x, y)));
            int packed = (point.X & 0xffff) | (point.Y << 16);
            IntPtr keys = message == MouseWindow.LeftUp ? IntPtr.Zero : new IntPtr(1);
            Desktop.SendMessage(mouse.Handle, message, keys, new IntPtr(packed));
        }

        private async Task Pull(double x, double y, double endX, double endY)
        {
            for (int i = 1; i <= 30; i++)
            {
                double t = i / 30.0;
                SendMouse(MouseWindow.MoveMouse, x + (endX - x) * t, y + (endY - y) * t);
                await Task.Delay(16);
            }
            await Task.Delay(500);
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct WindowRect { public int Left, Top, Right, Bottom; }

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hwnd, out WindowRect rect);

        private void LogBrowserWindows(string phase, uint browserPid)
        {
            var details = new System.Text.StringBuilder();
            int count = 0;
            bool enumerated = Desktop.VisitBrowserWindows(browserPid, delegate(IntPtr hwnd, string name)
            {
                count++;
                WindowRect rect;
                string size = GetWindowRect(hwnd, out rect)
                    ? (rect.Right - rect.Left) + "x" + (rect.Bottom - rect.Top) : "unavailable";
                int style;
                string transparent = Desktop.TryReadStyle(hwnd, out style)
                    ? ((style & Desktop.Transparent) != 0).ToString() : "unavailable";
                details.AppendFormat(" [{0} WS_EX_TRANSPARENT={1}]", size, transparent);
            });
            Log(phase + " browser: count=" + (enumerated ? count.ToString() : "unavailable") + details);
        }

        // Count every same-process hit here, even a single point or an unknown window class.
        private string BlockingLayer(Point point, uint browserPid)
        {
            return BlockingLayer(point, browserPid, Desktop.WindowFromPoint(point));
        }

        private string BlockingLayer(Point point, uint browserPid, IntPtr hit)
        {
            Blockage own = ProbeOwnLayers(point, hit);
            if (own != null) return own.Layer;
            return Desktop.IsBrowserWindow(hit, browserPid) ? "browser" : null;
        }

        private void CheckRoutingGrid(string phase)
        {
            uint browserPid = BrowserPid;
            LogBrowserWindows(phase, browserPid);
            int blank = 0, blocked = 0, browser = 0;
            for (int row = 0; row < 9; row++)
            {
                for (int column = 0; column < 13; column++)
                {
                    var screen = PointToScreen(new Point((2 * column + 1) * Width / 26, (2 * row + 1) * Height / 18));
                    if (mouse.Accepts(screen)) continue;
                    blank++;
                    string layer = BlockingLayer(screen, browserPid);
                    if (layer != null) blocked++;
                    if (layer == "browser") browser++;
                }
            }
            Log(phase + " grid: blank=" + blank + ", blocked=" + blocked + ", browser=" + browser +
                ", input size=" + mouse.Width + "x" + mouse.Height + ", visible=" + mouse.Visible);
            Check(phase + " 空白处穿透且外框不超过工作区一半",
                browserPid != 0 && blank > 58 && blocked == 0 && HitLayout.Fits(mouse.Bounds, ClientSize));
        }

        private async Task CheckCaptureLoss()
        {
            double x = await Number("PET.body.F.x"), y = await Number("PET.body.floor-65");
            SendMouse(MouseWindow.LeftDown, x, y);
            bool pressed = mouse.Dragging && await WaitFor("!!PET.body.pull");
            Desktop.SendMessage(mouse.Handle, 0x215, IntPtr.Zero, IntPtr.Zero);
            Check("丢失捕获后立即松手", pressed && !mouse.Dragging && !mouse.Capture &&
                await WaitFor("!PET.body.pull && PET.body.mode==='sit'"));
            await Task.Delay(300);
            CheckRoutingGrid("丢失捕获");
        }

        private async Task CheckEmptyHits()
        {
            // Pause the isolated page so a breathing animation cannot replace a synthetic frame.
            await web.ExecuteScriptAsync("PET.manual(true)");
            await Task.Delay(200);
            var normal = mouse.LastHits;
            Point head = PointToScreen(Pixels(await Number("PET.body.F.x"), await Number("PET.body.floor-65")));
            IntPtr foreground = Desktop.GetForegroundWindow();
            var huge = new[] { 0.0, 0.0, Width / scale + 1, Height / scale + 1 };
            mouse.SetHits(new[] { normal[0], huge });
            IntPtr headHit = Desktop.WindowFromPoint(head);
            CheckHit("超半屏时保留首框", mouse.Accepts(head) && headHit == mouse.Handle &&
                HitLayout.Fits(mouse.Bounds, ClientSize) && !mouse.Accepts(PointToScreen(new Point(10, 10))), headHit);
            mouse.SetHits(new[] { huge });
            bool clear;
            using (var graphics = mouse.CreateGraphics())
                clear = mouse.Empty && mouse.Region != null && mouse.Region.IsEmpty(graphics);
            Rectangle residual = mouse.Bounds;
            uint browserPid = BrowserPid;
            int intercepted = 0;
            for (int y = residual.Top; y < residual.Bottom; y++)
                for (int x = residual.Left; x < residual.Right; x++)
                    if (BlockingLayer(new Point(x, y), browserPid) != null) intercepted++;
            Log("Empty region: residual=" + residual + " blocked pixels=" + intercepted);
            Check("无效首框清空命中区，残余窗口逐像素穿透", clear && !mouse.Visible && intercepted == 0);
            CheckRoutingGrid("无效框");

            await Task.Delay(20);
            mouse.SetHits(normal);
            headHit = Desktop.WindowFromPoint(head);
            CheckHit("下一帧恢复真实命中且不抢焦点", mouse.Visible && mouse.Owner == this &&
                Desktop.GetForegroundWindow() == foreground && mouse.Accepts(head) &&
                headHit == mouse.Handle, headHit);
            ToggleVisibility();
            ToggleVisibility();
            await Task.Delay(150);
            headHit = Desktop.WindowFromPoint(head);
            CheckHit("重新显示后鼠标层仍在角色上方", mouse.Visible && headHit == mouse.Handle, headHit);
            CheckRoutingGrid("重新显示");
            await web.ExecuteScriptAsync("PET.manual(false)");
        }

        [DllImport("user32.dll")]
        private static extern int SetWindowRgn(IntPtr window, IntPtr region, bool redraw);
        private bool testingRouting;

        // Drop the native region on our own tiny two-box test window only. The logical
        // hit boxes stay intact, so the real WindowFromPoint probe detects the gap.
        private void RemoveTestRegion()
        {
            if (shots == null || !testingRouting || mouse.Width > 96 || mouse.Height > 64 ||
                SetWindowRgn(mouse.Handle, IntPtr.Zero, true) == 0)
                throw new InvalidOperationException("无法模拟小窗口的命中区丢失。");
        }

        private async Task CheckRoutingRepair()
        {
            await web.ExecuteScriptAsync("PET.manual(true)");
            await Task.Delay(220);
            var normal = mouse.LastHits;
            var center = new Point(Width / 2, Height / 2);
            Point gap = PointToScreen(center);
            Point hit = PointToScreen(new Point(center.X - 9, center.Y));
            var sample = new[] {
                new[] { (center.X - 12) / scale, (center.Y - 4) / scale, 6 / scale, 8 / scale },
                new[] { (center.X + 6) / scale, (center.Y - 4) / scale, 6 / scale, 8 / scale }
            };
            routingGuard.Stop();
            previousBlock = null;
            testingRouting = true;
            mouse.SetHits(sample);
            if (BlockingLayer(gap, BrowserPid) != null || Desktop.WindowFromPoint(hit) != mouse.Handle || routingRepairs != 0)
                throw new InvalidOperationException("修复测试前的分区命中异常。");
            RemoveTestRegion();
            if (BlockingLayer(gap, BrowserPid) != "mouse") throw new InvalidOperationException("未能复现丢失窗口区域。");

            var elapsed = Stopwatch.StartNew();
            routingGuard.Start();
            while (!closing && routingRepairs == 0 && elapsed.ElapsedMilliseconds < 4000)
                await Task.Delay(30);
            if (closing) return;
            testingRouting = false;
            Log("Routing repair: elapsed=" + elapsed.ElapsedMilliseconds + " ms, count=" + routingRepairs);
            int displayStyle, mouseStyle;
            Check("连续两次拦截后重设穿透并恢复分区命中", routingRepairs == 1 &&
                elapsed.ElapsedMilliseconds >= 900 && Visible && mouse.Visible &&
                Desktop.TryReadStyle(Handle, out displayStyle) && (displayStyle & Desktop.Transparent) != 0 &&
                Desktop.TryReadStyle(mouse.Handle, out mouseStyle) && (mouseStyle & Desktop.Transparent) == 0 &&
                BlockingLayer(gap, BrowserPid) == null && Desktop.WindowFromPoint(hit) == mouse.Handle);
            mouse.SetHits(normal);
            await web.ExecuteScriptAsync("PET.manual(false)");
        }

        private static bool IsForeignTopmost(IntPtr hit, uint browserPid)
        {
            // A blocked test must still fail for our own layers or our WebView.
            if (hit == IntPtr.Zero || browserPid == 0 || Desktop.IsBrowserWindow(hit, browserPid))
                return false;
            const uint Root = 2; // GA_ROOT
            const int Topmost = 0x00000008; // WS_EX_TOPMOST
            IntPtr root = Desktop.GetAncestor(hit, Root);
            uint pid, rootPid;
            if (root == IntPtr.Zero || Desktop.GetWindowThreadProcessId(hit, out pid) == 0 ||
                Desktop.GetWindowThreadProcessId(root, out rootPid) == 0) return false;
            uint self = GetCurrentProcessId();
            int style;
            return pid != self && rootPid != self && Desktop.TryReadStyle(root, out style) &&
                (style & Topmost) != 0;
        }

        private bool TestPointFree(Point point, uint browserPid)
        {
            IntPtr hit = Desktop.WindowFromPoint(point);
            return hit != IntPtr.Zero && !mouse.Accepts(point) && BlockingLayer(point, browserPid, hit) == null &&
                !IsForeignTopmost(hit, browserPid);
        }

        private async Task<double> ChooseTestSeat(double x, double y)
        {
            Point original = PointToScreen(Pixels(x, y));
            IntPtr hit = Desktop.WindowFromPoint(original);
            uint browserPid = BrowserPid;
            if (!mouse.Accepts(original) || !IsForeignTopmost(hit, browserPid))
            {
                uint pid;
                string owner = hit != IntPtr.Zero && Desktop.GetWindowThreadProcessId(hit, out pid) != 0
                    ? (pid == GetCurrentProcessId()).ToString() : "unavailable";
                Log("Test seat: unchanged, sameProcess=" + owner);
                return x;
            }

            Log("Test seat: another process has a topmost window at the character point");
            LogHit(hit);
            // Move only the isolated page's character. Leave room to drag left and
            // for the board sample 140 CSS pixels to the left of the character.
            foreach (double fraction in new[] { 0.70, 0.50, 0.30 })
            {
                int candidate = (int)Math.Round(ClientSize.Width / scale * fraction);
                if (candidate < 200 || Math.Abs(candidate - x) < 160) continue;
                Point target = PointToScreen(Pixels(candidate, y));
                Point board = PointToScreen(Pixels(candidate - 140, y));
                if (!TestPointFree(target, browserPid) || !TestPointFree(board, browserPid)) continue;
                await web.ExecuteScriptAsync("PET.body.F.x=" + candidate);
                if (!await WaitFor("PET.body.mode==='sit' && PET.body.F.x===" + candidate,
                    hostReady: () => mouse.Accepts(target) && !mouse.Accepts(original)))
                    throw new InvalidOperationException("自测换位后网页与命中区未同步。");
                Log("Test seat: moved test pet only");
                return candidate;
            }
            throw new InvalidOperationException("自测角色点被其他进程的置顶窗口占用，没有可用的测试位置。");
        }

        private async Task ExerciseMouse()
        {
            double x = await Number("PET.body.F.x"), floor = await Number("PET.body.floor");
            double y = floor - 65;
            x = await ChooseTestSeat(x, y);
            double head = await Number("PET.body.dim.head");
            double minimumY = head + 24;
            double high = Math.Max(minimumY, floor - 690);
            double low = floor - Math.Min(385, (floor - high) * 0.58);
            double left = x - Math.Min(160, x * 0.4);
            Point inside = PointToScreen(Pixels(x, y)), outside = PointToScreen(Pixels(20, y));
            IntPtr petHit = Desktop.WindowFromPoint(inside);
            IntPtr outsideHit = Desktop.WindowFromPoint(outside);
            bool clear = BlockingLayer(outside, BrowserPid, outsideHit) == null;
            CheckHit("真实命中窗口只盖她", petHit == mouse.Handle && clear &&
                !mouse.Accepts(PointToScreen(Pixels(x, 20))), petHit != mouse.Handle || clear ? petHit : outsideHit);
            bool taskbarBelow = Bottom < Screen.PrimaryScreen.Bounds.Bottom;
            double gap = ClientSize.Height - floor * scale;
            Log("Foot gap in physical pixels: " + gap + ", bottom taskbar: " + taskbarBelow);
            Check("主屏工作区和脚底位置", Bounds == Desktop.WorkArea() &&
                Math.Abs(gap - (taskbarBelow ? 0 : 6 * scale)) <= Math.Ceiling(scale));
            Check("DPI 与 CSS 像素一致", Math.Abs(await Number("devicePixelRatio") - scale) < 0.01);
            CheckRoutingGrid("坐姿");
            await Shot("1_坐");
            await CheckComposition(inside, PointToScreen(Pixels(x - 140, y)));

            IntPtr foreground = Desktop.GetForegroundWindow();
            SendMouse(MouseWindow.LeftDown, x, y);
            await Task.Delay(60);
            SendMouse(MouseWindow.LeftUp, x, y);
            Check("点一下会笑", await WaitFor("PET.look()==='sit_happy' && !PET.body.pull"));
            Check("点按不抢焦点", foreground == Desktop.GetForegroundWindow());
            await Shot("1b_点");
            await Task.Delay(1700);

            SendMouse(MouseWindow.LeftDown, x, y);
            await Pull(x, y, x, low);
            double first = await Number("PET.ratio()");
            Check("拎起来 " + first.ToString("F2"), await WaitFor("PET.look()==='noodle_held'"));
            await Shot("2_拎");
            // A quick pull stretches her, then she relaxes even while held.
            for (int i = 1; i <= 6; i++)
            {
                double t = i / 6.0;
                SendMouse(MouseWindow.MoveMouse, x + (left - x) * t, low + (high - low) * t);
                await Task.Delay(16);
            }
            double second = 0;
            for (int i = 0; i < 20; i++)
            {
                second = Math.Max(second, await Number("PET.ratio()"));
                await Task.Delay(16);
            }
            Check("越拉越长 " + second.ToString("F2"), second > first + 0.5 && await WaitFor("PET.body.mode==='held'"));
            Check("拖动中命中区保持不变", mouse.Accepts(PointToScreen(Pixels(x, y))));
            await Shot("3_超长");
            await Task.Delay(1000);
            Check("拎着不动就缩回来", await Number("PET.ratio()") < second - 0.4);
            SendMouse(MouseWindow.LeftUp, left, high);
            Check("松手先愣住", await WaitFor("PET.look()==='noodle_free'", 750));
            await Shot("4_松手");
            Check("弹回坐好", await WaitFor("PET.body.mode==='sit' && !PET.body.pull", 4000));
            await Task.Delay(700);
            await Shot("5_坐回");
            CheckRoutingGrid("松手回弹");
            await CheckCaptureLoss();
            await CheckEmptyHits();
        }

        private void CheckSkinMenu(string label, bool grows, params string[] allowed)
        {
            syncMenu();
            var items = menu.Items.OfType<ToolStripMenuItem>().ToList();
            var actions = items.Single(item => item.Text == "小动作").DropDownItems.OfType<ToolStripMenuItem>().ToList();
            var enabled = actions.Where(item => item.Enabled).Select(item => (string)item.Tag).ToArray();
            Check(label + "菜单", items.Single(item => item.Text == label).Checked &&
                items.Single(item => item.Text == "快进看她变长").Enabled == grows &&
                items.Single(item => item.Text == "不变长").Enabled == grows &&
                actions.Count == 12 && enabled.Length == allowed.Length + 1 &&
                enabled.Contains("") && allowed.All(id => enabled.Contains(id)));
        }

        private async Task ExerciseBridge()
        {
            await web.ExecuteScriptAsync("PET.pointer(30,30); PET.agents([{id:'a',who:'Claude Code',start:Date.now()/1000-5,working:true}])");
            await Task.Delay(350);
            Check("刚开工先坐着", await WaitFor("PET.body.mode==='sit'"));
            await web.ExecuteScriptAsync("PET.agents([{id:'a',who:'Claude Code',start:Date.now()/1000-200,working:true}])");
            Check("工作时站起来", await WaitFor("PET.look()==='noodle_work'", 10000));
            await Task.Delay(1800);
            await Shot("6_干活");
            await web.ExecuteScriptAsync("PET.agents([{id:'a',who:'Claude Code',start:Date.now()/1000-1100,working:true}," +
                "{id:'b',who:'Codex',start:Date.now()/1000-300,working:true}])");
            await web.ExecuteScriptAsync("PET.user(600,false);PET.brain.grown=1800;" +
                "PET.body.grow.L=PET.body.grow.track.up+PET.body.grow.track.arc+40");
            Check("长过屏幕顶倒挂", await WaitFor("PET.look()==='hang'", 10000));
            await Task.Delay(1400);
            Check("干活时只有头挡鼠标", wantPointer &&
                mouse.Accepts(PointToScreen(Pixels(await Number("PET.body.H.x"), await Number("PET.body.H.y")))) &&
                !mouse.Accepts(PointToScreen(Pixels(await Number("PET.body.F.x"), await Number("PET.body.floor-45")))));
            CheckRoutingGrid("倒挂");
            await Shot("7_倒挂");
            await web.ExecuteScriptAsync("PET.pointer(PET.body.F.x,PET.body.floor-80)");
            Check("碰到身体会让开", await WaitFor("document.body.classList.contains('see')"));
            await web.ExecuteScriptAsync("PET.pointer(30,30); PET.user(0,false); PET.agents([...PET.brain.runs.values()].map(a=>({...a,working:false,end:Date.now()/1000})))");
            Check("收工报信", await WaitFor("PET.body.mode==='sit' && document.querySelector('#say.on')?.textContent.startsWith('2 件活干完啦！')", 15000));
            await Task.Delay(500);
            await Shot("8_报信");
            await web.ExecuteScriptAsync("PET.agents([]);PET.pointer(PET.body.F.x,Math.max(40,PET.body.floor-510));PET.toy(true)");
            Check("逗猫棒开启并请求光标", await WaitFor("PET.look()==='noodle_reach' && PET.toyNow.on",
                hostReady: () => state.toy && wantPointer && pointer.Interval == 16));
            Log("Toy bridge: toy=" + state.toy + ", pointer=" + wantPointer + ", interval=" + pointer.Interval + " ms");
            await Task.Delay(150);
            await Shot("9_逗猫");
            Check("抓到玩具", await WaitFor("PET.look()==='sit_hug'", 6000));
            await Task.Delay(600);
            await Shot("10_抱住");
            await web.ExecuteScriptAsync("PET.toy(false);PET.brain.hug=0;PET.brain.idle=9999");
            Check("睡着", await WaitFor("PET.look()==='sit_sleep'",
                hostReady: () => !state.toy && state.asleep && !wantPointer));
            await Task.Delay(500);
            await Shot("11_睡觉");
        }

        private void CheckSessionPaths()
        {
            string app = AppDomain.CurrentDomain.BaseDirectory;
            Check("自测仅使用临时 InPrivate 配置且不接收钩子",
                paths.Isolated && watch.Empty && web.Profile.IsInPrivateModeEnabled &&
                SessionPaths.Under(paths.WebViewRoot, Path.GetTempPath()) &&
                !SessionPaths.Under(paths.WebViewRoot, app) &&
                !SessionPaths.Under(paths.WebViewRoot, SessionPaths.LocalProfile));
            Check("WebView2 实际目录与进程级指定目录一致",
                SessionPaths.Same(Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER"), paths.WebViewRoot) &&
                SessionPaths.Same(environment.UserDataFolder, paths.WebViewRoot));

            var probe = SessionPaths.Select(false, "1");
            try
            {
                Check("手动测试另用独立空目录", probe.Isolated &&
                    SessionPaths.Under(probe.WebViewRoot, Path.GetTempPath()) &&
                    !SessionPaths.Same(probe.WebViewRoot, paths.WebViewRoot) &&
                    Directory.GetFileSystemEntries(probe.WebViewRoot).Length == 0);
            }
            finally { Check("手动测试探针清理", probe.TryCleanup()); }
            bool rejected = false;
            try { SessionPaths.Select(false, "invalid"); }
            catch (ArgumentException) { rejected = true; }
            Check("无效隔离开关被拒绝", rejected);
        }

        private void CheckDisplayLayout()
        {
            var frames = new[] { new Rectangle(0, 0, 1920, 1080), new Rectangle(-1440, -120, 1440, 900) };
            var areas = new[] { new Rectangle(0, 0, 1920, 1040), new Rectangle(-1400, -120, 1400, 900) };
            var layout = new DisplayLayout(frames, areas);
            var screens = layout.Screens(1.5);
            Check("负坐标和 150% 缩放换算", screens[0][0][0] == 960 && screens[0][0][1] == 80 &&
                screens[1][1][0] * 1.5 == 40);
            var bounds = Rectangle.Empty;
            var hits = layout.ClipHits(new[] { new Rectangle(1400, 200, 80, 100),
                new Rectangle(1500, 1160, 40, 40), new Rectangle(0, 1000, 80, 100) }, ref bounds);
            Check("跨屏命中框避开任务栏和空白", hits.Length == 2 && bounds == new Rectangle(1400, 200, 80, 100));
        }

        private async Task ExerciseDisplays()
        {
            CheckDisplayLayout();
            primaryOnly = false;
            var layout = DisplayLayout.Capture(false);
            if (layout.WorkAreas.Length == 1)
            {
                // Exercise the real composition controller even on a one-monitor test machine.
                var area = layout.Bounds;
                var left = new Rectangle(area.X, area.Y, area.Width / 2, area.Height);
                var right = Rectangle.FromLTRB(left.Right, area.Y, area.Right, area.Bottom);
                var frames = new[] { right, left };
                layout = new DisplayLayout(frames, frames);
                Log("Cross-screen test: simulated side-by-side displays");
            }
            ApplyLayout(layout);
            await web.ExecuteScriptAsync("PET.brain.wake();PET.home()");
            var first = layout.WorkAreas[0];
            var second = layout.WorkAreas[1];
            Check("切换多屏布局后主屏可抓取", await WaitFor("PET.body.mode==='sit'",
                hostReady: () => !mouse.Empty && first.Contains(PointToClient(
                    new Point(mouse.Left + mouse.Width / 2, mouse.Top + mouse.Height / 2)))));
            foreach (var area in new[] { second, first })
            {
                Point start = new Point(mouse.Left + mouse.Width / 2, mouse.Top + mouse.Height / 2);
                Point local = PointToClient(start);
                double x = local.X / scale, y = local.Y / scale;
                double endX = (area.Left + area.Width / 2) / scale;
                double endY = (area.Top + area.Height / 2) / scale;
                SendMouse(MouseWindow.LeftDown, x, y);
                await Pull(x, y, endX, endY);
                Check("跨屏期间持续抓取", mouse.Dragging && await WaitFor("!!PET.body.pull"));
                SendMouse(MouseWindow.LeftUp, endX, endY);
                Check("跨屏落地并释放原位置", await WaitFor(
                    "PET.body.mode==='sit' && !PET.body.pull && !PET.body.landing", 6000,
                    () => !mouse.Empty && !mouse.Accepts(start) &&
                        area.Contains(PointToClient(new Point(mouse.Left + mouse.Width / 2,
                            mouse.Top + mouse.Height / 2)))));
            }
        }

        private async void SelfTest()
        {
            try
            {
                LogBrowserWindows("ready", BrowserPid);
                Log("Windows " + Environment.OSVersion.Version + " x64, WebView2 " + Diagnostic.VersionNumber(environment.BrowserVersionString));
                Log("DPI " + Desktop.GetDpiForWindow(Handle) + ", scale " + scale.ToString("P0") + ", work area " + Width + "x" + Height);
                CheckSessionPaths();
                Check("十句语音解码", await WaitFor("PET.sound.loaded===10", 10000));
                await web.ExecuteScriptAsync("PET.mute(true);PET.follow(true);PET.setSize(1);PET.home()");
                await Task.Delay(1500);
                Check("收到静音和跟随设置", state.muted && state.follow);
                BuildMenuItems();
                await web.ExecuteScriptAsync("PET.skin('human')");
                Check("换成人形", await WaitFor("PET.cfg.skin==='human'", hostReady: () => state.skin == "human"));
                CheckSkinMenu("人形", false, "eat", "stretch", "spin", "doze", "game", "magic", "blow");
                await web.ExecuteScriptAsync("PET.skin('tang')");
                Check("换到糖猫", await WaitFor("PET.cfg.skin==='tang'", hostReady: () => state.skin == "tang"));
                await Task.Delay(320);
                CheckSkinMenu("糖猫玩偶", true, "roll", "slinky", "dance");
                CheckRoutingGrid("糖猫");
                await web.ExecuteScriptAsync("PET.skin('anime')");
                Check("换回原版", await WaitFor("PET.cfg.skin==='anime'", hostReady: () => state.skin == "anime"));
                CheckSkinMenu("原版", true, "roll", "slinky", "eat", "bath");
                await MeasureIdle();
                await ExerciseMouse();
                await ExerciseBridge();
                await CheckRoutingRepair();
                await ExerciseDisplays();
                Log(exitCode == 0 ? "PASS all" : "FAIL see above");
                Close();
            }
            catch (Exception ex) { Fail(Failure.Exercise, ex); }
        }

        private sealed class Usage
        {
            public DateTime Start;
            public double CpuSeconds;
            public long WorkingSet, Private;
        }

        private Dictionary<int, Usage> Sample(int host)
        {
            var values = new Dictionary<int, Usage>();
            var ids = environment.GetProcessInfos().Select(p => (int)p.ProcessId).Concat(new[] { host }).Distinct();
            foreach (int id in ids)
            {
                try
                {
                    using (var process = Process.GetProcessById(id))
                    {
                        values[id] = new Usage { Start = process.StartTime, CpuSeconds = process.TotalProcessorTime.TotalSeconds,
                            WorkingSet = process.WorkingSet64, Private = process.PrivateMemorySize64 };
                    }
                }
                catch (ArgumentException) { } // A subprocess may exit during enumeration.
                catch (InvalidOperationException) { }
                catch (System.ComponentModel.Win32Exception) { }
            }
            return values;
        }

        private async Task MeasureIdle()
        {
            Check("未开启时没有接收器或任务", watch.Empty && watch.PageState() == "[]");
            await Task.Delay(2000);
            using (var host = Process.GetCurrentProcess())
            {
                var before = Sample(host.Id);
                Stopwatch elapsed = Stopwatch.StartNew();
                for (int i = 0; i < 5; i++)
                {
                    await Task.Delay(2000);
                    UpdateAgents();
                }
                var after = Sample(host.Id);
                double seconds = elapsed.Elapsed.TotalSeconds;
                var stable = before.Keys.Intersect(after.Keys).Where(id => before[id].Start == after[id].Start).ToArray();
                Check("空闲进程采样完整", stable.Contains(host.Id) && stable.Length > 1 &&
                    stable.Length == before.Count && stable.Length == after.Count);
                foreach (bool total in new[] { false, true })
                {
                    int[] ids = stable.Where(id => total || id == host.Id).ToArray();
                    double cpu = ids.Sum(id => after[id].CpuSeconds - before[id].CpuSeconds) / seconds / Environment.ProcessorCount;
                    Log(string.Format("{0} ({1} processes, {2:F2}s): CPU {3:P3}, working set {4:F2} MiB, private bytes {5:F2} MiB",
                        total ? "Host + WebView2" : "Host", ids.Length, seconds, cpu,
                        ids.Sum(id => after[id].WorkingSet) / 1048576.0, ids.Sum(id => after[id].Private) / 1048576.0));
                }
            }
        }
    }
}
