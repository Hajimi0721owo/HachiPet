// 菜单栏图标和右键菜单（同一份）
import AppKit

extension App: NSMenuDelegate {
    func buildMenu() {
        let rows: [(String, String)?] = [
            ("拿出逗猫棒", "PET.toy(!PET.toyNow.on)"), ("快进看她变长", "PET.demo()"), ("小动作", ""), nil,
            ("陪我等 AI", "observe"),
            ("长度", ""), ("不变长", "PET.grow('none')"), ("一点点（你走开才长）", "PET.grow('little')"), ("随便长", "PET.grow('free')"), nil,
            ("出声", "PET.mute(PET.sound.on)"), nil,
            ("启用回复朗读", "reader"), ("停止本次朗读", "stopReader"), nil,
            ("原版", "PET.skin('anime')"), ("糖猫玩偶", "PET.skin('tang')"), ("人形", "PET.skin('human')"), nil,
            ("小只", "PET.setSize(0.75)"), ("刚好", "PET.setSize(1)"), ("大只", "PET.setSize(1.4)"), nil,
            ("叫她回来", "PET.home()"),
        ]
        let again = NSMenuItem(title: "再试一次（她没起来）", action: #selector(retry), keyEquivalent: ""); again.target = self; again.isHidden = true; menu.addItem(again)
        for r in rows {
            guard let (name, code) = r else { menu.addItem(.separator()); continue }
            if name == "小动作" { menu.addItem(actMenu()); continue }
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
        for (name, s) in [("换到另一块屏幕", #selector(nextScreen)), ("躲起来 / 出来", #selector(toggle)), ("退出", #selector(quit))] {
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
    func menuNeedsUpdate(_ m: NSMenu) {
        if let can = state["acts"] as? [String] { for i in m.items.first(where: { $0.title == "小动作" })?.submenu?.items ?? [] { let id = i.identifier?.rawValue ?? ""; i.isEnabled = id.isEmpty || can.contains(id) } }
        let yes = { (k: String) in self.state[k] as? Bool == true }, size = state["size"] as? Double ?? 1, skin = state["skin"] as? String ?? "anime", grow = state["grow"] as? String ?? "little"
        let long = state["long"] as? Bool ?? true; m.autoenablesItems = false        // 人形不会变长：和长度有关的几项灰掉
        for i in m.items {
            if i.action == #selector(run(_:)) || i.title == "小动作" { i.isEnabled = ready }        // 她还没起来：要她做的事先灰着，退出一直能点
            switch i.title {
            case "再试一次（她没起来）": i.isHidden = !gaveUp
            case "长度": i.isEnabled = false; continue
            case "不变长", "一点点（你走开才长）", "随便长", "快进看她变长": i.isEnabled = long && ready
            default: break
            }
            switch i.title {
            case "拿出逗猫棒", "收起逗猫棒": i.title = yes("toy") ? "收起逗猫棒" : "拿出逗猫棒"
            case "不变长": i.state = grow == "none" ? .on : .off
            case "一点点（你走开才长）": i.state = grow == "little" ? .on : .off
            case "随便长": i.state = grow == "free" ? .on : .off
            case "启用回复朗读":
                i.state = reader.enabled ? .on : .off
                i.isEnabled = reader.enabled || (ready && !hiddenByUser && !hiddenByFull)
            case "停止本次朗读": i.isHidden = !reader.busy; i.isEnabled = reader.busy
            case "出声": i.state = yes("muted") ? .off : .on
            case "原版": i.state = skin == "anime" ? .on : .off
            case "糖猫玩偶": i.state = skin == "tang" ? .on : .off
            case "人形": i.state = skin == "human" ? .on : .off
            case "小只": i.state = size == 0.75 ? .on : .off
            case "刚好": i.state = size == 1 ? .on : .off
            case "大只": i.state = size == 1.4 ? .on : .off
            case "换到另一块屏幕": i.isHidden = NSScreen.screens.count < 2
            default: break
            }
        }
    }
    @objc func run(_ item: NSMenuItem) {
        guard let action = item.representedObject as? String else { return }
        if action == "stopReader" { reader.skip(); return }
        if action == "reader" {
            guard !testing else { return }
            if reader.enabled { reader.stop() } else { authorizeReading() }
            return
        }
        js(action)
    }

    private func authorizeReading() {
        let source = NSOpenPanel()
        source.message = "选择可信的 HachiMic v0.4.0 源码里的 examples/codex_voice.py。将运行该工作室的本地客户端代码。"
        source.prompt = "选择脚本"
        guard source.runModal() == .OK, let script = source.url?.resolvingSymlinksInPath(),
              script.lastPathComponent == "codex_voice.py",
              script.deletingLastPathComponent().lastPathComponent == "examples" else { return }
        let studio = script.deletingLastPathComponent().deletingLastPathComponent()
        let folder = NSOpenPanel()
        folder.message = "选择已经配置 Codex Stop 朗读钩子的可信项目目录"
        folder.canChooseDirectories = true
        folder.canChooseFiles = false
        guard folder.runModal() == .OK, let project = folder.url else { return }

        let info = NSAlert()
        info.messageText = "允许 HachiRead 外放这个会话的短答吗？"
        info.informativeText = """
        最长 15 分钟。仅接受所选项目中以「朗读：」开头的 Codex 最终短答。请先启动本机哈基麦。过滤可能遗漏隐私，旁人可能听见。

        点桌宠可打断本句。取消勾选、隐藏或锁屏会结束授权。请输入你在 Codex 中核对过的会话 ID，不确定请取消。
        """
        let field = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        field.placeholderString = "Codex 会话 ID（仅本次使用）"
        info.accessoryView = field
        info.window.initialFirstResponder = field
        info.addButton(withTitle: "取消")
        info.addButton(withTitle: "本次开启")
        defer { field.stringValue = "" }
        guard info.runModal() == .alertSecondButtonReturn, ready, !hiddenByFull, !hiddenByUser else { return }
        guard let scope = ReplyReader.scope(project, field.stringValue) else {
            let error = NSAlert()
            error.messageText = "会话 ID 格式无效，未开启朗读。"
            error.runModal()
            return
        }
        reader.start(studio: studio, scope: scope)
    }

    @objc func toggle() {
        hiddenByUser = win.isVisible
        if hiddenByUser { reader.stop(); win.orderOut(nil) }
        else { hiddenByFull = false; win.orderFrontRegardless() }
    }
    @objc func quit() { NSApp.terminate(nil) }
}
