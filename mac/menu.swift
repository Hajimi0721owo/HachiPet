// 菜单栏图标和右键菜单（同一份）
import AppKit

extension App: NSMenuDelegate {
    func buildMenu() {
        let rows: [(String, String)?] = [
            ("拿出逗猫棒", "PET.toy(!PET.toyNow.on)"), ("快进看她变长", "PET.demo()"), nil,
            ("本次观察 Agent…", "observe"),
            ("长度", ""), ("不变长", "PET.grow('none')"), ("一点点（你走开才长）", "PET.grow('little')"), ("随便长", "PET.grow('free')"), nil,
            ("出声", "PET.mute(PET.sound.on)"), nil,
            ("原版", "PET.skin('anime')"), ("糖猫玩偶", "PET.skin('tang')"), ("GPT娘", "PET.skin('gpt')"), ("大肥鱼", "PET.skin('fish')"), nil,
            ("小只", "PET.setSize(0.75)"), ("刚好", "PET.setSize(1)"), ("大只", "PET.setSize(1.4)"), nil,
            ("叫她回来", "PET.home()"),
        ]
        for r in rows {
            guard let (name, code) = r else { menu.addItem(.separator()); continue }
            let i = NSMenuItem(title: name, action: #selector(run(_:)), keyEquivalent: ""); i.target = self; i.representedObject = code; menu.addItem(i)
            if code.isEmpty { i.action = nil }                    // 只是个小标题
        }
        for (name, s) in [("换到另一块屏幕", #selector(nextScreen)), ("全屏时显示", #selector(toggleHideFullscreen)), ("躲起来 / 出来", #selector(toggle)), ("退出", #selector(quit))] {
            let i = NSMenuItem(title: name, action: s, keyEquivalent: ""); i.target = self; menu.addItem(i)
        }
        menu.delegate = self
        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        item.button?.image = NSImage(systemSymbolName: "cat.fill", accessibilityDescription: "哈基米桌宠")
        if item.button?.image == nil { item.button?.title = "喵" }
        item.menu = menu
    }
    func menuNeedsUpdate(_ m: NSMenu) {
        let yes = { (k: String) in self.state[k] as? Bool == true }, size = state["size"] as? Double ?? 1, skin = state["skin"] as? String ?? "anime", grow = state["grow"] as? String ?? "little"
        let toyLabel = skin == "gpt" ? "逗龙棒" : skin == "fish" ? "逗鱼棒" : "逗猫棒"
        for i in m.items {
            if (i.representedObject as? String) == "PET.toy(!PET.toyNow.on)" {
                i.title = yes("toy") ? "收起\(toyLabel)" : "拿出\(toyLabel)"
                continue
            }
            switch i.title {
            case "本次观察 Agent…", "停止观察 Agent":
                i.title = watch == nil ? "本次观察 Agent…" : "停止观察 Agent"
                i.state = watch == nil ? .off : .on
            case "不变长": i.state = grow == "none" ? .on : .off
            case "一点点（你走开才长）": i.state = grow == "little" ? .on : .off
            case "随便长": i.state = grow == "free" ? .on : .off
            case "出声": i.state = yes("muted") ? .off : .on
            case "原版": i.state = skin == "anime" ? .on : .off
            case "糖猫玩偶": i.state = skin == "tang" ? .on : .off
            case "GPT娘": i.state = skin == "gpt" ? .on : .off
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
        guard action == "observe" else { js(action); return }
        if watch != nil { setObservation(false); return }
        let prompt = NSAlert()
        prompt.messageText = "本次允许观察 Claude Code、Codex 和 Antigravity 吗？"
        prompt.informativeText = """
        桌宠会读取本机 ~/.claude/projects 与 ~/.codex/sessions 中近期的会话日志，在内存里判断开工和收工。日志可能包含对话和工具输出，也会检查 Claude 消息的开头。不会上传或另存日志。

        若你已为 Antigravity 配好可选钩子，本次也接收匿名开工和结束信号。钩子会在内存里处理可能含提示词的输入。为识别中断，会核对发起调用的 agy 进程是否退出。不查命令行，不改配置，不读 Antigravity 会话文件。

        同时会查看键鼠空闲时间和系统电源断言。选「停止观察 Agent」或退出即可停止。躲起来或不变长仍会观察。
        """
        prompt.addButton(withTitle: "取消")
        prompt.addButton(withTitle: "仅本次允许")
        if prompt.runModal() == .alertSecondButtonReturn { setObservation(true) }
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
