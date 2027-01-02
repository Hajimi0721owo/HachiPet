// 开网页，等它说「准备好了」；等不到就换一个新的重来，别让她悄悄地没了
// 起因：显卡进程冷启动时要给系统共用的着色器缓存上锁，偶尔会等住。WebKit 等 15 秒就把画布判成丢失，网页一问三不知，报错退出，从此没有下文
import AppKit
import WebKit

extension App {
    /// 每次等多久（秒）。平时一秒内就好，量到最慢 5.5 秒（刚构建完头一回打开）；20 秒是它的三倍多，也比 WebKit 自己放弃的 15 秒长。
    /// 最后一次超时只出提示，不关网页：真是机器慢的，慢慢起来也算数
    static let waits = [20.0, 30.0, 30.0]
    /// 网页还没起来就报错：马上告诉外壳，不用干等。只说「没成」，不带报错内容
    static let tellFailure = WKUserScript(source: """
        for (const k of ['error', 'unhandledrejection']) addEventListener(k, e => {
          if (!window.PET && (e.target === window || e.target?.tagName === 'SCRIPT')) webkit.messageHandlers.pet.postMessage({ type: 'failed' });
        }, true);
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true)

    /// 换一个新网页。旧的连同它的进程一起丢掉，窗口里永远只有一只；设置存在系统里，新网页照样读得到
    func loadPage() {
        ready = false; tries += 1; load += 1; let mine = load
        web?.navigationDelegate = nil; web?.stopLoading()
        rects = []; wantPointer = false; win.ignoresMouseEvents = true
        config.userContentController.removeAllUserScripts(); config.userContentController.addUserScript(App.tellFailure)
        #if SELFTEST
        if let s = stallScript() { config.userContentController.addUserScript(s) }
        #endif
        web = PetView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        if testing, web.responds(to: NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")) { web.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
        win.contentView = web
        web.load(URLRequest(url: URL(string: "pet://app/index.html")!))
        DispatchQueue.main.asyncAfter(deadline: .now() + waits[min(tries, waits.count) - 1]) { [weak self] in self?.notReady(mine) }
    }
    func pageReady() { ready = true; tries = 0; gaveUp = false; note?.removeFromSuperview(); note = nil }
    /// 网页自己说没成，或者它的进程没了：歇一秒再来
    func pageFailed() { if !testing { reader.stop() }; let mine = load; if !ready { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in self?.notReady(mine) } } }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { if w === web { pageFailed() } }
    private func notReady(_ which: Int) {
        guard !ready, which == load, !gaveUp else { return }          // 已经好了，或者早换过新的了
        if tries < waits.count { loadPage() } else { gaveUp = true; showNote() }
    }
    @objc func retry() { tries = 0; gaveUp = false; note?.removeFromSuperview(); note = nil; loadPage() }

    /// 右下角一张小纸条，半分钟后自己收走；菜单里的「再试一次」一直在
    private func showNote() {
        let t = NSTextField(wrappingLabelWithString: "哈基米没起来。\n点菜单栏的小猫图标，选「再试一次」。\n还不行的话，重启电脑再打开。")
        t.font = .systemFont(ofSize: 14, weight: .semibold); t.textColor = NSColor(red: 0.29, green: 0.23, blue: 0.55, alpha: 1); t.isSelectable = false
        let s = t.fittingSize, b = NSView(frame: NSRect(x: win.frame.width - s.width - 60, y: 24, width: s.width + 36, height: s.height + 24))
        b.wantsLayer = true; b.layer?.cornerRadius = 16; b.layer?.borderWidth = 2.5
        b.layer?.backgroundColor = NSColor(red: 1, green: 0.98, blue: 0.965, alpha: 1).cgColor; b.layer?.borderColor = NSColor(red: 0.17, green: 0.14, blue: 0.31, alpha: 1).cgColor
        t.frame = NSRect(x: 18, y: 12, width: s.width, height: s.height); b.autoresizingMask = [.minXMargin, .maxYMargin]; b.addSubview(t); web.addSubview(b); note = b
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak b] in b?.removeFromSuperview() }
    }
}
