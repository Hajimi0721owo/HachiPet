// Owned by the UI thread. Only the selected in-memory channels exist.
import Foundation

enum Source: String, CaseIterable {
    case codex, claude, ant, dsh

    var title: String {
        switch self {
        case .codex: return "Codex"
        case .claude: return "Claude Code"
        case .ant: return "Antigravity"
        case .dsh: return "DeepSeek Harness"
        }
    }
}

struct AgentRun: Equatable {
    let id: String, who: String, start: Double, working: Bool
    var uncertain = false
    var end: Double?

    var page: [String: Any] {
        let activity: Any = uncertain ? NSNull() as Any : working
        var row: [String: Any] = ["id": id, "who": who, "start": start, "working": activity]
        if let end { row["end"] = end }
        return row
    }
}

enum Consent { case once, remember, all }

struct RequestMemory {
    let contains: (Source) -> Bool
    let change: (Source, Bool) -> Bool

    // Read only this app's own preference domain. Never persist a session or an "all" grant.
    static func local() -> RequestMemory {
        let defaults = UserDefaults.standard
        let domain = Bundle.main.bundleIdentifier ?? ""
        func key(_ source: Source) -> String { "onDemand3." + source.rawValue }
        func read(_ source: Source) -> Bool {
            defaults.persistentDomain(forName: domain)?[key(source)] as? Bool == true
        }
        return RequestMemory(contains: read) { source, value in
            if value { defaults.set(true, forKey: key(source)) }
            else { defaults.removeObject(forKey: key(source)) }
            return read(source) == value
        }
    }
}

final class AgentWatch {
    private var inputs = [Source: HookInput]()
    private let home: URL
    private let memory: RequestMemory?
    private(set) var remembered = Set<Source>()
    var empty: Bool { inputs.isEmpty }

    init(home: URL = FileManager.default.homeDirectoryForCurrentUser, memory: RequestMemory? = nil) {
        self.home = home
        self.memory = memory
        guard let memory = memory else { return }
        for source in Source.allCases where memory.contains(source) {
            remembered.insert(source)
            inputs[source] = HookInput(source: source, home: home, requestOnly: true)
        }
    }

    func enabled(_ source: Source) -> Bool { inputs[source] != nil }

    func start(_ source: Source, consent: Consent) -> Bool {
        guard !enabled(source), !remembered.contains(source),
              let input = HookInput(source: source, home: home, requestOnly: consent != .all) else { return false }
        if consent == .remember {
            guard memory?.change(source, true) == true else {
                input.close()
                return false
            }
            remembered.insert(source)
        }
        inputs[source] = input
        return true
    }

    // An explicit stop also forgets the grant. Quitting closes channels only.
    @discardableResult func stop(_ source: Source? = nil) -> Bool {
        var success = true
        for item in Source.allCases where source == nil || source == item {
            inputs.removeValue(forKey: item)?.close()
            if remembered.contains(item) {
                if memory?.change(item, false) == true { remembered.remove(item) }
                else { success = false }
            }
        }
        return success
    }

    func shutdown() {
        for input in inputs.values { input.close() }
        inputs.removeAll()
    }

    func pageState(now: Double = Date().timeIntervalSince1970,
                   revoked: (Source) -> Void = { _ in }) -> String {
        var rows = [[String: Any]]()
        for (source, input) in inputs {
            rows.append(contentsOf: input.scan(now: now, quiet: 660).map(\.page))
            if input.revoked { revoked(source) }
        }
        guard let data = try? JSONSerialization.data(withJSONObject: rows) else { return "[]" }
        return String(decoding: data, as: UTF8.self)
    }
}
