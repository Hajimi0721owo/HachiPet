import AppKit
import AVFoundation
import CryptoKit

// HachiRead: one manually authorized HachiMic reading lease. Never open a transcript.
final class ReplyReader {
    private let program: URL
    private let signal: (String) -> Void
    private let format = AVAudioFormat(standardFormatWithSampleRate: 24000, channels: 1)!
    private var worker: Process?
    private var writer: FileHandle?
    private var engine: AVAudioEngine?
    private var output: AVAudioPlayerNode?
    private var pending = 0
    private var ending = false
    private var skipping = false
    private var epoch: UInt64 = 0
    private var watchdog: Timer?
    private var lastLive = 0.0
    private var deadline = 0.0
    private(set) var busy = false
    var enabled: Bool { worker != nil }

    init(program: URL, onState: @escaping (String) -> Void) {
        self.program = program
        signal = onState
    }

    // Same project + session digest as HachiMic's examples/codex_voice.py.
    static func scope(_ project: URL, _ session: String) -> String? {
        guard session.range(of: #"\A[A-Za-z0-9_-]{1,128}\z"#, options: .regularExpression) != nil else { return nil }
        let cwd = project.resolvingSymlinksInPath().path
        return SHA256.hash(data: Data("codex\0\(cwd)\0\(session)".utf8))
            .map { String(format: "%02x", $0) }.joined()
    }

    func skip() {
        guard busy else { return }
        // Ignore already buffered PCM and completions until the helper confirms IDLE.
        skipping = true
        releaseSound()
        signal("off")
        write("SKIP")
    }

    private func releaseSound() {
        epoch &+= 1
        output?.stop()
        engine?.stop()
        output = nil
        engine = nil
        ending = false
        pending = 0
        busy = false
    }

    func stop() {
        guard let old = worker else { return }
        worker = nil
        watchdog?.invalidate()
        watchdog = nil
        if old.isRunning { old.terminate() }
        try? writer?.close()
        writer = nil
        releaseSound()
        skipping = false
        signal("off")
    }

    private func fail() {
        stop()
        signal("error")
    }

    private func write(_ command: String) {
        do { try writer?.write(contentsOf: Data((command + "\n").utf8)) }
        catch { fail() }
    }

    func start(studio: URL, scope: String) {
        guard worker == nil else { return }
        let proc = Process(), input = Pipe(), pipe = Pipe()
        let home = FileManager.default.homeDirectoryForCurrentUser
        proc.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        proc.arguments = ["-I", "-S", "-B", "-u", program.path]
        proc.environment = ["HOME": home.path, "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "LANG": "en_US.UTF-8"]
        proc.currentDirectoryURL = studio
        proc.standardInput = input
        proc.standardOutput = pipe
        proc.standardError = FileHandle.nullDevice
        let handle = pipe.fileHandleForReading
        writer = input.fileHandleForWriting
        guard fcntl(input.fileHandleForWriting.fileDescriptor, F_SETNOSIGPIPE, 1) != -1 else {
            writer = nil
            fail()
            return
        }
        worker = proc
        do { try proc.run() } catch { fail(); return }
        lastLive = ProcessInfo.processInfo.systemUptime
        deadline = lastLive + 900
        watchdog = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
            guard let reader = self else { return }
            let now = ProcessInfo.processInfo.systemUptime
            if now >= reader.deadline { reader.stop() }
            else if now - reader.lastLive >= 5 { reader.fail() }
        }
        write(scope)
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            var cache = Data()
            defer {
                try? handle.close()
                DispatchQueue.main.async { [weak self] in
                    guard let reader = self, reader.worker === proc else { return }
                    reader.fail()
                }
            }
            var bytes = [UInt8](repeating: 0, count: 65536)
            while true {
                let n = Darwin.read(handle.fileDescriptor, &bytes, bytes.count)
                if n < 0 && errno == EINTR { continue }
                if n <= 0 { break }
                cache.append(contentsOf: bytes.prefix(n))
                while let pos = cache.firstIndex(of: 10) {
                    guard cache.distance(from: cache.startIndex, to: pos) <= 32004 else { return }
                    let line = String(decoding: cache[..<pos], as: UTF8.self)
                    cache.removeSubrange(...pos)
                    DispatchQueue.main.async { [weak self] in
                        guard let reader = self, reader.worker === proc else { return }
                        reader.receive(line)
                    }
                }
                if cache.count > 32004 { return }
            }
        }
    }

    private func receive(_ line: String) {
        if line == "LIVE" { lastLive = ProcessInfo.processInfo.systemUptime; return }
        if line == "IDLE" { skipping = false; return }
        if skipping { return }
        switch line {
        case "READY": signal("ready")
        case "START":
            guard !busy else { fail(); return }
            busy = true
            signal("preparing")
        case "END":
            guard busy, !ending else { fail(); return }
            ending = true
            finishIfNeeded()
        default:
            guard busy, !ending, line.hasPrefix("PCM "), let bytes = Data(base64Encoded: String(line.dropFirst(4))),
                  bytes.count > 0, bytes.count <= 24000, bytes.count % 2 == 0, pending < 240
            else { fail(); return }
            play(bytes)
        }
    }
    private func play(_ bytes: Data) {
        let length = AVAudioFrameCount(bytes.count / 2)
        guard let audio = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: length),
              let channel = audio.floatChannelData?[0] else { fail(); return }
        audio.frameLength = length
        bytes.withUnsafeBytes { raw in
            for i in 0..<Int(length) {
                channel[i] = Float(raw.loadUnaligned(fromByteOffset: i*2, as: Int16.self)) / 32768.0
            }
        }
        if engine == nil {
            let audioEngine = AVAudioEngine(), node = AVAudioPlayerNode()
            audioEngine.attach(node)
            audioEngine.connect(node, to: audioEngine.mainMixerNode, format: format)
            #if SELFTEST
            audioEngine.mainMixerNode.outputVolume = 0
            #endif
            do { try audioEngine.start() } catch { fail(); return }
            engine = audioEngine
            output = node
            signal("playing")
        }
        guard let node = output, engine?.isRunning == true else { fail(); return }
        let token = epoch
        pending += 1
        node.scheduleBuffer(audio, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            DispatchQueue.main.async { [weak self] in
                guard let reader = self, reader.epoch == token else { return }
                reader.pending -= 1
                reader.finishIfNeeded()
            }
        }
        if !node.isPlaying { node.play() }
    }
    private func finishIfNeeded() {
        guard ending, pending == 0 else { return }
        releaseSound()
        signal("off")
        write("OK")
    }
}
