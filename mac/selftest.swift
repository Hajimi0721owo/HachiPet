// HachiPet --selftest <目录>：向自己的窗口发鼠标事件，走一遍 点 → 拎 → 松手 → Agent 干活 → 逗猫棒 → 睡觉，并截图；外壳那半在 selftest_shell.swift
// 全程静音，设置和纪录用一次性的存储。只编入自测版。
import AppKit
import WebKit

@MainActor func selfTest(_ app: App, _ dir: String, _ part: String) async {
    let win = app.win!, web = app.web!, H = win.frame.height; var bad = 0
    func js(_ s: String) async -> Any? { try? await web.evaluateJavaScript(s) }
    func wait(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    func check(_ n: String, _ ok: Bool, _ x: String = "") { print(ok ? "  过" : "✗ 没过", n, x); fflush(stdout); if !ok { bad += 1 } }
    func send(_ t: NSEvent.EventType, _ x: Double, _ y: Double) {
        let e = NSEvent.mouseEvent(with: t, location: NSPoint(x: x, y: H - y), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                   windowNumber: win.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!
        win.sendEvent(e)
    }
    func shot(_ n: String) async {
        let c = WKSnapshotConfiguration(); c.afterScreenUpdates = false
        guard let i = try? await web.takeSnapshot(configuration: c), let t = i.tiffRepresentation,
              let p = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) else { check("截图 " + n, false); return }
        try? p.write(to: URL(fileURLWithPath: dir + "/\(n).png"))
    }
    func num(_ s: String) async -> Double { (await js(s) as? NSNumber)?.doubleValue ?? .nan }
    func look() async -> String { await js("PET.look()") as? String ?? "?" }

    check("默认无会话观察", app.watch.empty)
    await wait(1.5)
    let snd = await js("PET.sound.state+' '+PET.sound.loaded") as? String ?? "?"; check("台词齐", snd.hasSuffix(" 10"), snd)
    if part == "reader" {
        // Synthetic badge + native click test. No real reader or session data.
        let root = URL(fileURLWithPath: "/")
        check("兼容哈基麦授权摘要", ReplyReader.scope(root, "demo-1") ==
              "55e16bfb5d18a23bca14032d003eb6b7d4d31d2ceaca3b54d10ae6b5534b7284")
        check("无效授权", ["", "x y", "x\n", String(repeating: "a", count: 129)].allSatisfy {
            ReplyReader.scope(root, $0) == nil
        })
        app.buildMenu()
        app.menuNeedsUpdate(app.menu)
        check("朗读入口", app.menu.item(withTitle: "启用回复朗读")?.isEnabled == true &&
              app.menu.item(withTitle: "停止本次朗读")?.isHidden == true && !app.reader.enabled)
        _ = await js("PET.mute(true); PET.setSize(1); PET.home()")
        for skin in ["anime", "tang", "human"] {
            _ = await js("PET.skin('\(skin)')")
            await wait(0.7)
            check("更换皮肤 " + skin, await js("PET.cfg.skin") as? String == skin)
            for mode in ["ready", "preparing", "playing", "error", "off"] {
                _ = await js("PET.reader('\(mode)')")
                await wait(0.14)
                let truth = await js("""
                    (() => {
                      const e = document.getElementById('reader'), s = getComputedStyle(e);
                      const r = e.getBoundingClientRect(), mode = '\(mode)';
                      const active = ['preparing','playing'].includes(mode);
                      if (PET.sound.reading !== active || PET.sound.on) return false;
                      if (mode === 'off') return !document.body.dataset.reader && s.display === 'none';
                      return document.body.dataset.reader === mode && s.visibility === 'visible' &&
                        s.pointerEvents === 'none' && s.opacity === '1' && r.width > 80 &&
                        r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
                    })()
                """)
                check(skin + " " + mode, truth as? Bool == true)
                if mode == "playing" {
                    await shot("reader_" + skin)
                    let count = app.readerStopTests
                    if let hit = app.rects.first {
                        send(.leftMouseDown, hit.midX, hit.midY)
                        send(.leftMouseUp, hit.midX, hit.midY)
                        await wait(0.15)
                    }
                    check(skin + " 点击打断", app.readerStopTests == count + 1)
                }
            }
        }
        check("朗读和陪伴均未启动", app.watch.empty && !app.reader.enabled)
        exit(bad == 0 ? 0 : 1)
    }
    if part == "smoke" {
        let idle = await js("!PET.sound.on && PET.cfg.skin==='anime' && PET.body.mode==='sit'") as? Bool
        check("启动后默认静音、原版坐好", app.ready && !app.gaveUp && idle == true, "载入次数 \(app.load)")
        exit(bad == 0 ? 0 : 1)
    }
    _ = await js("PET.mute(true);PET.setSize(1);PET.skin('anime');PET.home()"); await wait(0.8)
    var now = Date().timeIntervalSince1970
    func agents(_ l: [(String, Double, Bool)]) async { _ = await js("PET.agents([" + l.enumerated().map { "{id:'\($0)',who:'\($1.0)',start:\(now - $1.1),working:\($1.2),end:Date.now()/1000}" }.joined(separator: ",") + "])") }
    // 用窗口内的合成拖拽覆盖完整事件链；同一轮再次推送工作状态，不能把她叫起来。
    for skin in part == "human" || part == "mem" ? [] : ["anime", "tang"] {
        _ = await js("PET.skin('\(skin)')")
        _ = await js("PET.grow('little'); PET.user(0,false); PET.home()")
        await agents([("Codex", 500, true), ("Claude Code", 200, true)])
        await wait(1.5)
        let x = await num("PET.body.H.x")
        let y = await num("PET.body.H.y - 50")
        let currentSkin = await js("PET.cfg.skin") as? String
        check("\(skin) 正在工作", await look() == "noodle_work" && currentSkin == skin, "")
        send(.leftMouseDown, x, y)
        for i in 1...12 {
            send(.leftMouseDragged, x - Double(i), y + Double(i) * 8)
            await wait(0.02)
        }
        await wait(0.1)
        check("\(skin) 向下拖动时能抓住", await js("PET.body.mode") as? String == "held", "")
        send(.leftMouseUp, x - 12, y + 96)
        await wait(1)
        await agents([("Codex", 500, true), ("Claude Code", 200, true)])
        await wait(1)
        let result = await js("[PET.body.mode, PET.brain.tucked, PET.brain.working().length, localStorage.getItem('grow')].join(' ')") as? String
        check("\(skin) 下拖松手后保持坐姿，两个任务继续，长度设置没变", result == "sit true 2 little", result ?? "?")
        await shot("14_下拖收起_\(skin)")
    }
    if part == "tuck" { exit(bad == 0 ? 0 : 1) }
    if part == "mem" { await danceHold(app); exit(0) }
    if part == "menu" { await menuTest(app) { check($0, $1, $2) }; exit(bad == 0 ? 0 : 1) }
    _ = await js("PET.agents([]); PET.grow('little'); PET.skin('anime'); PET.home()")
    await wait(0.8)
    if part == "all" || part == "human" { await humanTest(app, { check($0, $1, $2) }, shot); if part == "human" { exit(bad == 0 ? 0 : 1) } }
    if part == "all" || part == "dance" { await danceTest(app, { check($0, $1, $2) }, shot); if part == "dance" { exit(bad == 0 ? 0 : 1) } }
    if part != "play" && part != "acts" { await shellTest(app, check, shot, agents) }
    let tall = "PET.body.size/PET.body.dim.nat"
    if part != "shell" && part != "acts" {
    await shot("1_坐")
    let x = await num("PET.body.F.x"), y = H - 70
    check("命中区只盖住她", app.hits(CGPoint(x: x, y: y)) && !app.hits(CGPoint(x: x, y: 200)) && !app.hits(CGPoint(x: 100, y: y)), "\(app.rects)")
    send(.leftMouseDown, x, y); await wait(0.05); send(.leftMouseUp, x, y); await wait(0.2)
    check("点一下会笑", await look() == "sit_happy"); await wait(2)
    send(.leftMouseDown, x, y)
    for i in 1...30 { send(.leftMouseDragged, x, y - Double(i) * 12); await wait(0.016) }
    await wait(0.6); let r1 = await num("PET.ratio()"); check("拎起来变长条", await look() == "noodle_held", "\(r1)"); await shot("2_拎")
    check("提起来脚就离地", await num("PET.body.floor-PET.body.F.y") > 20)
    for i in 1...6 { send(.leftMouseDragged, x - Double(i) * 30, y - 360 - Double(i) * 55); await wait(0.016) }                   // 猛地一拉：靠脚的惯性拉长，过一会儿自己缩回来
    var r2 = 0.0; for i in 0..<20 { let r = await num("PET.ratio()"); if r > r2 { r2 = r }; if i == 4 { await shot("3_超长") }; await wait(0.016) }; check("猛地一拉：拉得更长", r2 > r1 + 0.5, "\(r1) → \(r2)")
    await wait(1); let r3 = await num("PET.ratio()"); check("举着不动：自己缩回来", r3 < r2 - 0.4, "\(r3)")
    send(.leftMouseUp, x - 180, y - 690); await wait(0.1); check("松手先愣住", await look() == "noodle_free"); await shot("4_松手")
    await wait(1.6); check("弹回来坐好", await js("PET.body.mode") as? String == "sit"); await shot("5_坐回")
    // 坐着横拖：贴着地滑；甩出去接着滑、撞边弹回来；命中框跟着走
    for skin in ["anime", "tang", "human"] {
        _ = await js("PET.skin('\(skin)')"); await wait(0.8); _ = await js("PET.brain.home=false;PET.home();PET.body.F.x=500"); await wait(0.3)
        send(.leftMouseDown, 500, y); for i in 1...14 { send(.leftMouseDragged, 500 + Double(i) * 30, y); await wait(0.016) }
        let slid = await js("PET.body.mode+' '+PET.body.planted") as? String, sx = await num("PET.body.F.x"); check("\(skin) 横着拖：贴着地滑，不变长条", slid == "sit true" && sx > 700, "\(slid ?? "?") \(sx)")
        send(.leftMouseUp, 920, y); await wait(0.25); let mx = await num("PET.body.F.x"); await wait(0.03); check("\(skin) 甩出去接着滑，命中框跟着走", mx > sx + 80 && !app.hits(CGPoint(x: 500, y: y)) && app.rects.contains { abs($0.midX - mx) < 120 }, "\(sx) → \(mx)")
        _ = await js("PET.brain.home=false;PET.home()"); await wait(0.3)
    }
    _ = await js("PET.skin('anime')"); await wait(0.8); _ = await js("PET.home()")

    // 从这组任务开始计时，避免前面测试的耗时让 30 秒的短任务跨过 45 秒起身线。
    now = Date().timeIntervalSince1970
    _ = await js("PET.grow('little');PET.user(0,false);PET.home();PET.pointer(40,40)"); await agents([("Claude Code", 30, true)]); await wait(0.5); check("刚开工先不动", await js("PET.body.mode") as? String == "sit")
    await agents([("Claude Code", 200, true)]); await wait(3); check("干活就站起来敲电脑", await look() == "noodle_work"); await shot("6_干活")
    let g = app.rects; check("干活时只有头挡鼠标", g.count == 1 && g[0].height < 200, "\(g)")
    await agents([("Claude Code", 9000, true), ("Codex", 300, true)]); _ = await js("PET.brain.grown=9000"); await wait(1.5); let t1 = await num(tall); check("有人在用电脑：干两个半小时也不超过封顶", t1 < 0.9, "\(t1) 个身长")
    // 走开：先看真的在慢慢长，再把长度拨到快倒挂，免得真等一分钟
    _ = await js("PET.user(600,false)"); await wait(1.5); let t2 = await num(tall); check("人走开了：慢慢长", t2 > t1 + 0.02 && t2 < t1 + 0.3, "\(t2)")
    _ = await js("PET.brain.grown=1500;PET.body.grow.L=PET.body.grow.track.up+PET.body.grow.track.arc+40"); await wait(1); let t3 = await num(tall)
    check("长过屏幕顶、倒挂", await look() == "hang", "\(t3)"); await shot("7_倒挂")
    _ = await js("PET.pointer(PET.body.F.x,600)"); await wait(0.6); check("光标碰到长身子会让开", await js("document.body.classList.contains('see')") as? Bool == true)
    _ = await js("PET.pointer(40,40);PET.user(0,false)"); var took = 0.0; while took < 4, await num(tall) > 0.9 { await wait(0.05); took += 0.05 }
    check("一动键鼠：2 秒内收回", took < 2, String(format: "%.2f 秒", took)); await wait(0.2); await shot("8_收回")
    let hx = await num("PET.body.H.x"), hy = await num("PET.body.H.y-50"); send(.leftMouseDown, hx, hy); await wait(0.05); send(.leftMouseUp, hx, hy); await wait(1)
    check("点一下头：坐下，这一轮不长了", await js("PET.body.mode+' '+PET.brain.tucked") as? String == "sit true")
    await agents([("Claude Code", 9000, false), ("Codex", 300, false)])
    // Mirror the native timer. Empty polls still sync the page clock when rendering slows.
    for _ in 0..<3 {
        await wait(2)
        await agents([])
    }
    await wait(1)
    let bubble = await js("document.getElementById('say').textContent") as? String ?? ""
    let visible = await js("PET.body.mode+document.getElementById('say').className") as? String
    check("收工报信", visible == "sitpill on" && bubble.hasPrefix("2 件活干完啦！"), bubble)
    await shot("8_报信")
    // 按住头拖：还是拎
    _ = await js("PET.brain.fold=null;PET.brain.cool=0"); await agents([("Codex", 500, true)]); await wait(2.5); let kx = await num("PET.body.H.x"), ky = await num("PET.body.H.y-50")
    send(.leftMouseDown, kx, ky); for i in 1...20 { send(.leftMouseDragged, kx - Double(i) * 8, ky - Double(i) * 10); await wait(0.016) }; await wait(0.2); check("站着时按住拖：拎起来", await js("PET.body.mode") as? String == "held"); send(.leftMouseUp, kx - 160, ky - 200); await wait(1)
    await agents([]); _ = await js("PET.pointer(\(x - 260),160);PET.toy(true)"); await wait(0.1)
    check("逗猫棒要光标", app.wantPointer)
    for i in 1...75 { _ = await js("PET.pointer(\(x - 260 + 120 * sin(Double(i) * 0.13)),\(170 + 40 * cos(Double(i) * 0.2)))"); await wait(0.016) }
    check("站起来够逗猫棒", await look() == "noodle_reach"); await shot("9_逗猫")
    for _ in 1...40 where await num("PET.brain.hug") <= 0 { await wait(0.1) }
    await wait(1.0); check("抓到抱住", await look() == "sit_hug"); await shot("10_抱住")
    _ = await js("PET.toy(false);PET.brain.hug=0;PET.brain.last=null;PET.brain.idle=9999"); await wait(0.6); check("闲久了睡着", await look() == "sit_sleep"); await shot("11_睡觉")
    }
    if part != "shell" && part != "play" {
    // 没有 Agent，走开也偷偷长；一回来就缩回去坐下
    _ = await js("PET.brain.wake();PET.brain.cool=0;PET.brain.fun=999;PET.agents([]);PET.home();PET.user(600,false)"); await wait(1.5); let s1 = await num(tall); await wait(1.5); let s2 = await num(tall)
    check("没有 Agent，走开也偷偷长，不戴工作眼镜", await look() == "noodle_free" && s2 > s1 + 0.02, "\(s1) → \(s2)"); await shot("12_偷偷长")
    // 她的钟和真实的钟一起记：透明的自测窗口可能被系统降频，光看秒数会冤枉她
    _ = await js("PET.user(0,false)"); let c0 = Date(), b0 = await num("PET.brain.t")
    for _ in 1...150 { if await js("PET.body.mode") as? String == "sit" { break }; await wait(0.1) }
    let real = Date().timeIntervalSince(c0), hers = await num("PET.brain.t") - b0
    check("回来了：缩回去坐下", await js("PET.body.mode") as? String == "sit" && hers < 5, String(format: "她的钟 %.1f 秒，真实 %.1f 秒 ", hers, real) + (await js("[PET.body.mode,PET.brain.last,PET.brain.gone,PET.brain.still,document.hidden].join(' ')") as? String ?? "?"))
    // 小动作：真的加载贴图、真的演完
    for (name, looks) in [("roll", ["noodle_free"]), ("slinky", ["noodle_reach", "hang"]), ("eat", ["eat_a", "eat_b", "eat_c"]), ("bath", ["bath_a", "bath_b"])] {
        for _ in 1...60 where await js("PET.body.planted&&!PET.brain.home") as? Bool != true { await wait(0.1) }
        _ = await js("void PET.act('\(name)')"); var seen = Set<String>(), t = 0.0, began = false
        while t < 16 { await wait(0.1); t += 0.1; seen.insert(await look()); let on = await js("PET.body.mode==='act'||PET.brain.busy===true") as? Bool == true; if on { began = true } else if began { break }; if abs(t - 2.4) < 0.05 { await shot("13_\(name)") } }
        let seated = await js("PET.body.mode") as? String == "sit"
        check("小动作 \(name)", began && t < 15 && looks.allSatisfy { seen.contains($0) } && seated, String(format: "%.1f 秒 ", t) + seen.sorted().joined(separator: " "))
    }
    await menuTest(app) { check($0, $1, $2) }
    }
    exit(bad == 0 ? 0 : 1)
}
