// Headless fixture driver for test_antigravity.py. Never use the user's home.
import Foundation

@main struct AntTest {
    static func main() {
        let home = URL(fileURLWithPath: CommandLine.arguments[1])
        var watch: AgentWatch?
        while let command = readLine() {
            switch command {
            case "open":
                guard let input = AntigravityInput(home: home) else { print("unavailable"); break }
                watch = AgentWatch(home: home, ant: input)
                print("ready")
            case "page": print(watch?.pageState() ?? "[]")
            case "expire":
                let future = Date().timeIntervalSince1970 + 700
                print(watch?.ant?.scan(now: future, quiet: 660).count ?? -1)
            case "stop":
                watch?.stop()
                watch = nil
                print("stopped")
            default: exit(1)
            }
            fflush(stdout)
        }
        watch?.stop()
    }
}
