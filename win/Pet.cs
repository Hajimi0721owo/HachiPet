using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

[assembly: System.Reflection.AssemblyVersion("0.4.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("0.4.0.0")]

namespace HachiPet
{
    internal sealed class BridgeMessage
    {
        public string type { get; set; }
        public double[][] rects { get; set; }
        public bool pointer { get; set; }
        public int every { get; set; }
        public double size { get; set; }
        public bool muted { get; set; }
        public string skin { get; set; }
        public string buddy { get; set; }
        public string grow { get; set; }
        public bool? @long { get; set; }
        public string[] acts { get; set; }
        public bool follow { get; set; }
        public bool toy { get; set; }
        public bool laser { get; set; }
        public bool ball { get; set; }
        public bool rain { get; set; }
        public bool ride { get; set; }
        public bool snack { get; set; }
        public bool asleep { get; set; }
    }

    // The pet's display and mouse layers intentionally never activate. Give
    // WinForms a focus owner only while the pet's context menu is open.
    internal sealed class PetMenu : ContextMenuStrip
    {
        [DllImport("user32.dll")] private static extern IntPtr GetActiveWindow();
        [DllImport("user32.dll")] private static extern IntPtr SetActiveWindow(IntPtr window);

        private Form inputOwner;
        private IntPtr previousActive;

        internal void ShowFromPet(Point screenPoint)
        {
            if (IsDisposed || Visible) return;
            if (inputOwner == null || inputOwner.IsDisposed)
            {
                inputOwner = new Form
                {
                    FormBorderStyle = FormBorderStyle.None,
                    ShowInTaskbar = false,
                    StartPosition = FormStartPosition.Manual,
                    Size = new Size(1, 1),
                    Opacity = 0
                };
                inputOwner.Deactivate += delegate
                {
                    // A submenu command can also close its parent with
                    // AppFocusChange. Only actual deactivation means we
                    // should forget the previous window.
                    previousActive = IntPtr.Zero;
                    if (Visible) Close(ToolStripDropDownCloseReason.AppFocusChange);
                };
            }

            inputOwner.Location = screenPoint;
            previousActive = GetActiveWindow();
            inputOwner.Show();
            try
            {
                // Hiding can clear keyboard focus without changing this thread's
                // active form. Re-focus only our already active owner on reopen.
                if (GetActiveWindow() == inputOwner.Handle && !inputOwner.ContainsFocus)
                    inputOwner.Focus();
                if (inputOwner.ContainsFocus)
                    Show(inputOwner, inputOwner.PointToClient(screenPoint));
            }
            finally
            {
                if (!Visible) HideInputOwner();
            }
        }

        private void HideInputOwner()
        {
            if (inputOwner == null || !inputOwner.Visible) return;
            IntPtr owner = inputOwner.Handle;
            IntPtr previous = previousActive;
            previousActive = IntPtr.Zero;
            inputOwner.Hide();
            // Restore only our input queue, and only if Windows left this
            // hidden owner active. Never override a newly selected window.
            if (previous != IntPtr.Zero && previous != owner && GetActiveWindow() == owner)
                SetActiveWindow(previous);
        }

        protected override void OnClosed(ToolStripDropDownClosedEventArgs e)
        {
            HideInputOwner();
            base.OnClosed(e);
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing && inputOwner != null) inputOwner.Dispose();
        }
    }

    internal sealed partial class Pet : FloatingWindow
    {
        private const string Origin = "https://hachipet.example/";
        private const string Page = Origin + "index.html";
        private readonly string webRoot = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "web");
        private readonly string shots;
        private readonly SessionPaths paths;
        private readonly Timer watchdog = new Timer { Interval = 30000 };
        private readonly Timer pointer = new Timer { Interval = 16 };
        private readonly Timer agents = new Timer { Interval = 2000 };
        private readonly Timer routingGuard = new Timer { Interval = 500 };
        private readonly Timer escapeTimer = new Timer { Interval = 50 };
        private Blockage previousBlock;
        private bool repairAttempted, escapeHeld;
        private int routingRepairs;
        private readonly AgentWatch watch;
        private readonly Timer idleTimer = new Timer { Interval = 400 };

        [StructLayout(LayoutKind.Sequential)]
        private struct LastInput
        {
            public uint size;
            public uint tick;
        }

        [DllImport("user32.dll")]
        private static extern bool GetLastInputInfo(ref LastInput info);

        private void UpdateIdle()
        {
            if (watch.Empty || closing) return;
            var info = new LastInput { size = (uint)Marshal.SizeOf(typeof(LastInput)) };
            if (!GetLastInputInfo(ref info)) return;
            uint elapsed = unchecked((uint)Environment.TickCount - info.tick);
            web.ExecuteScriptAsync("PET.user(" + (elapsed / 1000.0).ToString(CultureInfo.InvariantCulture) + ",false)");
        }
        private readonly JavaScriptSerializer json = new JavaScriptSerializer();
        private readonly PetMenu menu = new PetMenu();
        private readonly NotifyIcon tray = new NotifyIcon();
        private Action syncMenu;
        private BridgeMessage state = new BridgeMessage { follow = true };
        private CoreWebView2Environment environment;
        private CoreWebView2CompositionController controller;
        private CoreWebView2 web;
        private Composition composition;
        private MouseWindow mouse;
        private double scale;
        private bool ready, wantPointer, sendingPointer, closing;
        private Point? lastPointer;
        private int exitCode;

        private bool resourcesClosed, waitingForExit;

        [STAThread]
        private static int Main(string[] args)
        {
#if SELFTEST
            if (args.Length != 2 || args[0] != "--selftest") return 2;
            string path;
            try
            {
                path = SessionPaths.PrepareResults(args[1], AppDomain.CurrentDomain.BaseDirectory,
                    SessionPaths.LocalProfile);
            }
            catch (Exception) { return 5; } // No trusted output yet.
            return Run(path);
#else
            if (args.Length != 0) return 2;
            try
            {
                // Keep the handle alive for the interactive session. Tests never take this lock.
                bool created;
                using (var instance = new System.Threading.Mutex(false, @"Local\HachiPet.Community", out created))
                {
                    if (!created) return 0;
                    return Run(null);
                }
            }
            catch (Exception ex)
            {
                Report(null, Failure.Startup, ex);
                return 3;
            }
#endif
        }

        private static void AppendResult(string path, string line)
        {
            try { File.AppendAllText(Path.Combine(path, "selftest.txt"), line + Environment.NewLine); }
            catch (Exception) { } // Preserve the exit code if the results directory is unavailable.
        }

        private static void Report(string path, Failure stage, Exception error)
        {
            string code = Diagnostic.Error(stage, error);
            if (path != null) AppendResult(path, "FAIL " + code);
            else
            {
                string hint = stage == Failure.Runtime ? "请检查 WebView2 Runtime。" :
                    stage == Failure.Profile ? "请检查测试开关、临时目录及权限。" : "请检查程序文件和运行环境。";
                MessageBox.Show(hint + Environment.NewLine + code, "哈基米桌宠",
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private static int Run(string path)
        {
            SessionPaths selected = null;
            Failure stage = Failure.Profile;
            try
            {
                selected = SessionPaths.Select(path != null, Environment.GetEnvironmentVariable("HACHIPET_TEST_MODE"));
                if (selected.Isolated)
                {
                    Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER", selected.WebViewRoot,
                        EnvironmentVariableTarget.Process);
                    selected.VerifyFolder(Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER"));
                }
                stage = Failure.Startup;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (var app = new Pet(path, selected))
                {
                    Application.ThreadException += delegate(object sender, System.Threading.ThreadExceptionEventArgs e)
                    {
                        app.Fail(Failure.UI, e.Exception);
                    };
                    Application.Run(app);
                    return app.exitCode;
                }
            }
            catch (Exception ex)
            {
                Report(path, stage, ex);
                return 3;
            }
            finally
            {
                if (selected != null && !selected.TryCleanup() && path != null)
                    AppendResult(path, "WARN TEMP_RETAINED");
            }
        }

        private Pet(string path, SessionPaths selected)
        {
            shots = path;
            paths = selected;
            watch = paths.Isolated ? new AgentWatch((source, requestOnly) => null)
                : new AgentWatch(HookInput.Open, new RequestMemory());
            routingGuard.Tick += delegate { CheckRouting(); };
            escapeTimer.Tick += delegate { PollEscape(); };
            idleTimer.Tick += delegate { UpdateIdle(); };
            Text = "哈基米桌宠";
            Bounds = Desktop.WorkArea();
            watchdog.Tick += delegate { Fail(Failure.Timeout); };
            agents.Tick += delegate { UpdateAgents(); };
            pointer.Tick += delegate { SendPointer(); };
        }

        protected override CreateParams CreateParams
        {
            get
            {
                var p = base.CreateParams;
                // WS_EX_NOREDIRECTIONBITMAP: only DComp paints. No color key or opaque GDI layer.
                p.ExStyle |= 0x00200000 | Layered | 0x20; // WS_EX_TRANSPARENT
                return p;
            }
        }

        protected override void OnPaintBackground(PaintEventArgs e) { }
        protected override void OnPaint(PaintEventArgs e) { }

        protected override async void OnShown(EventArgs e)
        {
            base.OnShown(e);
            watchdog.Start();
            try
            {
                if (!Desktop.SetLayeredWindowAttributes(Handle, 0, 255, 2)) throw new Win32Exception();
                routingGuard.Start();
                if (!File.Exists(Path.Combine(webRoot, "index.html"))) throw new FileNotFoundException("缺少 web/index.html");
                CoreWebView2Environment.SetLoaderDllFolderPath(AppDomain.CurrentDomain.BaseDirectory);
                var options = new CoreWebView2EnvironmentOptions();
                options.AdditionalBrowserArguments = "--autoplay-policy=no-user-gesture-required";
                paths.StartingBrowser();
                environment = await CoreWebView2Environment.CreateAsync(null, paths.WebViewRoot, options);
                if (paths.Isolated) environment.BrowserProcessExited += delegate { paths.BrowserExited(); };
                if (closing) return;
                paths.VerifyFolder(environment.UserDataFolder);
                var controllerOptions = environment.CreateCoreWebView2ControllerOptions();
                controllerOptions.IsInPrivateModeEnabled = paths.Isolated;
                controller = await environment.CreateCoreWebView2CompositionControllerAsync(Handle, controllerOptions);
                if (closing) { controller.Close(); return; }
                if (paths.Isolated) paths.VerifyPrivate(controller.CoreWebView2.Profile.IsInPrivateModeEnabled);
                controller.DefaultBackgroundColor = Color.FromArgb(0, 0, 0, 0);
                controller.ShouldDetectMonitorScaleChanges = false;
                controller.BoundsMode = CoreWebView2BoundsMode.UseRawPixels;
                controller.ZoomFactor = 1;
                mouse = new MouseWindow(controller, shots != null);
                Arrange();
                composition = new Composition(Handle, controller);
                controller.IsVisible = true;
                web = controller.CoreWebView2;
#if SELFTEST
                if (shots != null) LogBrowserWindows("created", BrowserPid);
#endif
                web.Settings.AreDefaultContextMenusEnabled = false;
                web.Settings.AreDevToolsEnabled = false;
                web.Settings.IsStatusBarEnabled = false;
                web.Settings.IsZoomControlEnabled = false;
                web.Settings.IsPinchZoomEnabled = false;
                web.Settings.AreBrowserAcceleratorKeysEnabled = false;
                web.Settings.AreHostObjectsAllowed = false;
                web.SetVirtualHostNameToFolderMapping("hachipet.example", webRoot, CoreWebView2HostResourceAccessKind.Deny);
                web.NavigationStarting += (s, a) => { a.Cancel = a.Uri != Page; };
                web.NewWindowRequested += (s, a) => { a.Handled = true; };
                web.PermissionRequested += (s, a) => { a.State = CoreWebView2PermissionState.Deny; };
                web.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
                web.WebResourceRequested += (s, a) =>
                {
                    if (!a.Request.Uri.StartsWith(Origin, StringComparison.OrdinalIgnoreCase))
                        a.Response = environment.CreateWebResourceResponse(null, 403, "Blocked", "");
                };
                web.WebMessageReceived += Receive;
                web.NavigationCompleted += delegate { CheckBrowserAfterLayout(); };
                web.Navigate(Page);
            }
            catch (WebView2RuntimeNotFoundException) { Fail(Failure.Runtime); }
            catch (Exception ex) { Fail(Failure.Browser, ex); }
        }

        // Never reuse a PID from a previous WebView after shutdown or a browser crash.
        private uint BrowserPid
        {
            get
            {
                if (closing || web == null) return 0;
                try { return web.BrowserProcessId; }
                catch (InvalidOperationException) { return 0; }
                catch (InvalidComObjectException) { return 0; }
                catch (COMException) { return 0; }
            }
        }

        private sealed class Blockage
        {
            internal readonly IntPtr Window;
            internal readonly string Layer;
            internal readonly uint BrowserPid;

            internal Blockage(IntPtr window, string layer, uint browserPid = 0)
            {
                Window = window;
                Layer = layer;
                BrowserPid = browserPid;
            }

            internal bool Matches(Blockage other)
            {
                return other != null && Window == other.Window && Layer == other.Layer &&
                    BrowserPid == other.BrowserPid;
            }
        }

        private int BrowserMargin
        {
            get { return (int)Math.Ceiling(12 * Math.Max(1.0, scale)); }
        }

        private Blockage ProbeOwnLayers(Point point, IntPtr hit)
        {
            if (hit == Handle) return new Blockage(hit, "display");
            if (mouse != null && mouse.IsHandleCreated && hit == mouse.Handle && !mouse.Accepts(point))
                return new Blockage(hit, "mouse");
            return null;
        }

        private Blockage FindBlockage()
        {
            Rectangle area = Bounds;
            if (area.Width < 8 || area.Height < 8) return null;
            uint browserPid = BrowserPid;
            int insetX = area.Width / 8;
            int insetY = area.Height / 8;
            var points = new[] {
                new Point(area.Left + area.Width / 2, area.Top + area.Height / 2),
                new Point(area.Left + insetX, area.Top + insetY),
                new Point(area.Right - insetX, area.Bottom - insetY),
                new Point(area.Right - insetX, area.Top + insetY),
                new Point(area.Left + insetX, area.Bottom - insetY),
                // A browser viewport may be behind foreground windows except for a
                // narrow edge. Still require two hits on the same verified root.
                new Point(area.Left + insetX, area.Top + 2),
                new Point(area.Right - insetX, area.Top + 2),
                new Point(area.Left + insetX, area.Bottom - 3),
                new Point(area.Right - insetX, area.Bottom - 3),
                new Point(area.Left + 2, area.Top + insetY),
                new Point(area.Left + 2, area.Bottom - insetY),
                new Point(area.Right - 3, area.Top + insetY),
                new Point(area.Right - 3, area.Bottom - insetY)
            };

            // A lost native region can block just one small gap. A browser host
            // must intercept two separated blank points in the same pass.
            HashSet<IntPtr> roots = null;
            foreach (Point point in points)
            {
                IntPtr hit = Desktop.WindowFromPoint(point);
                Blockage own = ProbeOwnLayers(point, hit);
                if (own != null) return own;
                if (mouse != null && mouse.Accepts(point)) continue;
                IntPtr root = Desktop.BrowserInputRoot(hit, browserPid, area, BrowserMargin);
                if (root == IntPtr.Zero) continue;
                if (roots == null) roots = new HashSet<IntPtr>();
                if (!roots.Add(root)) return new Blockage(root, "browser", browserPid);
            }

            // The pointer may be over a legitimate browser popup. Only check
            // our own mouse and display windows here, never a browser window.
            if (mouse == null || mouse.Dragging) return null;
            Point pointer = Cursor.Position;
            return ProbeOwnLayers(pointer, Desktop.WindowFromPoint(pointer));
        }

        private void RepairBrowser(Blockage block)
        {
            if (block.BrowserPid != BrowserPid) return;
            if (!Desktop.TryMakeWebViewClickThrough(block.Window, block.BrowserPid, Bounds, BrowserMargin))
                RoutingLog("style-failed", block.Layer);
        }

        private void CheckBrowserAfterLayout()
        {
            if (closing || !Visible || web == null) return;
            Blockage block = FindBlockage();
            if (block != null && block.Layer == "browser") RepairBrowser(block);
        }

        // No implementation or calls are emitted in the normal build.
        partial void RoutingLog(string action, string layer);

        private void HideLayers()
        {
            previousBlock = null;
            if (mouse != null) mouse.Present(false);
            Hide();
        }

        private void CheckRouting()
        {
            if (closing || !Visible) return;
            Blockage block = FindBlockage();
            if (block == null)
            {
                previousBlock = null;
                return;
            }
            if (!block.Matches(previousBlock))
            {
                previousBlock = block;
                repairAttempted = false;
                RoutingLog("first", block.Layer);
                if (block.Layer == "browser") RepairBrowser(block);
                return;
            }

            // Allow the other GUI thread a full timer interval to process
            // FRAMECHANGED. A different window starts a fresh observation.
            if (repairAttempted)
            {
                HideLayers();
                RoutingLog("exit", block.Layer);
                exitCode = 4;
                Close();
                return;
            }

            RoutingLog("repair", block.Layer);
            routingRepairs++;
            if (block.Layer == "browser")
            {
                RepairBrowser(block);
            }
            else
            {
                try
                {
                    HideLayers();
                    Desktop.ResetLayer(Handle, true);
                    if (mouse != null)
                    {
                        mouse.CancelDrag();
                        Desktop.ResetLayer(mouse.Handle, false);
                        mouse.SetHits(mouse.LastHits);
                    }
                    Show();
                    if (ready && mouse != null) mouse.Present(true);
                }
                catch (Exception ex)
                {
                    Fail(Failure.Routing, ex);
                    return;
                }
            }
            previousBlock = block;
            repairAttempted = true;
        }

        private void Arrange()
        {
            if (closing || mouse == null) return;
            previousBlock = null;
            Bounds = Desktop.WorkArea();
            scale = Desktop.GetDpiForWindow(Handle) / 96.0;
            controller.RasterizationScale = scale;
            // pet.js plants the feet six CSS pixels above the viewport bottom.
            // Extend only the visual below a bottom taskbar's top edge. The HWND
            // still clips the shadow, and input never extends past the work area.
            var viewport = ClientRectangle;
            if (Bottom < Screen.PrimaryScreen.Bounds.Bottom)
                viewport.Height = (int)Math.Round((Math.Floor(viewport.Height / scale) + 6) * scale);
            controller.Bounds = viewport;
            controller.NotifyParentWindowPositionChanged();
            mouse.LayoutFor(Bounds, scale);
            lastPointer = null;
            CheckBrowserAfterLayout();
        }

        protected override void WndProc(ref Message m)
        {
            base.WndProc(ref m);
            // WM_DPICHANGED, WM_DISPLAYCHANGE, WM_SETTINGCHANGE (including the taskbar).
            if ((m.Msg == 0x02E0 || m.Msg == 0x7E || m.Msg == 0x1A) && mouse != null && !closing)
                BeginInvoke((Action)Arrange);
        }

        private void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (closing || e.Source != Page) return;
            BridgeMessage msg = json.Deserialize<BridgeMessage>(e.WebMessageAsJson);
            if (msg == null) return;
            switch (msg.type)
            {
                case "hit": mouse.SetHits(msg.rects); break;
                case "state":
                    state = msg;
                    RefreshEscape();
                    if (menu.Visible && syncMenu != null) syncMenu();
                    break;
                case "want":
                    wantPointer = msg.pointer;
                    pointer.Interval = Math.Max(16, msg.every);
                    RefreshPointer();
                    break;
                case "menu":
                    if (ready && shots == null) BeginInvoke((Action)ShowPetMenu);
                    break;
                case "ready":
                    if (ready) break;
                    ready = true;
                    watchdog.Stop();
                    BeginInvoke((Action)BeginSession);
                    break;
            }
        }

        private void ShowPetMenu()
        {
            if (!closing && Visible && mouse != null && mouse.Visible)
                menu.ShowFromPet(Cursor.Position);
        }

        private void BeginSession()
        {
            if (closing) return;
            CheckBrowserAfterLayout();
            mouse.Owner = this;
            mouse.Present(true);
#if SELFTEST
            if (shots != null)
            {
                watchdog.Interval = 120000;
                watchdog.Start();
                SelfTest();
                return;
            }
#endif
            BuildMenu();
            if (!watch.Empty) ObservationChanged(null);
            RefreshPointer();
            RefreshEscape();
        }

        private void ObservationChanged(Source? stopped)
        {
            if (watch.Empty)
            {
                agents.Stop();
                idleTimer.Stop();
                web.ExecuteScriptAsync("PET.stopAgents()");
            }
            else if (stopped.HasValue)
            {
                web.ExecuteScriptAsync("PET.stopAgents('" + AgentWatch.Title(stopped.Value) + "')");
            }
            else
            {
                UpdateIdle();
                idleTimer.Start();
                agents.Start();
            }
        }

        private void UpdateAgents()
        {
            if (closing || watch.Empty) return;
            string rows = watch.PageState(null, source => ObservationChanged(source));
            web.ExecuteScriptAsync("PET.agents(" + rows + ")");
        }

        private void RefreshPointer()
        {
            lastPointer = null;
            pointer.Enabled = shots == null && ready && Visible && wantPointer;
            if (pointer.Enabled) SendPointer();
        }

        private bool InteractiveActive
        {
            get { return state.rain || state.laser || state.ball || state.snack || state.ride; }
        }

        // Preserve WS_EX_NOACTIVATE / MA_NOACTIVATE: detect Escape natively without taking keyboard focus.
        private void RefreshEscape()
        {
            bool need = shots == null && ready && Visible && InteractiveActive;
            if (!need) escapeHeld = false;
            else if (!escapeTimer.Enabled) escapeHeld = (Desktop.GetAsyncKeyState(0x1B) & 0x8000) != 0;
            escapeTimer.Enabled = need;
        }

        private void PollEscape()
        {
            if (closing || web == null || !Visible || !InteractiveActive) { RefreshEscape(); return; }
            bool down = (Desktop.GetAsyncKeyState(0x1B) & 0x8000) != 0; // VK_ESCAPE
            if (down && !escapeHeld)
            {
                escapeHeld = true;
                web.ExecuteScriptAsync("PET.cancel()");
            }
            else if (!down) escapeHeld = false;
        }

        private async void SendPointer()
        {
            if (sendingPointer || closing) return;
            Point p = PointToClient(Cursor.Position);
            if (lastPointer == p) return;
            lastPointer = p;
            sendingPointer = true;
            try
            {
                // Coalesce on the page's animation frame, including on 30 Hz displays.
                string script = string.Format(CultureInfo.InvariantCulture,
                    "window.hachiPoint=[{0},{1}];", p.X / scale, p.Y / scale) +
                    "if(!window.hachiFrame) window.hachiFrame=requestAnimationFrame(()=>{" +
                    "window.hachiFrame=0;PET.pointer(...window.hachiPoint)})";
                await web.ExecuteScriptAsync(script);
            }
            finally { sendingPointer = false; }
        }

        private void ToggleVisibility()
        {
            mouse.CancelDrag();
            if (Visible)
            {
                routingGuard.Stop();
                HideLayers();
                controller.IsVisible = false;
            }
            else
            {
                Show();
                controller.IsVisible = true;
                Arrange();
                mouse.Present(true);
                routingGuard.Start();
            }
            RefreshPointer();
            RefreshEscape();
        }

        private ToolStripMenuItem ActionMenu()
        {
            var actions = new ToolStripMenuItem("小动作");
            AddAction(actions, "随便来一个", "");
            AddAction(actions, "滚圈圈", "roll");
            AddAction(actions, "弹簧步", "slinky");
            AddAction(actions, "吃小鱼干", "eat");
            AddAction(actions, "洗澡", "bath");
            AddAction(actions, "伸懒腰", "stretch");
            AddAction(actions, "转圈圈", "spin");
            AddAction(actions, "打瞌睡", "doze");
            AddAction(actions, "打游戏", "game");
            AddAction(actions, "变魔术", "magic");
            AddAction(actions, "吹泡泡", "blow");
            AddAction(actions, "跳舞", "dance");
            return actions;
        }

        private void AddAction(ToolStripMenuItem parent, string label, string id)
        {
            // Only the fixed menu identifiers above become script, never a page-supplied value.
            string script = id.Length == 0 ? "PET.act()" : "PET.act('" + id + "')";
            var item = new ToolStripMenuItem(label) { Tag = id };
            item.Click += async delegate { await web.ExecuteScriptAsync(script); };
            parent.DropDownItems.Add(item);
        }

        private ToolStripMenuItem BuddyMenu()
        {
            var buddies = new ToolStripMenuItem("双宠同屏");
            AddBuddy(buddies, "关闭（单只）", "");
            buddies.DropDownItems.Add(new ToolStripSeparator());
            AddBuddy(buddies, "原版", "anime");
            AddBuddy(buddies, "糖猫玩偶", "tang");
            AddBuddy(buddies, "人形", "human");
            AddBuddy(buddies, "龙娘", "gpt");
            AddBuddy(buddies, "龙娘（人形）", "gpt_doll");
            AddBuddy(buddies, "龙娘（礼服）", "gpt_human");
            AddBuddy(buddies, "大肥鱼", "fish");
            return buddies;
        }

        private void AddBuddy(ToolStripMenuItem parent, string label, string id)
        {
            string script = "PET.buddy('" + id + "')";
            var item = new ToolStripMenuItem(label) { Tag = id };
            item.Click += async delegate { await web.ExecuteScriptAsync(script); };
            parent.DropDownItems.Add(item);
        }

        private void BuildMenuItems()
        {
            var toy = Command("拿出逗猫棒", () => state.toy ? "PET.toy(false)" : "PET.toy(true)");
            var laser = Command("打开激光笔", () => state.laser ? "PET.laser(false)" : "PET.laser(true)");
            var ball = Command("丢出毛线球", () => state.ball ? "PET.ball(false)" : "PET.ball(true)");
            var rain = Command("零食雨接接乐", () => state.rain ? "PET.rain(false)" : "PET.rain(true)");
            var ride = Command("猫骑龙 · 传话翻译", () => state.ride ? "PET.ride(false)" : "PET.ride(true)");
            var toss = Command("抛一条小鱼干", () => "PET.toss()");
            var demo = Command("快进看她变长", () => "PET.demo()");
            var actions = ActionMenu();
            menu.Items.Add(actions);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(WaitMenu.Create(watch, ObservationChanged, paths.Isolated));
            var none = Command("不变长", () => "PET.grow('none')");
            var little = Command("一点点（你走开才长）", () => "PET.grow('little')");
            var free = Command("随便长", () => "PET.grow('free')");
            menu.Items.Add(new ToolStripSeparator());
            var anime = Command("原版", () => "PET.skin('anime')");
            var tang = Command("糖猫玩偶", () => "PET.skin('tang')");
            var human = Command("人形", () => "PET.skin('human')");
            var gpt = Command("龙娘", () => "PET.skin('gpt')");
            var gptDoll = Command("龙娘（人形）", () => "PET.skin('gpt_doll')");
            var gptHuman = Command("龙娘（礼服）", () => "PET.skin('gpt_human')");
            var fish = Command("大肥鱼", () => "PET.skin('fish')");
            var buddies = BuddyMenu();
            menu.Items.Add(buddies);
            var sound = Command("出声", () => state.muted ? "PET.mute(false)" : "PET.mute(true)");
            menu.Items.Add(new ToolStripSeparator());
            var small = Command("小只", () => "PET.setSize(0.75)");
            var medium = Command("刚好", () => "PET.setSize(1)");
            var large = Command("大只", () => "PET.setSize(1.4)");
            menu.Items.Add(new ToolStripSeparator());
            Command("叫她回来", () => "PET.home()");
            menu.Items.Add("躲起来 / 出来", null, delegate { ToggleVisibility(); });
            menu.Items.Add("退出", null, delegate { Close(); });
            syncMenu = delegate
            {
                bool isDragon = state.skin == "gpt" || state.skin == "gpt_doll" || state.skin == "gpt_human";
                string toyLabel = isDragon ? "逗龙棒" : state.skin == "fish" ? "逗鱼棒" : "逗猫棒";
                string eatLabel = isDragon ? "吃溏心蛋" : state.skin == "fish" ? "吃白米饭" : "吃小鱼干";
                string tossLabel = isDragon ? "抛一颗溏心蛋" : state.skin == "fish" ? "抛一碗白米饭" : "抛一条小鱼干";
                toy.Text = state.toy ? "收起" + toyLabel : "拿出" + toyLabel;
                laser.Text = state.laser ? "收起激光笔" : "打开激光笔";
                ball.Text = state.ball ? "收起毛线球" : "丢出毛线球";
                rain.Text = state.rain ? "收起零食雨" : "零食雨接接乐";
                ride.Text = state.ride ? "收起猫骑龙" : "猫骑龙 · 传话翻译";
                toss.Text = tossLabel;
                demo.Enabled = none.Enabled = little.Enabled = free.Enabled = state.@long ?? true;
                foreach (ToolStripMenuItem action in actions.DropDownItems)
                {
                    string id = (string)action.Tag;
                    if (id == "eat") action.Text = eatLabel;
                    action.Enabled = state.acts != null &&
                        (id.Length == 0 ? state.acts.Length > 0 : Array.IndexOf(state.acts, id) >= 0);
                }
                none.Checked = state.grow == "none";
                little.Checked = state.grow == "little";
                free.Checked = state.grow == "free";
                anime.Checked = state.skin == "anime";
                tang.Checked = state.skin == "tang";
                human.Checked = state.skin == "human";
                gpt.Checked = state.skin == "gpt";
                gptDoll.Checked = state.skin == "gpt_doll";
                gptHuman.Checked = state.skin == "gpt_human";
                fish.Checked = state.skin == "fish";
                string curBuddy = state.buddy ?? "";
                foreach (ToolStripItem entry in buddies.DropDownItems)
                {
                    var b = entry as ToolStripMenuItem;
                    if (b != null) b.Checked = (string)b.Tag == curBuddy;
                }
                sound.Checked = !state.muted;
                small.Checked = state.size == 0.75;
                medium.Checked = state.size == 1 || state.size == 0;
                large.Checked = state.size == 1.4;
            };
            menu.Opening += delegate { syncMenu(); };
        }

        private void BuildMenu()
        {
            BuildMenuItems();
            tray.Text = Text;
            tray.ContextMenuStrip = menu;
            using (var image = Image.FromFile(Path.Combine(webRoot, "art", "anime", "sit.png")))
            using (var bitmap = new Bitmap(32, 32))
            {
                using (var g = Graphics.FromImage(bitmap))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.DrawImage(image, new Rectangle(0, 0, 32, 32));
                }
                IntPtr handle = bitmap.GetHicon();
                try { tray.Icon = (Icon)Icon.FromHandle(handle).Clone(); }
                finally { Desktop.DestroyIcon(handle); }
            }
            tray.Visible = true;
        }

        private ToolStripMenuItem Command(string name, Func<string> call)
        {
            var item = new ToolStripMenuItem(name);
            item.Click += async delegate { await web.ExecuteScriptAsync(call()); };
            menu.Items.Add(item);
            return item;
        }

        private void Fail(Failure stage, Exception error = null)
        {
            if (closing) return;
            closing = true;
            routingGuard.Stop();
            watchdog.Stop();
            HideLayers();
            exitCode = 1;
            Report(shots, stage, error);
            Close();
        }

        // Keep the UI thread available for BrowserProcessExited. If it never arrives,
        // leave the isolated directory alone rather than removing files in use.
        private async void FinishClose()
        {
            await Task.Yield();
            await Task.WhenAny(paths.Released, Task.Delay(2500));
            waitingForExit = false;
            if (!IsDisposed) Close();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (resourcesClosed)
            {
                if (waitingForExit) e.Cancel = true;
                else base.OnFormClosing(e);
                return;
            }
            resourcesClosed = true;
            closing = true;
            routingGuard.Dispose();
            escapeTimer.Dispose();
            watchdog.Dispose();
            pointer.Dispose();
            agents.Dispose();
            idleTimer.Dispose();
            watch.Dispose();
            tray.Visible = false;
            if (tray.Icon != null) tray.Icon.Dispose();
            tray.Dispose();
            menu.Dispose();
            if (mouse != null) mouse.Dispose();
            if (controller != null)
            {
                controller.RootVisualTarget = null;
                controller.Close();
            }
            if (composition != null) composition.Dispose();
            // WinForms reports a direct WM_CLOSE as TaskManagerClosing.
            // Give isolated WebView2 the same bounded release wait as menu Exit.
            if (paths.Waiting && environment != null &&
                (e.CloseReason == CloseReason.UserClosing || e.CloseReason == CloseReason.TaskManagerClosing))
            {
                waitingForExit = true;
                e.Cancel = true;
                FinishClose();
                return;
            }
            base.OnFormClosing(e);
        }
    }
}
