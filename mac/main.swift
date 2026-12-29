// 哈基米桌宠 · macOS 外壳：一块透明窗口 + 网页渲染，只有点到她身上时才接鼠标
// 和网页怎么对话见 BRIDGE.md；开网页和没起来时重来在 startup.swift，看 Agent 在 agents.swift，菜单在 menu.swift，屏幕和全屏在 screens.swift，人在不在在 presence.swift
import AppKit
import WebKit

final class Files: NSObject, WKURLSchemeHandler {          // pet:// → 包里的 web 目录
    let root = Bundle.main.resourceURL!.appendingPathComponent("web").standardizedFileURL
    let types = ["html": "text/html", "js": "text/javascript", "json": "application/json", "png": "image/png", "m4a": "audio/mp4"]
    func webView(_ w: WKWebView, start t: WKURLSchemeTask) {
        #if SELFTEST
        if hang(t) { return }
        #endif
        let u = t.request.url!, f = root.appendingPathComponent(u.path).standardizedFileURL.resolvingSymlinksInPath()
        guard u.host == "app", f.path.hasPrefix(root.resolvingSymlinksInPath().path + "/"), let d = try? Data(contentsOf: f) else { t.didFailWithError(URLError(.fileDoesNotExist)); return }
        t.didReceive(HTTPURLResponse(url: u, statusCode: 200, httpVersion: nil, headerFields:
            ["Content-Type": types[f.pathExtension] ?? "application/octet-stream", "Content-Length": "\(d.count)"])!)
        t.didReceive(d); t.didFinish()
    }
    func webView(_ w: WKWebView, stop t: WKURLSchemeTask) {}
}

final class PetView: WKWebView { override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true } }

final class App: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    var win: NSPanel!, web: PetView!, item: NSStatusItem!, rects: [CGRect] = []
    let menu = NSMenu()
    var state: [String: Any] = [:], wantPointer = false, every = 0.016, sentAt = 0.0, sentP = CGPoint.zero, seenP = CGPoint.zero, movedAt = 0.0, timer: Timer?, escapeHeld = false
    var hiddenByUser = false, hiddenByFull = false, hideInFullscreen = UserDefaults.standard.bool(forKey: "hideInFullscreen"), fullSeen = 0, spaceSyncTries = 0, fakeArea: NSRect?, idleTold = (0.0, 0.0), film = false, filmTold = false
    var config: WKWebViewConfiguration!, ready = false, tries = 0, load = 0, gaveUp = false, note: NSView?, waits = App.waits      // 见 startup.swift
    #if SELFTEST
    let watch = AgentWatch()
    let testing = true
    #else
    let watch = AgentWatch(memory: .local())
    let testing = false
    #endif
    var waitMenu: WaitMenu?

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let local = action.request.url?.absoluteString == "pet://app/index.html"
        decisionHandler(local && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    func applicationDidFinishLaunching(_ n: Notification) {
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(Files(), forURLScheme: "pet")
        c.userContentController.add(self, name: "pet")
        c.mediaTypesRequiringUserActionForPlayback = []
        if testing { c.websiteDataStore = .nonPersistent() }                 // 测试用一次性的存储，碰不到你的设置和纪录
        config = c
        win = NSPanel(contentRect: area(), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        win.isOpaque = false; win.backgroundColor = .clear; win.hasShadow = false; win.hidesOnDeactivate = false
        win.level = .floating; applyFullscreenBehavior()
        win.ignoresMouseEvents = true
        if testing { win.alphaValue = 0 }
        win.orderFrontRegardless()
        loadPage()
        if !testing { buildMenu(); poll() }
        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            self?.settle()
        }
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.activeSpaceDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self = self, !self.testing else { return }
            self.spaceSyncTries = 0
            self.settle()
            if !self.hideInFullscreen && !self.hiddenByUser && !self.hiddenByFull { self.win.orderFrontRegardless() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in
                guard let self = self, !self.testing else { return }
                self.settle()
                if !self.hideInFullscreen && !self.hiddenByUser && !self.hiddenByFull { self.win.orderFrontRegardless() }
            }
        }
        #if SELFTEST
        if startTesting { Task { @MainActor in await startTest(self, CommandLine.arguments[2]) } }
        #endif
    }
    func applyFullscreenBehavior() {
        win.collectionBehavior = hideInFullscreen
            ? [.canJoinAllSpaces, .stationary, .fullScreenNone]
            : [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary]
    }
    func hits(_ p: CGPoint) -> Bool { rects.contains { $0.contains(p) } }

    /// 自己去问光标在哪，不装全局鼠标监听：监听会把每次移动都送过来，用户一动鼠标就费电。
    /// 离她远一秒问 5 次，靠近了 30 次，拿着逗猫棒 60 次；光标停住不动就放慢
    func poll() {
        track(); checkIdle(ProcessInfo.processInfo.systemUptime)
        DispatchQueue.main.asyncAfter(deadline: .now() + pace(ProcessInfo.processInfo.systemUptime)) { [weak self] in self?.poll() }
    }
    var interactiveActive: Bool {
        (state["rain"] as? Bool ?? false) || (state["laser"] as? Bool ?? false) ||
        (state["ball"] as? Bool ?? false) || (state["snack"] as? Bool ?? false) ||
        (state["ride"] as? Bool ?? false)
    }
    func pace(_ now: Double) -> Double {
        if !win.isVisible { return 1 }
        if wantPointer, every < 0.02 { return now - movedAt < 3 ? 1.0 / 60 : 0.05 }
        if interactiveActive { return 0.05 }
        if now - movedAt > 1 { return 0.2 }
        let p = CGPoint(x: seenP.x - win.frame.minX, y: win.frame.maxY - seenP.y)
        return rects.contains { $0.insetBy(dx: -350, dy: -350).contains(p) } ? 1.0 / 30 : wantPointer ? 0.1 : 0.2
    }
    /// 该接鼠标还是该穿透；需要时把位置告诉网页
    func track() {
        guard !testing else { return }
        if win.isVisible && interactiveActive {
            let down = CGEventSource.keyState(.combinedSessionState, key: 53)
            if down && !escapeHeld { escapeHeld = true; js("PET.cancel()") }
            else if !down { escapeHeld = false }
        } else { escapeHeld = false }
        track(NSEvent.mouseLocation, down: NSEvent.pressedMouseButtons & 1 == 1)
    }
    func track(_ m: CGPoint, down: Bool) {
        let f = win.frame, p = CGPoint(x: m.x - f.minX, y: f.maxY - m.y), now = ProcessInfo.processInfo.systemUptime
        if m != seenP { seenP = m; movedAt = now }
        if wantPointer, p != sentP, now - sentAt >= every - 0.002 { sentAt = now; sentP = p; js("PET.pointer(\(p.x),\(p.y))") }   // 网页说多久要一次就多久给一次
        if down { return }                                     // 拖着的时候不切换
        let through = !hits(p); if win.ignoresMouseEvents != through { win.ignoresMouseEvents = through }
    }
    func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
        guard m.webView === web, m.frameInfo.isMainFrame, m.frameInfo.request.url?.scheme == "pet",
              m.frameInfo.request.url?.host == "app", let b = m.body as? [String: Any], let t = b["type"] as? String else { return }
        switch t {
        case "hit":
            rects = ((b["rects"] as? [[Double]]) ?? []).filter { $0.count == 4 }.map { CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) }
            track()
        case "want": wantPointer = b["pointer"] as? Bool ?? false; every = max(16, b["every"] as? Double ?? 16) / 1000; track()
        case "state":
            let wasInteractive = interactiveActive
            state = b
            if !wasInteractive && interactiveActive { escapeHeld = CGEventSource.keyState(.combinedSessionState, key: 53) }
            else if !interactiveActive { escapeHeld = false }
        case "menu": menu.popUp(positioning: nil, at: NSEvent.mouseLocation, in: nil)
        case "failed": pageFailed()
        case "ready":
            pageReady(); idleTold = (0, 0); filmTold = false      // 新网页什么都还不知道，从头告诉它
            #if SELFTEST
            if startTesting { return }
            let args = CommandLine.arguments
            guard args.count == 3 || args.count == 4, args[1] == "--selftest" else { exit(2) }
            Task { @MainActor in await selfTest(self, args[2], args.count == 4 ? args[3] : "all") }
            #else
            startTimer()
            #endif
        default: break
        }
    }

    func js(_ s: String) { web.evaluateJavaScript(s) }

    func applicationWillTerminate(_ notification: Notification) { watch.shutdown() }

    func observationChanged(stopped: Source?) {
        if watch.empty {
            js("PET.stopAgents()")
            idleTold = (0, 0)
            film = false
        } else if let stopped = stopped {
            js("PET.stopAgents('\(stopped.title)')")
        } else {
            checkFilm()
            checkIdle(ProcessInfo.processInfo.systemUptime)
        }
    }

    func startTimer() {
        guard timer == nil else { return }
        timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in self?.refresh() }
        timer?.tolerance = 0.5
        refresh()
    }

    func refresh() {
        settle()
        checkFullscreen()
        guard !watch.empty else { return }
        checkFilm()
        // Local nonblocking FIFOs. Keep delivery and menu actions in the same order.
        let rows = watch.pageState { self.observationChanged(stopped: $0) }
        js("PET.agents(\(rows))")
    }
}

let app = NSApplication.shared, delegate = App()
app.setActivationPolicy(.accessory); app.delegate = delegate; app.run()
