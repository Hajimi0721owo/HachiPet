"""Print ONE project snippet. Never open, create, or update agent settings."""
import json
import shlex
import sys
from pathlib import Path


def snippet(source, python, script, windows):
    def quote(path):
        if any(char in path for char in '\r\n\0'):
            raise ValueError("Use a single-line path.")
        if not windows:
            return shlex.quote(path)
        # Stick to paths safe in both cmd and a Windows POSIX shell.
        if any(char in path for char in '"%!$^&|<>`'):
            raise ValueError("Choose ordinary local paths without shell metacharacters.")
        return '"' + path.replace("\\", "/") + '"'

    command = f"{quote(python)} -I -S -B {quote(script)} {source}"
    if source == "ant":
        groups = {
            event: [{"command": command + (" --stop" if event == "Stop" else ""), "timeout": 2}]
            for event in ("PreInvocation", "PostInvocation", "Stop")
        }
        for event in ("PreToolUse", "PostToolUse"):
            groups[event] = [{"matcher": "run_command", "hooks": [
                {"type": "command", "command": command, "timeout": 2}
            ]}]
        return {"hachipet": groups}
    if source not in ("codex", "claude"):
        raise ValueError("unknown source")
    events = ["UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop", "Interrupt"]
    if source == "claude":
        events.append("StopFailure")
    handler = {"type": "command", "command": command, "timeout": 2}
    return {"hooks": {event: [{"hooks": [handler]}] for event in events}}


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in ("codex", "claude", "ant"):
        raise SystemExit("Usage: hook_config.py codex|claude|ant")
    script = Path(__file__).resolve().with_name("hachipet_hook.py")
    if not script.is_file() or script.is_symlink():
        raise SystemExit("Missing matching HachiPet hook.")
    try:
        result = snippet(sys.argv[1], sys.executable, str(script), sys.platform == "win32")
    except ValueError as error:
        raise SystemExit(str(error))
    print(json.dumps(result, indent=2))
