// 自测的开场那半：故意让网页起不来，看外壳会不会自己救回来。只编入自测版，正式版里没有这些开关
import AppKit
import WebKit

let startTesting = CommandLine.arguments.last == "start"
/// 接下来几次开网页要出什么毛病。block：网页卡死，一声不吭；lost：画布丢了（和 WebKit 等显卡超时后的样子一样）；slow：慢 2.2 秒，但会好
var stall = (kind: "", times: 0)
extension App {
    func stallScript() -> WKUserScript? {
        guard stall.times > 0 else { return nil }; stall.times -= 1
        let js = ["block": "const x=new XMLHttpRequest();x.open('GET','pet://app/__hang',false);x.send()",
                  "lost": "WebGL2RenderingContext.prototype.getShaderParameter=()=>null",
                  "slow": "{const t=Date.now();while(Date.now()-t<2200);}"][stall.kind]!
        return WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }
}
/// 永远不回话的地址：网页同步去问它，就和同步等显卡一样动不了
func hang(_ t: WKURLSchemeTask) -> Bool { t.request.url?.path == "/__hang" }

@MainActor func startTest(_ app: App, _ dir: String) async {
    var bad = 0; let clock = { ProcessInfo.processInfo.systemUptime }
    func check(_ n: String, _ ok: Bool, _ x: String = "") { print(ok ? "  过" : "✗ 没过", n, x); fflush(stdout); if !ok { bad += 1 } }
    func rest(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    func until(_ most: Double, _ ok: () -> Bool) async -> Double { let t = clock(); while !ok(), clock() - t < most { await rest(0.02) }; return clock() - t }
    func js(_ s: String) async -> Any? { try? await app.web.evaluateJavaScript(s) }
    func pid() -> pid_t { app.web.responds(to: NSSelectorFromString("_webProcessIdentifier")) ? (app.web.value(forKey: "_webProcessIdentifier") as? NSNumber)?.int32Value ?? 0 : 0 }
    func say(_ s: Double) -> String { String(format: "%.2f 秒", s) }
    func row(_ t: String) -> NSMenuItem? { app.menuNeedsUpdate(app.menu); return app.menu.items.first { $0.title.hasPrefix(t) } }
    /// 从头开一次：出什么毛病、几次、每次等多久。回来时要么好了，要么到点了
    func begin(_ kind: String, _ times: Int, _ waits: [Double], _ most: Double, _ done: (() -> Bool)? = nil) async -> (Double, Int) {
        stall = (kind, times); app.waits = waits; let from = app.load; app.retry(); let t = await until(most, done ?? { app.ready }); return (t, app.load - from)
    }
    app.buildMenu()
    let first = await until(15) { app.ready }; check("平时：一次就好", app.ready && app.load == 1, say(first))
    check("等的时间：第一次不短于 20 秒", App.waits[0] >= 20 && App.waits.count == 3, "\(App.waits)")

    _ = await js("PET.skin('tang');PET.setSize(1.4);PET.mute(true);PET.grow('free')"); await rest(1.2)
    let keep = "[PET.cfg.skin,localStorage.getItem('size'),PET.sound.on,PET.brain.grow].join(' ')", before = await js(keep) as? String ?? "?"
    var (t, n) = await begin("lost", 1, App.waits, 15); let after = await js(keep) as? String ?? "?"
    check("画布丢了：马上重来，一次就好", app.ready && n == 2 && t < 6, "\(say(t))，开了 \(n) 次网页")
    check("重来以后皮肤、大小、静音、长度都在", before == "tang 1.4 false free" && after == before, after)

    stall = ("block", 1); app.waits = [2, 5, 5]; let from = app.load; app.retry(); weak let old = app.web; await rest(0.8); let was = pid(), alive = was > 0 && kill(was, 0) == 0
    t = await until(12) { app.ready }; check("网页卡死：到点换新的", app.ready && app.load - from == 2, say(t + 0.8))
    let gone = await until(15) { old == nil && kill(was, 0) == -1 && errno == ESRCH }; check("旧的那只连进程一起没了，不会有两只", alive && gone < 15 && old == nil && pid() != was && app.win.contentView === app.web, say(gone))

    (t, n) = await begin("block", 3, [1, 1, 1], 8) { app.gaveUp }; check("三次都不行：出提示，不再重开", app.gaveUp && n == 3 && app.note?.superview === app.web, "\(say(t))，开了 \(n) 次网页")
    if let b = app.note, let r = b.bitmapImageRepForCachingDisplay(in: b.bounds) { b.cacheDisplay(in: b.bounds, to: r); try? r.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: dir + "/提示.png")) }
    let off = ["原版", "拿出逗猫棒", "小动作", "随便长"].allSatisfy { row($0)?.isEnabled == false }, quit = row("退出"), again = row("再试一次")
    check("菜单：退出能点，再试一次出来了，别的先灰着", off && quit?.isEnabled == true && quit?.action != nil && again?.isHidden == false && again?.isEnabled == true, "")
    if let i = again { stall.times = 0; app.waits = App.waits; NSApp.sendAction(i.action!, to: i.target, from: i) }
    t = await until(15) { app.ready }; check("点「再试一次」：好了，提示收走，菜单恢复", app.ready && app.note == nil && row("再试一次")?.isHidden == true && row("原版")?.isEnabled == true, say(t))

    (t, n) = await begin("slow", 9, [1, 1.5, 1.5], 12); check("机器慢：最后一次不关网页，慢慢起来也算数", app.ready && n == 3 && !app.gaveUp && app.note == nil, "\(say(t))，开了 \(n) 次网页")
    (t, n) = await begin("block", 1, App.waits, 40); check("照正式的时间等一遍", app.ready && n == 2 && t > 20 && t < 26, say(t))
    exit(bad == 0 ? 0 : 1)
}
