// Optional, only created after this launch's consent. Nothing is written to disk
// through the FIFO. The hook's only message is an action, a temporary token, time and optional CLI lifetime.
import Foundation
import Darwin

final class AntigravityInput {
    private let path: String
    private let inode: ino_t
    private var descriptor: Int32
    private let lock = NSLock()
    private var fragment = [UInt8]()
    private var turns = [String: Turn]()

    private struct Turn {
        let run: AgentRun
        var seen: Double
        var pid: Int32
        var birth: UInt64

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

    init?(home: URL = FileManager.default.homeDirectoryForCurrentUser) {
        let folder = home.appendingPathComponent("Library/Caches")
        guard folder.resolvingSymlinksInPath().path == home.resolvingSymlinksInPath()
            .appendingPathComponent("Library/Caches").path else { return nil }
        let path = folder.appendingPathComponent("local.hachipet.ant-v3").path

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

    // May be called from the UI even while the serial queue is reading other agents.
    func close() {
        lock.lock()
        defer { lock.unlock() }
        guard descriptor >= 0 else { return }
        var info = stat()
        if lstat(path, &info) == 0, info.st_ino == inode, Self.isPrivatePipe(info) {
            unlink(path)
        }
        Darwin.close(descriptor)
        descriptor = -1
        turns.removeAll()
        fragment.removeAll()
    }

    func scan(now: Double, quiet: Double) -> [AgentRun] {
        lock.lock()
        defer { lock.unlock() }
        guard descriptor >= 0 else { return [] }
        turns = turns.filter { now - $0.value.seen < quiet && $0.value.seen <= now + 2 }
        var output = [AgentRun]()
        var buffer = [UInt8](repeating: 0, count: 16_384)
        for _ in 0..<4 {
            let count = Darwin.read(descriptor, &buffer, buffer.count)
            if count <= 0 { break }
            for byte in buffer.prefix(count) {
                if byte == 10 {
                    if fragment.count == 79 { accept(fragment, now: now, quiet: quiet, output: &output) }
                    fragment.removeAll(keepingCapacity: true)
                } else if fragment.count < 80 {
                    fragment.append(byte)
                }
            }
        }
        // Drain Stop first; a successful one-shot client can already have exited.
        turns = turns.filter { !$0.value.exited }
        output.append(contentsOf: turns.values.map { $0.snapshot(at: now) })
        return output
    }

    private func accept(_ frame: [UInt8], now: Double, quiet: Double, output: inout [AgentRun]) {
        let action = Unicode.Scalar(frame[0])
        let token = frame[1...32]
        let micros = frame[33...48]
        guard token.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) }),
              frame[33...78].allSatisfy({ (48...57).contains($0) }),
              let pid = Int32(String(decoding: frame[49...58], as: UTF8.self)),
              let birth = UInt64(String(decoding: frame[59...78], as: UTF8.self)),
              (pid == 0 && birth == 0) || (pid > 1 && birth > 0),
              let value = Double(String(decoding: micros, as: UTF8.self)) else { return }
        let time = value / 1_000_000
        guard time <= now + 2, now - time < quiet else { return }
        let key = String(decoding: token, as: UTF8.self)
        if action == "R", let prior = turns[key] {
            guard time > prior.seen else { return }
            turns.removeValue(forKey: key)
        }
        if var turn = turns[key] {
            guard time >= turn.seen else { return }
            switch action {
            case "B", "H":
                if action == "B", pid > 1 {
                    turn.pid = pid
                    turn.birth = birth
                }
                turn.seen = time
                turns[key] = turn
            case "S", "X":
                turns.removeValue(forKey: key)
                // Omission cancels silently. Only a confirmed success lasting 45s
                // by hook timestamps may enter the renderer's completion queue.
                guard action == "S", time - turn.run.start >= 45 else { return }
                output.append(AgentRun(id: turn.run.id, who: turn.run.who, start: turn.run.start, working: false))
            default: break
            }
        } else if action == "B" || action == "R", turns.count < 256 {
            let run = AgentRun(id: UUID().uuidString, who: "Antigravity", start: time, working: true)
            turns[key] = Turn(run: run, seen: time, pid: pid, birth: birth)
        }
    }
}
