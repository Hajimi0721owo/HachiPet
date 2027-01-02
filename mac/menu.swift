// 菜单栏图标和右键菜单（同一份）
import AppKit

extension App: NSMenuDelegate {
    func buildMenu() {
        let rows: [(String, String)?] = [
            ("拿出逗猫棒", "PET.toy(!PET.toyNow.on)"), ("打开激光笔", "PET.laser(!PET.laserNow.on)"), ("丢出毛线球", "PET.ball(!PET.ballNow.on)"), ("零食雨接接乐", "PET.rain(!PET.rainNow.on)"), ("猫骑龙 · 传话翻译", "PET.ride(!PET.rideNow.on)"), ("抛一条小鱼干", "PET.toss()"), ("快进看她变长", "PET.demo()"), ("小动作", ""), nil,
            ("陪我等 AI", "observe"),
            ("长度", ""), ("不变长", "PET.grow('none')"), ("一点点（你走开才长）", "PET.grow('little')"), ("随便长", "PET.grow('free')"), nil,
            ("出声", "PET.mute(PET.sound.on)"), nil,
            ("原版", "PET.skin('anime')"), ("糖猫玩偶", "PET.skin('tang')"), ("人形", "PET.skin('human')"), ("龙娘", "PET.skin('gpt')"), ("龙娘（人形）", "PET.skin('gpt_doll')"), ("龙娘（礼服）", "PET.skin('gpt_human')"), ("大肥鱼", "PET.skin('fish')"), ("双宠同屏", ""), nil,
            ("小只", "PET.setSize(0.75)"), ("刚好", "PET.setSize(1)"), ("大只", "PET.setSize(1.4)"), nil,
            ("叫她回来", "PET.home()"),
        ]
        let again = NSMenuItem(title: "再试一次（她没起来）", action: #selector(retry), keyEquivalent: ""); again.target = self; again.isHidden = true; menu.addItem(again)
        for r in rows {
            guard let (name, code) = r else { menu.addItem(.separator()); continue }
            if name == "小动作" { menu.addItem(actMenu()); continue }
            if name == "双宠同屏" { menu.addItem(buddyMenu()); continue }
            let i = NSMenuItem(title: name, action: #selector(run(_:)), keyEquivalent: ""); i.target = self; i.representedObject = code; menu.addItem(i)
            if code == "observe" {
                i.action = nil
                waitMenu = WaitMenu(watch: watch, changed: { [weak self] stopped in
                    self?.observationChanged(stopped: stopped)
                })
                i.submenu = waitMenu?.menu
            }
            if code.isEmpty { i.action = nil }                    // 只是个小标题
        }
        for (name, s) in [("换到另一块屏幕", #selector(nextScreen)), ("全屏时显示", #selector(toggleHideFullscreen)), ("躲起来 / 出来", #selector(toggle)), ("退出", #selector(quit))] {
            let i = NSMenuItem(title: name, action: s, keyEquivalent: ""); i.target = self; menu.addItem(i)
        }
        menu.delegate = self
        guard !testing else { return }
        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        item.button?.image = NSImage(systemSymbolName: "cat.fill", accessibilityDescription: "哈基米桌宠")
        if item.button?.image == nil { item.button?.title = "喵" }
        item.menu = menu
    }
    /// 小动作：点哪个玩哪个。这套皮肤还没有图的先灰着
    static let acts = [("随便来一个", ""), ("滚圈圈", "roll"), ("弹簧步", "slinky"), ("吃小鱼干", "eat"), ("洗澡", "bath"), ("伸懒腰", "stretch"), ("转圈圈", "spin"), ("打瞌睡", "doze"), ("打游戏", "game"), ("变魔术", "magic"), ("吹泡泡", "blow"), ("跳舞", "dance")]
    func actMenu() -> NSMenuItem {
        let top = NSMenuItem(title: "小动作", action: nil, keyEquivalent: ""), sub = NSMenu(); sub.autoenablesItems = false
        for (name, id) in App.acts {
            let i = NSMenuItem(title: name, action: #selector(run(_:)), keyEquivalent: ""); i.target = self; i.representedObject = id.isEmpty ? "PET.act()" : "PET.act('\(id)')"; i.identifier = .init(id); sub.addItem(i)
        }
        top.submenu = sub; return top
    }
    static let buddies = [("关闭（单只）", ""), ("原版", "anime"), ("糖猫玩偶", "tang"), ("人形", "human"), ("龙娘", "gpt"), ("龙娘（人形）", "gpt_doll"), ("龙娘（礼服）", "gpt_human"), ("大肥鱼", "fish")]
    func buddyMenu() -> NSMenuItem {
        let top = NSMenuItem(title: "双宠同屏", action: nil, keyEquivalent: ""), sub = NSMenu(); sub.autoenablesItems = false
        for (idx, (name, id)) in App.buddies.enumerated() {
            if idx == 1 { sub.addItem(.separator()) }
            let i = NSMenuItem(title: name, action: #selector(run(_:)), keyEquivalent: ""); i.target = self; i.representedObject = "PET.buddy('\(id)')"; i.identifier = .init(id); sub.addItem(i)
        }
        top.submenu = sub; return top
    }
    func menuNeedsUpdate(_ m: NSMenu) {
        let yes = { (k: String) in self.state[k] as? Bool == true }, size = state["size"] as? Double ?? 1, skin = state["skin"] as? String ?? "anime", buddy = state["buddy"] as? String ?? "", grow = state["grow"] as? String ?? "little"
        let isDragon = skin == "gpt" || skin == "gpt_doll" || skin == "gpt_human"
        let eatLabel = isDragon ? "吃溏心蛋" : skin == "fish" ? "吃白米饭" : "吃小鱼干"
        if let sub = m.items.first(where: { $0.title == "小动作" })?.submenu {
            let can = state["acts"] as? [String]
            for i in sub.items {
                let id = i.identifier?.rawValue ?? ""
                if id == "eat" { i.title = eatLabel }
                if let can = can { i.isEnabled = id.isEmpty || can.contains(id) }
            }
        }
        if let sub = m.items.first(where: { $0.title == "双宠同屏" })?.submenu {
            for i in sub.items where !i.isSeparatorItem {
                let id = i.identifier?.rawValue ?? ""
                i.state = id == buddy ? .on : .off
                i.isEnabled = ready
            }
        }
        let long = state["long"] as? Bool ?? true; m.autoenablesItems = false        // 人形不会变长：和长度有关的几项灰掉
        let toyLabel = isDragon ? "逗龙棒" : skin == "fish" ? "逗鱼棒" : "逗猫棒"
        let tossLabel = isDragon ? "抛一颗溏心蛋" : skin == "fish" ? "抛一碗白米饭" : "抛一条小鱼干"
        for i in m.items {
            if i.action == #selector(run(_:)) || i.title == "小动作" || i.title == "双宠同屏" { i.isEnabled = ready }        // 她还没起来：要她做的事先灰着，退出一直能点
            if (i.representedObject as? String) == "PET.toy(!PET.toyNow.on)" {
                i.title = yes("toy") ? "收起\(toyLabel)" : "拿出\(toyLabel)"
                continue
            }
            if (i.representedObject as? String) == "PET.laser(!PET.laserNow.on)" {
                i.title = yes("laser") ? "收起激光笔" : "打开激光笔"
                continue
            }
            if (i.representedObject as? String) == "PET.ball(!PET.ballNow.on)" {
                i.title = yes("ball") ? "收起毛线球" : "丢出毛线球"
                continue
            }
            if (i.representedObject as? String) == "PET.rain(!PET.rainNow.on)" {
                i.title = yes("rain") ? "收起零食雨" : "零食雨接接乐"
                continue
            }
            if (i.representedObject as? String) == "PET.ride(!PET.rideNow.on)" {
                i.title = yes("ride") ? "收起猫骑龙" : "猫骑龙 · 传话翻译"
                continue
            }
            if (i.representedObject as? String) == "PET.toss()" {
                i.title = tossLabel
                continue
            }
            switch i.title {
            case "再试一次（她没起来）": i.isHidden = !gaveUp
            case "长度": i.isEnabled = false; continue
            case "不变长", "一点点（你走开才长）", "随便长", "快进看她变长": i.isEnabled = long && ready
            default: break
            }
            switch i.title {
            case "不变长": i.state = grow == "none" ? .on : .off
            case "一点点（你走开才长）": i.state = grow == "little" ? .on : .off
            case "随便长": i.state = grow == "free" ? .on : .off
            case "出声": i.state = yes("muted") ? .off : .on
            case "原版": i.state = skin == "anime" ? .on : .off
            case "糖猫玩偶": i.state = skin == "tang" ? .on : .off
            case "人形": i.state = skin == "human" ? .on : .off
            case "龙娘": i.state = skin == "gpt" ? .on : .off
            case "龙娘（人形）": i.state = skin == "gpt_doll" ? .on : .off
            case "龙娘（礼服）": i.state = skin == "gpt_human" ? .on : .off
            case "大肥鱼": i.state = skin == "fish" ? .on : .off
            case "小只": i.state = size == 0.75 ? .on : .off
            case "刚好": i.state = size == 1 ? .on : .off
            case "大只": i.state = size == 1.4 ? .on : .off
            case "换到另一块屏幕": i.isHidden = NSScreen.screens.count < 2
            case "全屏时显示": i.state = hideInFullscreen ? .off : .on
            default: break
            }
        }
    }
    @objc func run(_ item: NSMenuItem) {
        guard let action = item.representedObject as? String else { return }
        js(action)
    }
    @objc func toggleHideFullscreen() {
        hideInFullscreen.toggle()
        spaceSyncTries = 0
        UserDefaults.standard.set(hideInFullscreen, forKey: "hideInFullscreen")
        applyFullscreenBehavior()
        if !hiddenByUser {
            // Re-order window so macOS immediately applies fullScreenNone / fullScreenAuxiliary on the current Space.
            win.orderOut(nil)
            if !hideInFullscreen || !hiddenByFull { win.orderFrontRegardless() }
        }
        checkFullscreen()
    }
    @objc func toggle() { hiddenByUser = win.isVisible; if hiddenByUser { win.orderOut(nil) } else { hiddenByFull = false; win.orderFrontRegardless() } }
    @objc func quit() { NSApp.terminate(nil) }
}
