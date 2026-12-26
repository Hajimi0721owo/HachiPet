// Only synthetic data. No application or personal settings.
import Foundation

@main struct Fixture {
    static func main() {
        let home = URL(fileURLWithPath: CommandLine.arguments[1])
        var saved = Set<Source>()
        let memory = RequestMemory(contains: { saved.contains($0) }) { source, value in
            if value { saved.insert(source) } else { saved.remove(source) }
            return true
        }
        var watch = AgentWatch(home: home, memory: memory)
        defer { watch.shutdown() }
        while let command = readLine() {
            let args = command.components(separatedBy: " ")
            switch args[0] {
            case "restart":
                watch.shutdown()
                watch = AgentWatch(home: home, memory: memory)
                let keys = Source.allCases.filter { watch.enabled($0) }.map(\.rawValue).sorted()
                print(keys.isEmpty ? "empty" : keys.joined(separator: ","))
            case "open", "remember", "once":
                let mode: Consent = args[0] == "open" ? .all : args[0] == "remember" ? .remember : .once
                print(watch.start(Source(rawValue: args[1])!, consent: mode) ? "ready" : "unavailable")
            case "frame":
                var revoked = [String]()
                let rows = watch.pageState(now: Double(args[1])!) { revoked.append($0.rawValue) }
                print(revoked.sorted().joined(separator: ",") + "|" + rows)
            case "page":
                print(watch.pageState(now: Double(args[1])!))
            case "stop":
                watch.stop(args.count > 1 ? Source(rawValue: args[1])! : nil)
                print("stopped")
            default: exit(1)
            }
            fflush(stdout)
        }
    }
}
