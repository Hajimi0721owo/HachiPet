import Foundation
import Darwin

// This object belongs to one consenting source for one launch. Keys are
// receiver-salted tags. No tool text, raw session id or ticket is retained.
final class SessionScope {
    private struct Record {
        let verb: String
        let scope: String
        let extra: String
        let time: Double
    }

    private static let zero = String(repeating: "0", count: 32)
    private var selected: String?       // nil = authorized all, zero = waiting
    private let requestOnly: Bool
    private let callWindow: Double
    private let allowDelayedP: Bool

    init(requestOnly: Bool, callWindow: Double = 90, allowDelayedP: Bool = false) {
        self.requestOnly = requestOnly
        self.callWindow = callWindow
        self.allowDelayedP = allowDelayedP
        selected = requestOnly ? Self.zero : nil
    }

    private var since = 0.0
    private var calls = [String: Record]()
    private var intents = [String: Record]()
    private var replies = [String: Record]()
    private var consumed = [String: Double]()

    func expire(_ now: Double) {
        calls = calls.filter { now - $0.value.time < callWindow }
        intents = intents.filter { now - $0.value.time < 15 }
        replies = replies.filter { now - $0.value.time < 60 }
        consumed = consumed.filter { now - $0.value < 90 }
    }

    func allows(_ scope: String, time: Double) -> Bool {
        scope != Self.zero && time >= since && (selected == nil || selected == scope)
    }

    func ended(_ turn: String) {
        calls = calls.filter { $0.value.extra != turn }
    }

    private func status(_ scope: String) -> String {
        guard let selected = selected else { return "all" }
        if selected == Self.zero { return "paused" }
        return selected == scope ? "here" : "elsewhere"
    }

    // A private, one-use FIFO exists only while the explicit result command waits.
    private func answer(_ text: String, path: String) {
        let fd = open(path, O_WRONLY | O_NONBLOCK | O_NOFOLLOW)
        guard fd >= 0 else { return }
        defer { Darwin.close(fd) }
        var info = stat()
        guard fstat(fd, &info) == 0, (info.st_mode & S_IFMT) == S_IFIFO,
              info.st_uid == getuid(), info.st_mode & 0o077 == 0, info.st_nlink == 1 else { return }
        let enabled: Int32 = 1
        guard fcntl(fd, F_SETNOSIGPIPE, enabled) != -1 else { return }
        let bytes = Array(text.utf8)
        _ = bytes.withUnsafeBytes { Darwin.write(fd, $0.baseAddress, $0.count) }
    }

    // Return true only when the page must revoke this source's old jobs and notices.
    func control(_ action: Unicode.Scalar, key: String, scope: String, extra: String,
                 verb: String, time: Double, now: Double, path: String) -> Bool {
        guard now - time < 15 else { return false }
        if action == "?" {
            answer(replies[key]?.extra ?? "unconfirmed", path: path + ".answer." + extra)
            return false
        }
        if time < since && !(allowDelayedP && action == "P" && selected == Self.zero
                              && !intents.isEmpty && (verb == "b" || verb == "!")) { return false }
        let record = Record(verb: verb, scope: scope, extra: extra, time: time)
        if action == "P" {
            if scope != Self.zero && calls.count < 64 && calls[key] == nil {
                calls[key] = record
            }
            return false
        }
        if action == "I" {
            guard consumed[key] == nil, intents[key] == nil, intents.count < 32 else { return false }
            intents[key] = record
            // An executed request to narrow the scope must fail closed even when
            // the client never provides a usable receipt in PostToolUse.
            if selected == nil && (verb == "b" || verb == "!") {
                selected = Self.zero
                since = time
                replies.removeAll()
                intents = [key: record]
                calls = calls.filter { $0.value.verb == "b" }
                return true
            }
            return false
        }
        guard action == "C", let start = calls[key], let request = intents[extra],
              start.scope == scope, start.verb == verb, request.verb == verb,
              start.time <= request.time, request.time <= time,
              request.scope == Self.zero || request.scope == scope,
              consumed[extra] == nil, consumed.count < 256 else { return false }
        calls.removeValue(forKey: key)
        intents.removeValue(forKey: extra)
        consumed[extra] = now

        let previous = selected
        if status(scope) != "elsewhere" {
            switch verb {
            case "b": selected = scope
            case "u": selected = Self.zero
            case "a":
                if requestOnly {
                    replies[extra] = Record(verb: verb, scope: scope, extra: "restricted", time: now)
                    return false
                }
                selected = nil
            case "q": break
            default: return false
            }
        }
        let changed = previous != selected
        if changed {
            since = time
            calls.removeAll()
            intents.removeAll()
            replies.removeAll()
        }
        replies[extra] = Record(verb: verb, scope: scope, extra: status(scope), time: now)
        return changed
    }
}
