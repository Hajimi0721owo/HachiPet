"""Linux FIFO + request-only privacy checks. Synthetic events, no real clients."""
import io
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "linux"))
sys.path.insert(0, str(ROOT / "tools"))
import hachipet_hook as hook  # noqa: E402
from agents import AgentWatch, HookInput, RequestMemory  # noqa: E402


def event(source, kind, session, turn, **extra):
    if source == "codex":
        data = dict(hook_event_name=kind, session_id=session, turn_id=turn,
                    stop_hook_active=False, last_assistant_message="",
                    prompt="synthetic", cwd="synthetic")
    else:
        data = dict(hook_event_name=kind, session_id=session, prompt_id=turn,
                    stop_hook_active=False, last_assistant_message="",
                    prompt="synthetic", cwd="synthetic")
    data.update(extra)
    return json.dumps(data).encode()


def send(inp, source, data, when):
    return hook.send_fifo(inp.path, io.BytesIO(data), when, source, False)


def main():
    with tempfile.TemporaryDirectory(prefix="hachipet-linux-test-") as temp:
        os.environ["XDG_CACHE_HOME"] = temp
        os.environ["XDG_CONFIG_HOME"] = temp
        source = "codex"
        inp = HookInput(source, request_only=False)
        info = os.lstat(inp.path)
        assert stat.S_ISFIFO(info.st_mode) and info.st_uid == os.getuid()
        assert info.st_mode & 0o077 == 0
        session, turn = str(uuid.uuid4()), str(uuid.uuid4())
        start = int(time.time() * 1_000_000)
        assert send(inp, source, event(source, "UserPromptSubmit", session, turn), start)
        runs = inp.scan(start / 1e6 + 0.1)
        assert [r.working for r in runs] == [True]
        assert send(inp, source, event(source, "PreToolUse", session, turn), start + 5_000_000)
        assert send(inp, source, event(source, "Stop", session, turn,
                                       last_assistant_message="done"), start + 50_000_000)
        runs = inp.scan(start / 1e6 + 51)
        assert [r.working for r in runs] == [False]
        assert runs[0].end == (start + 50_000_000) / 1e6
        inp.close()
        assert not os.path.exists(inp.path)

        # request-only opens no task until an explicit pairing command says so
        only = HookInput(source, request_only=True)
        assert send(only, source, event(source, "UserPromptSubmit", session, turn),
                    start + 60_000_000)
        assert only.scan(start / 1e6 + 61) == []
        only.close()

        memory = RequestMemory()
        assert memory.change("dsh", True) and memory.contains("dsh")
        data = json.loads(Path(memory.path).read_text())
        assert data == {"onDemand3.dsh": True}
        assert memory.change("dsh", False) and not memory.contains("dsh")
        assert json.loads(Path(memory.path).read_text()) == {}

        watch = AgentWatch(None)
        assert watch.empty and watch.start("codex", "all") is True
        assert not watch.empty and watch.enabled("codex")
        assert watch.stop("codex") and watch.empty
        watch.shutdown()

        # A remembered grant starts request-only after a restart.
        memory.change("claude", True)
        watch = AgentWatch(memory)
        assert "claude" in watch.remembered and watch.enabled("claude")
        assert watch.stop("claude") and not memory.contains("claude")
        watch.shutdown()

    print("OK Linux FIFO, Stop end, request-only, memory, watch")


if __name__ == "__main__":
    main()
