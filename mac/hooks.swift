// Optional, requires explicit one-time consent or a saved request-only grant. Nothing is written to disk
// through the FIFO. Only anonymous task and scope-control frames reach this receiver.
import Foundation
import Darwin

final class HookInput {
    private let source: Source
    private let selection: SessionScope
    private(set) var revoked = false
    private var finished = [String: Double]()
    private let path: String
    private let inode: ino_t
    private var descriptor: Int32
    private var fragment = [UInt8]()
    private var turns = [String: Turn]()

    private struct Turn {
        let run: AgentRun
        var seen: Double
        let pid: Int32
        let birth: UInt64

        // Six nominal polls of silence hide an unverified activity indicator.
        // Keep the turn (including its id and start) until Stop or normal expiry.
        func snapshot(at now: Double) -> AgentRun {
            var result = run
            let crossedWhileSilent = now - run.start >= 45 && seen - run.start < 45
            result.uncertain = pid == 0 && (now - seen >= 12 || crossedWhileSilent)
            return result
        }

        // An observed exit invalidates the event even when the CLI missed Stop.
        // Access denied is not an exit. A running process alone is never a heartbeat.
        var exited: Bool {
            guard pid > 1 else { return false }
            var info = proc_bsdinfo()
            let size = Int32(MemoryLayout<proc_bsdinfo>.size)
            errno = 0
            guard proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &info, size) == size else {
                return errno == ESRCH
            }
            let stamp = info.pbi_start_tvsec * 1_000_000 + info.pbi_start_tvusec
            return info.pbi_status == SZOMB || stamp != birth
        }
    }

    init?(source: Source, home: URL, requestOnly: Bool) {
        // DSH emits tool/call before its approval prompt; allow a longer wait
        // for the explicit pairing command (and its I frame) to arrive.
        selection = SessionScope(requestOnly: requestOnly, callWindow: source == .dsh ? 900 : 90,
                                  allowDelayedP: source == .dsh)
        self.source = source
        let folder = home.appendingPathComponent("Library/Caches")
        guard folder.resolvingSymlinksInPath().path == home.resolvingSymlinksInPath()
            .appendingPathComponent("Library/Caches").path else { return nil }
        let path = folder.appendingPathComponent("local.hachipet.hooks3." + source.rawValue).path

        // Reclaim only an abandoned private FIFO. Never replace a file, link or live reader.
        var info = stat()
        if lstat(path, &info) == 0 {
            guard Self.isPrivatePipe(info) else { return nil }
            let probe = open(path, O_WRONLY | O_NONBLOCK | O_NOFOLLOW)
            if probe >= 0 { Darwin.close(probe); return nil }
            guard errno == ENXIO, unlink(path) == 0 else { return nil }
        }
        guard mkfifo(path, 0o600) == 0 else { return nil }
        let fd = open(path, O_RDONLY | O_NONBLOCK | O_NOFOLLOW)
        guard fd >= 0 else { return nil }
        guard fstat(fd, &info) == 0, Self.isPrivatePipe(info) else {
            Darwin.close(fd)
            return nil
        }
        self.path = path
        inode = info.st_ino
        descriptor = fd
    }

    private static func isPrivatePipe(_ info: stat) -> Bool {
        (info.st_mode & S_IFMT) == S_IFIFO && info.st_uid == getuid()
            && info.st_mode & 0o077 == 0 && info.st_nlink == 1
    }

    deinit { close() }

    func close() {
        guard descriptor >= 0 else { return }
        var info = stat()
        if lstat(path, &info) == 0, info.st_ino == inode, Self.isPrivatePipe(info) {
            unlink(path)
        }
        Darwin.close(descriptor)
        descriptor = -1
        turns.removeAll()
        finished.removeAll()
        fragment.removeAll()
    }

    func scan(now: Double, quiet: Double) -> [AgentRun] {
        guard descriptor >= 0 else { return [] }
        revoked = false
        selection.expire(now)
        finished = finished.filter { now - $0.value < quiet }
        for (key, turn) in turns where now - turn.seen >= quiet || turn.seen > now + 2 {
            retire(key, at: now)
        }
        var output = [AgentRun]()
        var buffer = [UInt8](repeating: 0, count: 16_384)
        for _ in 0..<4 {
            let count = Darwin.read(descriptor, &buffer, buffer.count)
            if count <= 0 { break }
            for byte in buffer.prefix(count) {
                if byte == 10 {
                    if fragment.count == 144 { accept(fragment, now: now, quiet: quiet, output: &output) }
                    fragment.removeAll(keepingCapacity: true)
                } else if fragment.count < 145 {
                    fragment.append(byte)
                }
            }
        }
        // Drain Stop first; a successful one-shot client can already have exited.
        for (key, turn) in turns where turn.exited { retire(key, at: now) }
        output.append(contentsOf: turns.values.map { $0.snapshot(at: now) })
        return output
    }

    private func retire(_ key: String, at time: Double) {
        turns.removeValue(forKey: key)
        if finished.count >= 512, let oldest = finished.min(by: { $0.value < $1.value }) {
            finished.removeValue(forKey: oldest.key)
        }
        finished[key] = time
    }

    private func accept(_ frame: [UInt8], now: Double, quiet: Double, output: inout [AgentRun]) {
        let action = Unicode.Scalar(frame[0])
        let token = frame[1...32]
        let scope = String(decoding: frame[79...110], as: UTF8.self)
        let extra = String(decoding: frame[111...142], as: UTF8.self)
        let verb = String(decoding: frame[143...143], as: UTF8.self)
        let micros = frame[33...48]
        guard token.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) }),
              frame[79...142].allSatisfy({ (48...57).contains($0) || (97...102).contains($0) }),
              frame[33...78].allSatisfy({ (48...57).contains($0) }),
              let pid = Int32(String(decoding: frame[49...58], as: UTF8.self)),
              let birth = UInt64(String(decoding: frame[59...78], as: UTF8.self)),
              (pid == 0 && birth == 0) || (pid > 1 && birth > 0),
              let value = Double(String(decoding: micros, as: UTF8.self)) else { return }
        let time = value / 1_000_000
        guard time <= now + 2, now - time < quiet else { return }
        let key = String(decoding: token, as: UTF8.self)
        if action == "P" || action == "I" || action == "C" || action == "?" {
            guard pid == 0 else { return }
            if selection.control(action, key: key, scope: scope, extra: extra,
                                 verb: verb, time: time, now: now, path: path) {
                revoked = true
                turns.removeAll()
                output.removeAll()
            }
            return
        }
        if action == "S" || action == "X" { selection.ended(key) }
        guard verb == "-", selection.allows(scope, time: time), source == .ant || pid == 0 else { return }
        if action == "R" && source == .ant {
            if let prior = turns[key], time <= prior.seen || time - prior.run.start < 1 { return }
            if let ended = finished[key], time <= ended { return }
            finished.removeValue(forKey: key)
            turns.removeValue(forKey: key)
        } else if action == "B" && source != .ant {
            guard turns[key] == nil, finished[key] == nil else { return }
        } else if var turn = turns[key] {
            guard time >= turn.seen else { return }
            switch action {
            case "H":
                turn.seen = time
                turns[key] = turn
            case "S", "X":
                retire(key, at: time)
                if action == "S", time - turn.run.start >= 45, now - time <= 120 {
                    output.append(AgentRun(id: turn.run.id, who: source.title,
                                           start: turn.run.start, working: false, end: time))
                }
            default: break
            }
            return
        } else {
            if action == "S" || action == "X" { retire(key, at: time) }
            return
        }
        guard turns.count < 256 else { return }
        let run = AgentRun(id: UUID().uuidString, who: source.title, start: time, working: true)
        turns[key] = Turn(run: run, seen: time, pid: pid, birth: birth)
    }
}
