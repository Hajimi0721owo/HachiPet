"""One deterministic timeline for Swift FIFOs and C# fixture maps. No real endpoints."""
import io
import json
import mmap
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import uuid

import hachipet_hook as hook
from hook_config import snippet

SOURCES = ("codex", "claude", "ant")
TITLES = ("Codex", "Claude Code", "Antigravity", "DeepSeek Harness")
T = 1800000000
ROOT, OTHER, FIRST, SECOND = (str(uuid.uuid4()) for _ in range(4))
CANARY = "synthetic-private-marker"


class Unread:
    def read(self, size):
        raise AssertionError("Read stdin with receiver off")


def event(source, kind, turn=FIRST, session=ROOT, **fields):
    if source == "ant":
        data = dict(hookEventName=kind, conversationId=session, rootConversationId=session,
                    terminationReason="NO_TOOL_CALL", fullyIdle=True, invocationNum=0)
    else:
        key = "turn_id" if source == "codex" else "prompt_id"
        data = dict(hook_event_name=kind, session_id=session, stop_hook_active=False,
                    last_assistant_message=CANARY, **{key: turn})
        if source == "claude":
            data.update(background_tasks=[], session_crons=[])
    data.update(fields)
    return io.BytesIO(json.dumps(dict(data, prompt=CANARY, cwd=CANARY,
                                     transcript_path=CANARY, lastUserInput=CANARY)).encode())


def dsh_event(kind, turn=1, session=ROOT, reason=None, **fields):
    data = dict(hook_event_name=kind, session_id=session, turn=turn,
                prompt=CANARY, cwd=CANARY, arguments=CANARY)
    if reason is not None:
        data["reason"] = reason
    data.update(fields)
    return io.BytesIO(json.dumps(data).encode())


def validate_formats():
    for raw in [b"{", b'{"a":1,"a":2}', b"[]", b"{}", b"x" * 1_048_577, b"\xff"]:
        try:
            assert hook.read_event(io.BytesIO(raw), bytes(16), 1, "codex") is None
        except (ValueError, KeyError):
            pass
    shared = bytearray(hook.MAP_SIZE)
    hook.enqueue(shared, b"x" * 16, b"y" * hook.FRAME)
    assert not any(shared)
    for source in SOURCES:
        for windows in [False, True]:
            path = "C:/Test App/python.exe" if windows else "/Test App/python3"
            script = "C:/Test App/hook.py" if windows else "/Test App/hook.py"
            config = snippet(source, path, script, windows)
            assert set(config) == ({"hachipet"} if source == "ant" else {"hooks"})
            events = next(iter(config.values()))
            for kind, rows in events.items():
                handler = rows[0] if "command" in rows[0] else rows[0]["hooks"][0]
                assert handler["timeout"] == 2 and "-I -S -B" in handler["command"]
                assert handler["command"].endswith(" --stop") == (kind == "Stop" and source == "ant")
        assert hook.read_event(event(source, "SessionStart"), bytes(16), T, source) is None
    print("OK bounded input, duplicate fields, stale salt, configuration shape")


def exercise(home, swift, proc, name):
    def pipe(source):
        return home / "Library/Caches" / ("local.hachipet.hooks3." + source)

    def ask(command):
        proc.stdin.write(command + "\n")
        proc.stdin.flush()
        return proc.stdout.readline().strip()

    def send(source, stream, at, stop=False):
        micros = int((T + at) * 1000000)
        if swift:
            try:
                hook.send_fifo(pipe(source), stream, micros, source, stop)
            except FileNotFoundError:
                assert isinstance(stream, Unread)
        elif sys.platform == "win32":
            hook.windows_event(stream, micros, source, stop, name + source)
        elif (home / source).exists():
            with (home / source).open("r+b") as file, mmap.mmap(file.fileno(), 0) as view:
                salt = view[:16]
                if salt != bytes(16):
                    frame = hook.read_event(stream, salt, micros, source, stop)
                    if frame:
                        hook.enqueue(view, salt, frame)

    def fire(source, kind, at, **fields):
        send(source, event(source, kind, **fields), at, source == "ant" and kind == "Stop")

    def page(at):
        raw = ask("page " + str(T + at))
        assert all(s not in raw for s in (ROOT, OTHER, FIRST, SECOND, CANARY, str(home)))
        rows = json.loads(raw)
        assert len({item["id"] for item in rows}) == len(rows)
        for row in rows:
            expected = {"id", "who", "working", "start"}
            if row["working"] is False:
                expected.add("end")
            assert set(row) == expected
            assert uuid.UUID(row["id"]).version == 4 and row["who"] in TITLES
            assert type(row["working"]) is bool or row["working"] is None
        return sorted(rows, key=lambda row: (row["who"], row["start"]))

    def reset(*sources):
        assert ask("stop") == "stopped"
        for source in sources:
            assert ask("open " + source) == "ready"
        assert page(0) == []

    assert page(0) == []
    for source in SOURCES:
        send(source, Unread(), 0)
    if swift:
        path = pipe("ant")
        path.write_bytes(b"keep")
        assert ask("open ant") == "unavailable" and path.read_bytes() == b"keep"
        path.unlink()
        path.symlink_to(home / "missing")
        assert ask("open ant") == "unavailable" and path.is_symlink()
        path.unlink()
    reset("codex")
    for source in ("claude", "ant"):
        send(source, Unread(), 0)
    fire("codex", "PostToolUse", 0)
    fire("codex", "Stop", 1)
    assert not page(2)
    print("OK no log fallback, disabled input unread, late join, private pipe collision")

    for source in SOURCES:
        start = "PreInvocation" if source == "ant" else "UserPromptSubmit"
        beat = "PostInvocation" if source == "ant" else "PostToolUse"
        reset(source)
        fire(source, start, 0)
        fire(source, start, .1)
        first, = page(1)
        assert first["working"] and first["start"] == T
        assert page(12) == [dict(first, working=None)]
        fire(source, beat, 44)
        assert page(46) == [dict(first, working=None)]
        fire(source, beat, 47)
        assert page(48) == [first]
        fire(source, "Stop", 49)
        fire(source, "Stop", 49)
        assert page(50) == [dict(first, working=False, end=T + 49)] and not page(51)
        if source != "ant":
            fire(source, start, 52)
            assert not page(53)
        for duration in (44.5, 45, 45.5, 300):
            reset(source)
            fire(source, start, 0)
            active, = page(1)
            fire(source, "Stop", duration)
            assert page(duration + 2) == ([dict(active, working=False, end=T + duration)] if duration >= 45 else [])
        reset(source)
        fire(source, start, 0)
        assert len(page(1)) == 1 and not page(661)
        fire(source, beat, 662)
        fire(source, "Stop", 663)
        assert not page(664)
        for delay in (2, 119, 240):
            reset(source)
            fire(source, start, 0)
            active, = page(1)
            fire(source, "Stop", 55, session=OTHER)
            assert page(56) == [dict(active, working=None)]
            fire(source, "Stop", 60)
            expected = [dict(active, working=False, end=T + 60)] if delay <= 120 else []
            assert page(60 + delay) == expected
            assert not page(61 + delay)
        reset(source)
        fire(source, start, 0)
        assert page(1)
        fire(source, "Stop", 60)
        reset(source)
        fire(source, "Stop", 61)
        assert not page(62)
        print("OK", source, "event-time Stop, late queue, wrong session, stop and reopen")
        print("OK", source, "duplicate, silence, recovery, 44.5/45/45.5/300, expiry")

    for source in ("codex", "claude"):
        reset(source)
        fire(source, "UserPromptSubmit", 0, turn=None)
        fire(source, "UserPromptSubmit", 0, agent_id=OTHER)
        assert not page(1)
        fire(source, "UserPromptSubmit", 2)
        fire(source, "UserPromptSubmit", 3, turn=SECOND)
        turns = page(4)
        assert len(turns) == 2
        fire(source, "SubagentStop", 54)
        fire(source, "Stop", 55, agent_id=OTHER)
        fire(source, "Interrupt", 56, turn=SECOND)
        assert page(57) == [dict(turns[0], working=None)]
        fire(source, "Stop", 58, turn=SECOND)
        fire(source, "Stop", 58, error=CANARY)
        assert not page(59)
        reset(source)
        fire(source, "UserPromptSubmit", 0)
        assert len(page(1)) == 1
        fire(source, "Stop", 99, last_assistant_message=None)
        assert not page(100)
        print("OK", source, "distinct turns, missing keys, child, interrupt then stale stop, failure or no reply")
    reset("claude")
    fire("claude", "UserPromptSubmit", 0)
    fire("claude", "Stop", 60, background_tasks=[{"command": CANARY}])
    fire("claude", "Stop", 61, session_crons=[{}])
    fire("claude", "Stop", 62, background_tasks=None)
    assert [row["working"] for row in page(63)] == [None]
    fire("claude", "StopFailure", 64)
    assert not page(65)
    print("OK Claude background, scheduled work, absent registry, API failure")

    reset("ant")
    fire("ant", "PreInvocation", 0, invocationNum=2)
    fire("ant", "PreInvocation", 1, conversationId=OTHER)
    assert not page(2)
    fire("ant", "PreInvocation", 3)
    old, = page(4)
    fire("ant", "Stop", 55, conversationId=OTHER)
    fire("ant", "Stop", 56, fullyIdle=False)
    assert page(57) == [old]
    fire("ant", "PreInvocation", 58)
    fire("ant", "Stop", 54)
    new, = page(59)
    assert old["id"] != new["id"] and new["start"] == T + 58
    for n, reason in enumerate(("USER_CANCELED", "ERROR", "MAX_INVOCATIONS", None, "OTHER")):
        fire("ant", "PreInvocation", 60 + 100 * n)
        fire("ant", "Stop", 150 + 100 * n, terminationReason=reason)
        assert not page(151 + 100 * n)
    print("OK Ant initial sequence, children, background, new turn, out-of-order, cancel/error/budget")

    # DeepSeek Harness: its host-side bridge sends compact turn events over stdin.
    reset("dsh")
    send("dsh", dsh_event("turn/start"), 0)
    active, = page(1)
    assert active["who"] == "DeepSeek Harness" and active["working"] and active["start"] == T
    send("dsh", dsh_event("turn/start"), .1)
    assert page(1) == [active]
    assert page(12) == [dict(active, working=None)]
    send("dsh", dsh_event("tool/call"), 44)
    assert page(46) == [dict(active, working=None)]
    send("dsh", dsh_event("tool/result"), 47)
    assert page(48) == [active]
    send("dsh", dsh_event("turn/end", reason="completed"), 49)
    assert page(50) == [dict(active, working=False, end=T + 49)] and not page(51)
    for duration in (44.5, 45, 45.5, 300):
        reset("dsh")
        send("dsh", dsh_event("turn/start"), 0)
        active, = page(1)
        send("dsh", dsh_event("turn/end", reason="completed"), duration)
        assert page(duration + 2) == ([dict(active, working=False, end=T + duration)] if duration >= 45 else [])
    for reason in ("aborted", "error", "interrupted", "max-tokens", "blocked", "forked", "unknown"):
        reset("dsh")
        send("dsh", dsh_event("turn/start"), 0)
        send("dsh", dsh_event("turn/end", reason=reason), 60)
        assert not page(61)
    reset("dsh")
    send("dsh", dsh_event("turn/start", turn=1), 0)
    send("dsh", dsh_event("turn/start", turn=2), 0)
    rows = page(1)
    assert len(rows) == 2 and len({row["id"] for row in rows}) == 2
    send("dsh", dsh_event("turn/end", turn=2, reason="completed"), 60)
    first_read = page(61)
    assert len(first_read) == 2
    later = page(62)
    assert len(later) == 1 and later[0]["id"] in {row["id"] for row in rows}
    reset("dsh")
    send("dsh", dsh_event("turn/start", subagent=True), 0)
    send("dsh", dsh_event("turn/start", session=""), 0)
    assert not page(1)
    print("OK dsh begin, heartbeat, completed-only stop, durations, cancel reasons, two turns, subagent")

    if swift or sys.platform == "win32":
        assert ask("stop") == "stopped"
        assert ask("remember dsh") == "ready"
        assert page(0) == []
        call = "dsh-pair-call"
        script = Path(hook.__file__).resolve().as_posix()
        command = f'python -I -S -B "{script}" bind dsh'
        common = dict(turn=91, session=ROOT, call_id=call, tool_name="pwsh", command=command, cwd=str(home))
        send("dsh", dsh_event("tool/call", **common), 0)
        ticket = uuid.uuid4().hex
        micros = int((T + 0.1) * 1000000)
        if swift:
            assert hook.write_fifo(pipe("dsh"), lambda salt: hook.intent(salt, micros, "dsh", "b", ticket))
        else:
            with mmap.mmap(-1, hook.MAP_SIZE, tagname=name + "dsh") as shared:
                salt = shared[:16]
                assert salt != bytes(16)
                frame = hook.intent(salt, micros, "dsh", "b", ticket)
                assert frame and frame[:1] == b"I" and hook.enqueue(shared, salt, frame)
        send("dsh", dsh_event("tool/result", result_text="HACHI3-" + ticket + "\r\n", is_error=False, **common), 0.2)
        send("dsh", dsh_event("turn/start", turn=91, session=ROOT), 0.3)
        paired = page(1)
        assert len(paired) == 1 and paired[0]["who"] == "DeepSeek Harness"
        send("dsh", dsh_event("turn/start", turn=91, session=OTHER), 0.4)
        assert page(2) == paired
        print("OK dsh pairing P/I/C selects only the requesting main session")

        # DSH emits tool/call before its approval prompt. Keep the pending call
        # alive past the old 90 s window, then let the approved command arrive.
        assert ask("stop") == "stopped"
        assert ask("remember dsh") == "ready"
        assert page(9) == []
        call = "dsh-pair-long-approval"
        common = dict(turn=92, session=ROOT, call_id=call, tool_name="pwsh", command=command, cwd=str(home))
        send("dsh", dsh_event("tool/call", event_time_ms=int((T + 10) * 1000), **common), 10)
        assert page(11) == []
        ticket = uuid.uuid4().hex
        micros = int((T + 100.1) * 1000000)
        if swift:
            assert hook.write_fifo(pipe("dsh"), lambda salt: hook.intent(salt, micros, "dsh", "b", ticket))
        else:
            with mmap.mmap(-1, hook.MAP_SIZE, tagname=name + "dsh") as shared:
                salt = shared[:16]
                assert salt != bytes(16)
                assert hook.enqueue(shared, salt, hook.intent(salt, micros, "dsh", "b", ticket))
        send("dsh", dsh_event("tool/result", result_text="HACHI3-" + ticket + "\r\n",
                              is_error=False, event_time_ms=int((T + 100.2) * 1000), **common), 100.2)
        send("dsh", dsh_event("turn/start", turn=92, session=ROOT), 100.3)
        paired = page(102)
        assert len(paired) == 1 and paired[0]["who"] == "DeepSeek Harness"
        print("OK dsh pairing survives an approval wait longer than 90 seconds")

        # If the bridge child for P starts late, the DSH event timestamp still
        # precedes I in the protocol timeline. Deliver I before P to prove it.
        assert ask("stop") == "stopped"
        assert ask("remember dsh") == "ready"
        assert page(199) == []
        ticket = uuid.uuid4().hex
        micros = int((T + 200.1) * 1000000)
        if swift:
            assert hook.write_fifo(pipe("dsh"), lambda salt: hook.intent(salt, micros, "dsh", "b", ticket))
        else:
            with mmap.mmap(-1, hook.MAP_SIZE, tagname=name + "dsh") as shared:
                salt = shared[:16]
                assert salt != bytes(16)
                assert hook.enqueue(shared, salt, hook.intent(salt, micros, "dsh", "b", ticket))
        call = "dsh-pair-reordered"
        common = dict(turn=93, session=ROOT, call_id=call, tool_name="pwsh", command=command, cwd=str(home))
        send("dsh", dsh_event("tool/call", event_time_ms=int((T + 200) * 1000), **common), 200.2)
        send("dsh", dsh_event("tool/result", result_text="HACHI3-" + ticket + "\r\n",
                              is_error=False, event_time_ms=int((T + 200.3) * 1000), **common), 200.3)
        send("dsh", dsh_event("turn/start", turn=93, session=ROOT), 200.4)
        paired = page(201)
        assert len(paired) == 1 and paired[0]["who"] == "DeepSeek Harness"
        print("OK dsh pairing accepts a delayed P using the event timestamp")

        # With "all sessions this run" consent, I advances the scope boundary
        # before the queued P child runs. The delayed P must still confirm.
        reset("dsh")
        ticket = uuid.uuid4().hex
        micros = int((T + 300.1) * 1000000)
        if swift:
            assert hook.write_fifo(pipe("dsh"), lambda salt: hook.intent(salt, micros, "dsh", "b", ticket))
        else:
            with mmap.mmap(-1, hook.MAP_SIZE, tagname=name + "dsh") as shared:
                salt = shared[:16]
                assert salt != bytes(16)
                assert hook.enqueue(shared, salt, hook.intent(salt, micros, "dsh", "b", ticket))
        call = "dsh-pair-all-to-one"
        common = dict(turn=94, session=ROOT, call_id=call, tool_name="pwsh", command=command, cwd=str(home))
        send("dsh", dsh_event("tool/call", event_time_ms=int((T + 300) * 1000), **common), 300.2)
        send("dsh", dsh_event("tool/result", result_text="HACHI3-" + ticket + "\r\n",
                              is_error=False, event_time_ms=int((T + 300.3) * 1000), **common), 300.3)
        send("dsh", dsh_event("turn/start", turn=94, session=ROOT), 300.4)
        paired = page(302)
        assert len(paired) == 1 and paired[0]["who"] == "DeepSeek Harness"
        print("OK dsh pairing accepts delayed P after narrowing all-session consent")

    reset(*SOURCES)
    for source in SOURCES:
        fire(source, "PreInvocation" if source == "ant" else "UserPromptSubmit", 0)
    fire("ant", "PreInvocation", 1, session=OTHER)
    all_rows = page(2)
    assert len(all_rows) == 4
    fire("claude", "Stop", 70)
    assert ask("stop claude") == "stopped"
    send("claude", Unread(), 71)
    fire("codex", "PostToolUse", 72)
    fire("ant", "PreInvocation", 72, invocationNum=1)
    fire("ant", "Stop", 72, session=OTHER, terminationReason="ERROR")
    kept = [item for item in all_rows if item["who"] != "Claude Code" and item["start"] == T]
    assert len(kept) == 2 and page(73) == kept
    assert ask("open claude") == "ready"
    fire("claude", "Stop", 74)
    assert page(75) == kept
    fire("codex", "Stop", 76)
    assert page(77) == [dict(row, working=False, end=T + 76) if row["who"] == "Codex" else row for row in kept]
    fire("ant", "Stop", 78)
    reset(*SOURCES)
    assert not page(79)
    print("OK mixed sources, same source parallel, discard unread stop, re-enable and stop all")

    if swift or sys.platform == "win32":
        identify = hook.mac_owner if swift else hook.windows_owner
        original = hook.launcher
        with subprocess.Popen([sys.executable, "-I", "-S", "-c", "input()"],
                              stdin=subprocess.PIPE) as child:
            try:
                pid, birth = identify(child.pid, expected=None)
                assert pid == child.pid and birth > 0 and identify(child.pid) == (0, 0)
                hook.launcher = lambda: (pid, birth)
                fire("ant", "PreInvocation", 0)
                alive, = page(500)
                assert alive["working"]
                hook.launcher = lambda: (pid, birth + 1)
                fire("ant", "PreInvocation", 501, session=OTHER)
                assert page(502) == [alive]
                child.communicate(b"done\n", timeout=5)
                assert not page(503)
            finally:
                hook.launcher = original
                if child.poll() is None:
                    child.terminate()
        print("OK synthetic CLI lifetime, creation mismatch, missing Stop")
    reset()
    for source in SOURCES:
        send(source, Unread(), 0)
        assert not pipe(source).exists()


def diagnostic(kind, error, trace):
    # Keep a useful line number without the checkout path, source text or child command.
    line = 0
    while trace:
        if trace.tb_frame.f_code.co_filename == __file__:
            line = trace.tb_lineno
        trace = trace.tb_next
    category = "assert" if issubclass(kind, AssertionError) else "driver"
    print(f"FAIL hooks {category} line {line}", file=sys.stderr)


if __name__ == "__main__":
    sys.excepthook = diagnostic
    if not __debug__ or len(sys.argv) < 3 or sys.argv[1] not in ("swift", "cs"):
        raise SystemExit("test_hooks.py swift|cs <driver command...>")
    validate_formats()
    with tempfile.TemporaryDirectory(dir="build") as temp:
        home = Path(temp).resolve()
        (home / "Library/Caches").mkdir(parents=True)
        for location in (".claude/projects/synthetic", ".codex/sessions", ".gemini/antigravity/brain"):
            folder = home / location
            folder.mkdir(parents=True)
            (folder / (ROOT + ".jsonl")).write_text('{"type":"user","content":"synthetic"}\n')
        name = "Local\\HachiPet.test." + uuid.uuid4().hex
        with subprocess.Popen([*sys.argv[2:], str(home), name], stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8") as proc:
            try:
                exercise(home, sys.argv[1] == "swift", proc, name)
            finally:
                proc.stdin.close()
                assert proc.wait(timeout=10) == 0
