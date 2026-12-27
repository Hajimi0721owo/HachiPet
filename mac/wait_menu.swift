import AppKit

// Standalone for the headless menu test. It uses a private receiver directory
// and a capture closure instead of the general pasteboard.
final class WaitMenu: NSObject {
    let menu = NSMenu(title: "陪我等 AI")
    private let watch: AgentWatch
    private let changed: (Source?) -> Void
    private let approve: (Source) -> Consent?
    private let copyText: (String) -> Bool
    private let guide: URL?
    private let stopAll = NSMenuItem(title: "全部停止", action: nil, keyEquivalent: "")

    init(watch: AgentWatch, changed: @escaping (Source?) -> Void,
         guide: URL? = Bundle.main.url(forResource: "WAIT_AI", withExtension: "txt"),
         approve: @escaping (Source) -> Consent? = WaitMenu.confirm,
         copy: @escaping (String) -> Bool = WaitMenu.copyGuide) {
        self.watch = watch
        self.changed = changed
        self.guide = guide
        self.approve = approve
        self.copyText = copy
        super.init()
        menu.autoenablesItems = false
        for source in Source.allCases {
            let row = menu.addItem(withTitle: source.title, action: #selector(toggle(_:)), keyEquivalent: "")
            row.representedObject = source.rawValue
            row.target = self
            row.toolTip = "再次点击停止接收并忘记授权"
        }
        menu.addItem(.separator())
        let copy = menu.addItem(withTitle: "复制接入指引", action: #selector(copyInstructions), keyEquivalent: "")
        copy.target = self
        stopAll.target = self
        stopAll.action = #selector(stop)
        menu.addItem(stopAll)
        update()
    }

    private func update() {
        for (index, source) in Source.allCases.enumerated() {
            let row = menu.item(at: index)
            row?.state = watch.enabled(source) ? .on : .off
            let suffix = watch.enabled(source) ? " · 已记住，点此关闭并忘记" : " · 未启动，点此忘记"
            row?.title = source.title + (watch.remembered.contains(source) ? suffix : "")
        }
        stopAll.title = watch.remembered.isEmpty ? "全部停止" : "全部停止并忘记"
        stopAll.isEnabled = !watch.empty || !watch.remembered.isEmpty
    }

    private static func confirm(_ source: Source) -> Consent? {
        let prompt = NSAlert()
        prompt.messageText = "怎么陪你等 \(source.title)？"
        if source == .dsh {
            prompt.informativeText = """
            DeepSeek Harness 目前只支持「仅本次全部会话」。
            DSH 的 host 插件只传匿名来源、开始时间与工作状态，不读聊天记录。
            """
            prompt.addButton(withTitle: "取消")
            prompt.addButton(withTitle: "仅本次全部会话")
            return prompt.runModal().rawValue == NSApplication.ModalResponse.alertSecondButtonReturn.rawValue ? .all : nil
        }
        prompt.informativeText = """
        选「记住」后，每次打开只等你说「哈基米，陪我干活」。不记上次会话，再点菜单可关闭并忘记。首次需按复制指引接入。
        本地钩子会在内存处理可能含对话的输入，核对工具调用和回执，只传匿名状态与代号。桌宠会参考键鼠空闲、电源断言及 agy 进程，不读聊天日志。
        """
        prompt.addButton(withTitle: "取消")
        prompt.addButton(withTitle: "记住，只等我叫她")
        prompt.addButton(withTitle: "仅本次等我叫她")
        prompt.addButton(withTitle: "仅本次全部会话")
        switch prompt.runModal().rawValue - NSApplication.ModalResponse.alertFirstButtonReturn.rawValue {
        case 1: return .remember
        case 2: return .once
        case 3: return .all
        default: return nil
        }
    }

    private static func copyGuide(_ text: String) -> Bool {
        let board = NSPasteboard.general
        board.clearContents()
        return board.setString(text, forType: .string)
    }

    private func warn(_ text: String) {
        let alert = NSAlert()
        alert.messageText = text
        alert.runModal()
    }

    @objc private func toggle(_ sender: NSMenuItem) {
        guard let key = sender.representedObject as? String, let source = Source(rawValue: key) else { return }
        if watch.enabled(source) || watch.remembered.contains(source) {
            let cleared = watch.stop(source)
            changed(source)
            if !cleared { warn("已停止接收，但没有清除记忆。请再次点击忘记，避免重启时再次等待。") }
        } else {
            guard let consent = approve(source) else { return }
            guard watch.start(source, consent: consent) else {
                warn("无法开启接收或保存选择。请检查权限和其他桌宠实例。")
                return
            }
            changed(nil)
        }
        update()
    }

    @objc private func stop() {
        let cleared = watch.stop()
        changed(nil)
        if !cleared { warn("已停止全部接收，但部分记忆未清除。请再次点击忘记。") }
        update()
    }

    @objc private func copyInstructions() {
        guard let url = guide, let text = try? String(contentsOf: url, encoding: .utf8),
              !text.isEmpty, copyText(text) else {
            warn("复制失败。请打开本版 GUIDE.md，手动复制接入指引。")
            return
        }
    }
}
