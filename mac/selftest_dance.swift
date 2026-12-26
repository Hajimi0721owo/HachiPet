// 自测的跳舞那段：真的边放边解、能点穿、能打断、图坏了就安静坐回去
import AppKit
import WebKit

/// 只给量内存用：坐着 → 跳一段 → 坐着 → 再跳一段 → 坐着，外面的脚本同时量
@MainActor func danceHold(_ app: App) async {
    func js(_ s: String) async -> Any? { try? await app.web.evaluateJavaScript(s) }
    func say(_ s: String) { print(s); fflush(stdout) }
    func rest(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    _ = await js("PET.skin('tang');PET.home();PET.brain.fun=PET.brain.wander=999"); await rest(3); say("坐着"); await rest(9)
    for i in 1...2 {
        say("第 \(i) 遍跳舞"); _ = await js("void PET.act('dance')"); await rest(2)
        while await js("PET.skit!==null") as? Bool == true { await rest(0.3) }
        say("第 \(i) 遍跳完坐着"); await rest(8)
    }
}

@MainActor func danceTest(_ app: App, _ check: (String, Bool, String) -> Void, _ shot: (String) async -> Void) async {
    let win = app.win!, web = app.web!, H = win.frame.height
    func js(_ s: String) async -> Any? { try? await web.evaluateJavaScript(s) }
    func num(_ s: String) async -> Double { (await js(s) as? NSNumber)?.doubleValue ?? .nan }
    func yes(_ s: String) async -> Bool { await js(s) as? Bool == true }
    func wait(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    func until(_ s: String, _ secs: Double) async -> Bool { var t = 0.0; while t < secs { if await yes(s) { return true }; await wait(0.05); t += 0.05 }; return false }
    func send(_ t: NSEvent.EventType, _ x: Double, _ y: Double) {
        win.sendEvent(NSEvent.mouseEvent(with: t, location: NSPoint(x: x, y: H - y), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: win.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!)
    }
    let seated = "PET.skit===null&&PET.brain.busy===false&&PET.body.mode==='sit'&&PET.look().startsWith('sit')&&PET.body.planted"
    func start() async -> Bool { _ = await until("PET.body.mode==='sit'&&PET.body.planted&&!PET.brain.home&&!PET.brain.busy", 8); _ = await js("void PET.act('dance')"); return await until("PET.skit?.on===true", 5) }

    _ = await js("PET.agents([]);PET.user(0,false);PET.toy(false);PET.skin('tang')"); _ = await until("PET.cfg.skin==='tang'", 4)
    _ = await js("PET.home();PET.brain.hug=0;PET.brain.fun=PET.brain.wander=999;PET.brain.cool=0"); await wait(0.5)
    check("只有糖猫会跳舞", await js("PET.acts.join(' ')") as? String == "roll slinky dance", await js("PET.acts.join(' ')") as? String ?? "?")

    // 完整一段：图跟得上时间，命中框跟着身形，两边的空处点得穿
    let began = await start(), full = await num("PET.skit.secs"); var late = 0, seen = Set<Int>(), t = 0.0, n = 0, through = 0, onHer = 0; let from = Date()
    while await yes("PET.skit!==null"), t < 40 {
        let r = await js("(()=>{const s=PET.skit,b=PET.body.F;return s?[s.k,s.at(s.frame),b.x,b.y,s.pics.size]:null})()") as? [Double] ?? []
        if r.count == 5 { n += 1; seen.insert(Int(r[0])); if r[1] - r[0] > 2 { late += 1 }; if app.hits(CGPoint(x: r[2], y: r[3] - 60)) { onHer += 1 }; if !app.hits(CGPoint(x: r[2] - 92, y: r[3] - 180)) && !app.hits(CGPoint(x: r[2] + 92, y: r[3] - 180)) { through += 1 } }
        await wait(0.05); t = Date().timeIntervalSince(from); if n == 60 || n == 200 { await shot("30_跳舞_\(n)") }
    }
    let back = await until(seated, 4); check("跳完整一段就坐回去", began && full > 21 && full < 24 && abs(t - full) < 3 && back, String(format: "该 %.1f 秒，实际 %.1f 秒", full, t))
    check("图跟得上", n > 60 && late * 20 < n && seen.count > n / 3, "看了 \(n) 次，慢两张以上 \(late) 次，见到 \(seen.count) 张不同的")
    check("身上点得到，头两边点得穿", onHer * 10 > n * 9 && through * 10 > n * 9, "身上 \(onHer)/\(n)，两边穿过 \(through)/\(n)")

    // 她自己想跳：只跳短的
    _ = await until("!PET.brain.home&&PET.body.planted", 5); _ = await js("PET.brain.wants='small'"); let again = await until("PET.skit?.on===true", 1.5)      // 刚跳过：这次歇着，下次再跳
    _ = await js("PET.brain.wants='small'"); let own = await until("PET.skit?.on===true", 5), short = await num("PET.skit.secs")
    check("自己跳：不连着跳，只跳短的", !again && own && short > 7 && short < 10, "\(short) 秒"); _ = await js("PET.toy(true)"); await wait(0.15)
    check("拿出逗猫棒就停", await yes("PET.skit===null&&PET.brain.busy===false&&PET.fx.list.length===0"), ""); _ = await js("PET.toy(false);PET.brain.hug=0")

    _ = await start(); await wait(1.5); let x = await num("PET.body.F.x"), y = await num("PET.body.F.y-70")
    send(.leftMouseDown, x, y); for i in 1...24 { send(.leftMouseDragged, x, y - Double(i) * 12); await wait(0.016) }; await wait(0.2)
    check("拎起来就停", await yes("PET.skit===null&&PET.brain.busy===false&&PET.body.mode==='held'"), await js("PET.look()") as? String ?? "?"); send(.leftMouseUp, x, y - 288); await wait(2)

    _ = await start(); await wait(1); _ = await js("PET.agents([{id:'d',who:'Claude Code',start:Date.now()/1000-200,working:true}])"); let stop = await until("PET.skit===null", 1), up = await until("PET.look()==='noodle_work'", 6)
    check("来活了就停，去干活", stop && up, await js("PET.look()") as? String ?? "?"); _ = await js("PET.agents([]);PET.brain.last=null"); _ = await until("PET.body.mode==='sit'", 12)

    // 图包缺了、断了、中间有一张坏的
    for (name, code) in [("缺图包", "throw 1"), ("图包只有半截", "return new Response((await r.arrayBuffer()).slice(0,9999))")] {
        _ = await until("PET.body.planted&&!PET.brain.home&&!PET.brain.busy", 5)
        _ = await js("window.F0=window.fetch;window.fetch=async u=>{const r=await F0(u);if(!String(u).endsWith('.bin'))return r;\(code)};window.R='?';PET.act('dance').then(v=>window.R=v);0"); await wait(1)
        check("\(name)：安静坐着", await yes("window.R===false&&" + seated), ""); _ = await js("window.fetch=window.F0;0")
    }
    _ = await js("window.F0=window.fetch;window.fetch=async u=>{const r=await F0(u);if(!String(u).endsWith('dance0.bin'))return r;const b=new Uint8Array(await r.arrayBuffer()),i=await(await F0('art/tang/dance.json')).json(),o=i.size.slice(0,30).reduce((a,c)=>a+c,0);b.fill(0,o,o+i.size[30]);return new Response(b)};0")
    let go = await start(), at = Date(); _ = await until("PET.skit===null", 10); let took = Date().timeIntervalSince(at), down = await until(seated, 4); check("中间有一张坏的：坐回去", go && took < 5 && down, String(format: "%.1f 秒", took)); _ = await js("window.fetch=window.F0;0")
    _ = await js("PET.skin('anime')"); await wait(1)
}
