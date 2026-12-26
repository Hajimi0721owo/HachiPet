// 自测的人形那半：不变长、干活敲电脑、走开偷懒、回来就藏
import AppKit
import WebKit

@MainActor func humanTest(_ app: App, _ check: (String, Bool, String) -> Void, _ shot: (String) async -> Void) async {
    let win = app.win!, web = app.web!, H = win.frame.height
    func look() async -> String { await js("PET.look()") as? String ?? "?" }
    func num(_ s: String) async -> Double { (await js(s) as? NSNumber)?.doubleValue ?? .nan }
    func js(_ s: String) async -> Any? { try? await web.evaluateJavaScript(s) }
    func wait(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    func send(_ t: NSEvent.EventType, _ x: Double, _ y: Double) {
        win.sendEvent(NSEvent.mouseEvent(with: t, location: NSPoint(x: x, y: H - y), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: win.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!)
    }
    /// 等到画面里出现想要的图（她会眨眼、会换手，不能只看一眼）
    func see(_ want: Set<String>, _ secs: Double) async -> Bool { var t = 0.0; while t < secs { if want.contains(await look()) { return true }; await wait(0.08); t += 0.08 }; return false }
    let run = { (work: Bool) in "PET.agents([{id:'h',who:'Claude Code',start:Date.now()/1000-200,working:\(work),end:Date.now()/1000}])" }

    _ = await js("PET.agents([]);PET.user(0,false);PET.skin('human')"); await wait(1.2); _ = await js("PET.home();PET.brain.fun=999;PET.brain.wander=999;PET.brain.cool=0")
    check("换成人形", await js("PET.cfg.skin") as? String == "human" && app.state["long"] as? Bool == false, ""); await shot("20_人形坐")
    app.menuNeedsUpdate(app.menu); let on = { (t: String) in app.menu.items.first { $0.title == t }?.isEnabled }
    check("菜单里和长度有关的灰掉", app.menu.items.isEmpty || on("随便长") == false && on("快进看她变长") == false && on("大只") == true, "")
    let x = await num("PET.body.F.x"), y = H - 70
    send(.leftMouseDown, x, y); await wait(0.05); send(.leftMouseUp, x, y); let smile = await see(["sit_happy"], 0.6), love = await num("PET.fx.list.length"); check("人形：点一下会笑，冒爱心", smile && love > 0, ""); await wait(4)
    for _ in 0..<4 { send(.leftMouseDown, x, y); await wait(0.05); send(.leftMouseUp, x, y); await wait(0.15) }
    check("人形：戳烦了闹别扭", await see(["pout"], 1), await look()); await wait(3.5); check("人形：特效会自己散掉", await num("PET.fx.list.length") == 0, "")
    send(.leftMouseDown, x, y); for i in 1...30 { send(.leftMouseDragged, x - Double(i) * 6, y - Double(i) * 14); await wait(0.016) }
    let kick = await see(["held_b"], 3), long = await num("PET.ratio()"); check("人形：拎起来蹬腿，不变长", kick && long > 0.9 && long < 1.02, "\(long) 个身长"); await shot("21_人形拎")
    send(.leftMouseUp, x - 180, y - 420); await wait(2.5); check("人形：松手坐好", await js("PET.body.mode") as? String == "sit", "")
    _ = await js("PET.home();" + run(true)); check("人形：干活坐着敲电脑", await see(["work_b"], 3), await look()); await wait(0.5); await shot("22_人形干活")
    _ = await js("PET.user(600,false)"); check("人形：你走开就偷懒", await see(["lazy_a", "lazy_b"], 2), await look()); await shot("23_人形偷懒")
    _ = await js("PET.user(0,false)"); check("人形：你一回来就藏", await see(["hide"], 1.5), await look()); await shot("24_人形藏")
    check("人形：藏好接着干", await see(["work_a", "work_b"], 6), await look())
    _ = await js("PET.brain.peak=600"); _ = await js(run(false)); await wait(8); let told = await js("document.getElementById('say').textContent") as? String ?? ""; check("人形：收工报信，不说长到几米", await js("document.getElementById('say').className") as? String == "pill on" && told.contains("干完啦") && !told.contains("米"), told)
    _ = await js("PET.agents([]);PET.home()"); await wait(1)
    for (name, looks) in [("eat", ["eat_a", "eat_b", "eat_c"]), ("stretch", ["stretch"]), ("spin", ["stand", "pose"]), ("doze", ["doze", "startle"]), ("game", ["game_a", "game_b"]), ("magic", ["magic_a", "magic_b"]), ("blow", ["blow"])] {
        _ = await js("void PET.act('\(name)')"); var seen = Set<String>(), t = 0.0, began = false
        while t < 12 { await wait(0.08); t += 0.08; seen.insert(await look()); let busy = await js("PET.brain.busy===true") as? Bool == true; if busy { began = true } else if began { break } }
        check("人形小动作 \(name)", began && t < 11 && looks.allSatisfy { seen.contains($0) }, String(format: "%.1f 秒 ", t) + seen.sorted().joined(separator: " "))
    }
    let bx = await num("PET.body.F.x"); _ = await js("PET.pointer(\(bx - 160),\(H - 330));PET.toy(true)")
    let tip = await see(["reach"], 3); check("人形：踮脚够玩偶", tip, ""); check("人形：抱到了", await see(["sit_hug"], 9), await look()); await shot("25_人形抱")
    _ = await js("PET.toy(false);PET.brain.hug=0;PET.skin('anime')"); await wait(1); check("换回原版，又会变长了", app.state["long"] as? Bool == true, "")
}

/// 菜单：真的建出来，挨个点三套皮肤，看她和勾有没有跟着换
@MainActor func menuTest(_ app: App, _ check: (String, Bool, String) -> Void) async {
    app.menu.removeAllItems(); app.buildMenu()
    let names = ["人形": "human", "糖猫玩偶": "tang", "原版": "anime"]
    func row(_ t: String) -> NSMenuItem? { app.menuNeedsUpdate(app.menu); return app.menu.items.first { $0.title == t } }
    func now() async -> String { (try? await app.web.evaluateJavaScript("PET.cfg.skin")) as? String ?? "?" }
    for name in ["人形", "糖猫玩偶", "原版"] {
        guard let i = row(name), let a = i.action else { check("菜单里有「\(name)」", false, ""); continue }
        NSApp.sendAction(a, to: i.target, from: i); try? await Task.sleep(nanoseconds: 1_500_000_000)
        let skin = await now(), on = names.keys.filter { row($0)?.state == .on }, long = row("随便长")?.isEnabled == true
        check("菜单点「\(name)」就换，只勾这一个", skin == names[name] && on == [name] && long == (name != "人形"), "\(skin) 勾着 \(on) 长度能选 \(long)")
    }
    func dance() -> Bool? { row("小动作")?.submenu?.items.first { $0.title == "跳舞" }?.isEnabled }
    let plain = dance(); if let i = row("糖猫玩偶") { NSApp.sendAction(i.action!, to: i.target, from: i) }; try? await Task.sleep(nanoseconds: 1_500_000_000)
    check("菜单里有十一个小动作和随机，跳舞只有糖猫能点", row("小动作")?.submenu?.items.count == 12 && plain == false && dance() == true, "")
    if let i = row("原版") { NSApp.sendAction(i.action!, to: i.target, from: i) }; try? await Task.sleep(nanoseconds: 1_000_000_000)
}
