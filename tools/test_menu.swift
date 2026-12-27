// Exercise AppKit menu actions without a visible window, status item or system clipboard.
import AppKit

@main struct MenuTest {
    @MainActor static func main() throws {
        _ = NSApplication.shared
        let root = URL(fileURLWithPath: CommandLine.arguments[1])
        let guide = URL(fileURLWithPath: CommandLine.arguments[2])
        let expected = try String(contentsOf: guide, encoding: .utf8)
        var saved = Set<Source>()
        var writable = true
        let memory = RequestMemory(contains: { saved.contains($0) }) { source, value in
            guard writable else { return false }
            if value { saved.insert(source) } else { saved.remove(source) }
            return true
        }
        let watch = AgentWatch(home: root, memory: memory)
        var approved: Consent?
        var captured = ""
        var changes = [String]()
        let controller = WaitMenu(watch: watch, changed: {
            changes.append($0?.rawValue ?? (watch.empty ? "all" : "on"))
        }, guide: guide, approve: { _ in approved }, copy: { captured = $0; return true })
        let menu = controller.menu
        precondition(menu.title == "陪我等 AI" && menu.items.map(\.title) ==
                     ["Codex", "Claude Code", "Antigravity", "DeepSeek Harness", "", "复制接入指引", "全部停止"])
        func click(_ n: Int) { menu.performActionForItem(at: n) }
        precondition(!menu.items[6].isEnabled && watch.empty)
        click(5)
        precondition(captured == expected && !captured.isEmpty && watch.empty)
        click(0)
        precondition(watch.empty && changes.isEmpty)
        approved = .all
        for i in 0...2 { click(i) }
        precondition(menu.items.prefix(3).allSatisfy { $0.state == .on })
        click(1)
        precondition(!watch.enabled(.claude) && watch.enabled(.ant) && watch.enabled(.codex))
        precondition(menu.items[1].state == .off && menu.items[6].isEnabled)
        click(6)
        precondition(changes == ["on", "on", "on", "claude", "all"])
        precondition(watch.empty && !menu.items[6].isEnabled)
        precondition(menu.items.prefix(3).allSatisfy { $0.state == .off })
        approved = .remember
        click(0)
        approved = .once
        click(1)
        precondition(saved == [.codex] && menu.items[0].title.contains("关闭并忘记"))
        precondition(!menu.items[1].title.contains("已记住") && menu.items[6].title == "全部停止并忘记")
        watch.shutdown()
        let next = AgentWatch(home: root, memory: memory)
        let restored = WaitMenu(watch: next, changed: { _ in }, guide: guide,
                                approve: { _ in .remember }, copy: { _ in false })
        precondition(next.enabled(.codex) && !next.enabled(.claude))
        precondition(restored.menu.items[0].state == .on && restored.menu.items[0].title.contains("已记住"))
        restored.menu.performActionForItem(at: 0)
        precondition(next.empty && saved.isEmpty)
        restored.menu.performActionForItem(at: 2)
        restored.menu.performActionForItem(at: 6)
        precondition(next.empty && saved.isEmpty)
        writable = false
        precondition(!next.start(.codex, consent: .remember) && next.empty)
        writable = true
        precondition(next.start(.codex, consent: .remember))
        writable = false
        precondition(!next.stop() && next.empty && next.remembered == [.codex])
        writable = true
        precondition(next.stop() && saved.isEmpty)
        print("OK saved opt-in, one launch, restore, forget one/all, preference failures")
        print("OK NSMenu · default, captured guide, cancel consent, three sources, stop one, stop all")
    }
}
