"""Private, synthetic app-to-command-to-app test. No live channels or client settings."""
import io
import json
import mmap
import os
from pathlib import Path
import re
import runpy
import shlex
import subprocess
import sys
import tempfile
import time
import uuid

T = 1800000000
SOURCES = ("codex", "claude", "ant")
TITLES = ("Codex", "Claude Code", "Antigravity")
CANARY = "synthetic-private-marker"
ROOT = Path(__file__).resolve().parents[1]


def fixture():
    # Dedicated child: run the matching packaged main with only a synthetic
    # clock and private transports. Never allow a production endpoint.
    mode, directory, prefix, stamp, script, *args = sys.argv[2:]
    home = Path(directory)
    module = runpy.run_path(script, run_name="fixture")
    namespace = module["main"].__globals__
    if mode == "swift" and sys.platform != "darwin":
        return 2
    if not re.fullmatch(r"Local\\HachiPet\.test\.[0-9a-f]{32}", prefix):
        return 2
    namespace["mac_path"] = lambda key: str(home / "Library/Caches" / ("local.hachipet.hooks3." + key))
    namespace["windows_name"] = lambda key: prefix + key
    raw = namespace["dispatch"]

    def dispatch(source, build):
        def checked(salt):
            frame = build(salt)
            if frame:
                assert len(frame) == 145 and frame[-1:] == b"\n"
                for value in (CANARY, "same-project", str(home), os.getenv("CODEX_THREAD_ID"),
                              os.getenv("CLAUDE_CODE_SESSION_ID")):
                    assert not value or value.encode() not in frame
            return frame
        if mode == "cs" and sys.platform != "win32":
            # On macOS Mono substitutes a private file mapping for the Windows object.
            with (home / source).open("r+b") as handle, mmap.mmap(handle.fileno(), 0) as shared:
                salt = shared[:16]
                if salt == bytes(16):
                    return False
                frame = checked(salt)
                ok = frame and namespace["enqueue"](shared, salt, frame)
        else:
            ok = raw(source, checked)
        if ok and args[0] == "result":
            print("queued", file=sys.stderr, flush=True)
        return ok

    namespace["dispatch"] = dispatch
    time.time_ns = lambda: int(stamp) * 1000
    return module["main"](args)


def payload(source, kind, session, turn, **changes):
    if source == "ant":
        row = dict(hookEventName=kind, conversationId=session, rootConversationId=session,
                   fullyIdle=True, invocationNum=0, terminationReason="NO_TOOL_CALL", lastUserInput=CANARY)
    else:
        row = dict(hook_event_name=kind, session_id=session, stop_hook_active=False,
                   last_assistant_message=CANARY, background_tasks=[], session_crons=[])
        row["turn_id" if source == "codex" else "prompt_id"] = turn
    row.update(prompt=CANARY, transcript_path=CANARY, cwd="same-project")
    row.update(changes)
    return row


def exercise(home, driver, mode, prefix, source, hook, config):
    first, second, turn = [str(uuid.uuid4()) for _ in range(3)]
    other = "codex" if source == "ant" else "ant"
    name = TITLES[SOURCES.index(source)]
    skill = (hook.parents[1]/"SKILL.md").read_text(encoding="utf-8")
    assert "哈基米，陪我干活" in skill and "name: hachipet-"+source in skill
    bind_command, result_command = skill.split("```sh\n")[1].split("\n```")[0].splitlines()
    initial = shlex.split(bind_command)
    assert initial[1:4] == ["-I", "-S", "-B"] and initial[-2:] == ["bind", source]
    assert home/initial[4] == hook
    assert shlex.split(result_command) == initial[:5] + ["result", source, "<本次回执>"]
    story = []
    env = {k: os.environ[k] for k in ("SystemRoot", "WINDIR", "PATH") if k in os.environ}
    env.update(HOME=str(home), TEMP=str(home), TMP=str(home), USERPROFILE=str(home))

    def ask(message):
        driver.stdin.write(message + "\n")
        driver.stdin.flush()
        while True:
            result = driver.stdout.readline().strip()
            assert result and not any(secret in result for secret in (CANARY, first, second, turn, str(home)))
            if not result.startswith("answer "):
                return result
            # Only the Mono fixture needs this adapter. Native Mac writes directly.
            _, key, mailbox, value = result.split()
            assert mode == "cs" and sys.platform != "win32" and key in SOURCES
            assert re.fullmatch("[0-9a-f]{32}", mailbox)
            path = home / "Library/Caches" / ("local.hachipet.hooks3." + key + ".answer." + mailbox)
            with path.open("wb") as stream:
                stream.write(value.encode())

    def page(at, record=False):
        removed, raw = ask(f"frame {T+at}").split("|", 1)
        rows = json.loads(raw)
        for row in rows:
            expected = {"id", "start", "working", "who"}
            if row["working"] is False:
                expected.add("end")
            assert set(row) == expected
        if record:
            story.append(dict(at=at, removed=name if removed == source else None, rows=rows))
        return removed, rows

    def run(at, args, event=None, identity=first, background=False):
        child_env = env.copy()
        if identity and source == "codex":
            child_env.update(CODEX_THREAD_ID=identity, CODEX_SESSION_ID=identity)
        elif identity and source == "claude":
            child_env.update(CLAUDE_CODE_SESSION_ID=identity)
        cmd = [sys.executable, "-I", "-S", "-B", str(Path(__file__).resolve()), "_fixture",
               mode, str(home), prefix, str(round((T+at)*1000000)), str(hook), *args]
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, cwd=home, env=child_env)
        if background:
            assert proc.stderr.readline().strip() == b"queued"
            return proc
        data = b"" if event is None else json.dumps(event).encode()
        out, err = proc.communicate(data, timeout=5)
        assert not err and proc.returncode == 0
        return out.decode().strip()

    def send(at, kind, session=first, key=source, run_id=turn, **fields):
        row = payload(key, kind, session, run_id, cwd=str(home), **fields)
        args = [key] + (["--stop"] if kind == "Stop" and key == "ant" else [])
        if key == source:
            group = config[kind][0]
            handler = group if "command" in group else group["hooks"][0]
            expected = [sys.executable, "-I", "-S", "-B", str(hook), *args]
            assert shlex.split(handler["command"]) == [s.replace("\\", "/") for s in expected]
        result = run(at, args, row)
        assert result == (('{"decision":"stop"}' if kind == "Stop" else '{}') if key == "ant" else "")

    def tool(at, kind, action, session, call, ticket="", child=False, failure=False, invalid=False):
        command = bind_command.replace(" bind ", " " + action + " ")
        if invalid:
            command = "echo " + command
        extra = {}
        if source == "ant":
            extra.update(toolCall=dict(name="run_command", id=call, args=dict(CommandLine=command)))
            if child:
                extra["conversationId"] = second
            if ticket:
                extra.update(result="Command exited with code 0.\n\n Command output:\n "+ticket+"\n",
                             error=CANARY if failure else "")
        else:
            extra.update(tool_name="Bash", tool_use_id=call, tool_input={"command": command})
            if child:
                extra["agent_id"] = CANARY
            if ticket:
                extra["tool_response"] = (dict(stdout=ticket, stderr="", interrupted=failure)
                                          if source == "claude" else ticket)
                extra["is_error"] = failure
        send(at, kind, session, **extra)

    def query(at, ticket, expected, record=False):
        job = run(at, ["result", source, ticket], background=True)
        state = page(at + 0.01, record)
        out, err = job.communicate(timeout=6)
        assert not err and out.decode().strip() == expected
        assert job.returncode == (1 if expected == "unconfirmed" else 0)
        return state

    def request(at, action, expected, session=first, fault=None, record=False):
        call = uuid.uuid4().hex
        tool(at, "PreToolUse", action, session, call, child=fault=="child", invalid=fault=="wrapper")
        actor = None if fault=="missing" else second if fault=="thread" else session
        ticket = run(at+0.1, [action, source], identity=actor)
        assert re.fullmatch("HACHI3-[0-9a-f]{32}", ticket)
        answer = "HACHI3-" + uuid.uuid4().hex if fault=="forged" else ticket
        if fault == "cancel":
            if source == "ant":
                send(at+0.15, "Stop", session, terminationReason="USER_CANCELED")
            else:
                send(at+0.15, "Interrupt", session)
        if fault != "missing-post":
            tool(at+0.2, "PostToolUse", action, second if fault=="scope" else session,
                 "foreign" if fault=="call" else call, answer, child=fault=="child",
                 failure=fault=="error", invalid=fault=="wrapper")
        state = query(at+0.3, ticket, expected, record)
        return state, (call, ticket)

    def job(at, what, session=first, key=source, run_id=turn):
        kinds = (("PreInvocation", "PostInvocation", "Stop", "Stop") if key == "ant" else
                 ("UserPromptSubmit", "PostToolUse", "Stop", "Interrupt"))
        fields = dict(terminationReason="USER_CANCELED") if what == 3 and key == "ant" else {}
        send(at, kinds[what], session, key, run_id, **fields)

    assert ask("stop") == "stopped"
    assert ask("open "+source) == "ready"
    assert ask("open "+other) == "ready"
    job(0, 0)
    job(0, 0, second)
    job(0, 0, first, other)
    before = page(1)[1]
    assert len(before) == 3 and len({r["id"] for r in before}) == 3
    unrelated, = [r for r in before if r["who"] != name]
    send(1.2, "PreToolUse", tool_name="Bash", tool_input={"command": "echo bind"},
         prompt="只陪这个会话", lastUserInput="只陪这个会话")
    request(2, "status", "all")
    job(3, 1, first, other)
    (revoked, rows), old = request(4, "bind", "here")
    assert revoked == source and rows == [unrelated]
    job(5, 0, second)
    job(6, 1, second)
    job(7, 2, second)
    assert page(8)[1] == [unrelated]
    assert ask("stop "+other) == "stopped"
    job(10, 0)
    chosen, = page(11)[1]
    for n, action in enumerate(("bind", "unbind", "all", "status")):
        state, _ = request(12+n, action, "elsewhere", second)
        assert state == ("", [chosen])
    state, _ = request(16, "bind", "here")
    assert state == ("", [chosen])
    job(17, 3)
    job(60, 2)
    assert not page(61)[1]
    print("OK",source,"all to here, parallel timers, same directory, no takeover, repeat bind, cancel")

    state, _ = request(62, "unbind", "paused")
    assert state == (source, [])
    tool(63, "PostToolUse", "bind", first, old[0], old[1])
    job(64, 0, run_id=str(uuid.uuid4()))
    assert not page(65)[1]
    request(66, "status", "paused")
    faults = ["child", "scope", "call", "error", "wrapper", "forged", "cancel", "missing-post"]
    if source != "ant":
        faults.append("thread")
    if source == "codex":
        faults.append("missing")
    for index, fault in enumerate(faults):
        request(67+index, "bind", "unconfirmed", fault=fault)
    request(78, "status", "paused")
    request(79, "all", "all")
    call = uuid.uuid4().hex
    tool(80, "PreToolUse", "bind", first, call)
    ticket = run(80.1, ["bind", source])
    assert page(81) == (source, [])
    job(82, 0, second, run_id=str(uuid.uuid4()))
    tool(100, "PostToolUse", "bind", first, call, ticket)
    assert query(101, ticket, "unconfirmed") == ("", [])
    request(102, "status", "paused")
    print("OK",source,"fail closed, wrong session/call/environment, child, invalid output, missing/late Post, replay")

    request(104, "bind", "here", record=True)
    task = str(uuid.uuid4())
    job(105, 0, run_id=task)
    job(106, 0, second, run_id=task)
    active, = page(107, True)[1]
    assert page(121, True)[1] == [dict(active, working=None)]
    job(151, 1, second, run_id=task)
    assert page(152, True)[1] == [dict(active, working=None)]
    job(153, 1, run_id=task)
    assert page(154, True)[1] == [active]
    job(155, 2, second, run_id=task)
    job(156, 2, run_id=task)
    assert page(157, True)[1] == [dict(active, working=False, end=T + 156)]
    page(166, True)
    task = str(uuid.uuid4())
    job(170, 0, run_id=task)
    page(171, True)
    job(216, 1, run_id=task)
    page(217, True)
    job(218, 2, run_id=task)
    page(219, True)
    state, _ = request(220, "unbind", "paused", record=True)
    assert state == (source, [])
    job(221, 0, second, run_id=task)
    assert not page(230, True)[1]
    subprocess.run(["node",str(ROOT/"tools/test_control.mjs"),source],
                   input=json.dumps(story).encode(),check=True,timeout=10)
    request(232, "bind", "here", second)
    job(233, 0, second, run_id=str(uuid.uuid4()))
    assert len(page(234)[1]) == 1
    assert ask("stop "+source) == "stopped"
    assert not page(235)[1]
    assert ask("open "+source) == "ready"
    assert query(236, old[1], "unconfirmed") == ("", [])
    request(237, "status", "all")
    job(238, 0)
    job(238, 0, second)
    assert len(page(239)[1]) == 2
    assert ask("stop") == "stopped"
    assert page(240) == ("", [])
    assert not list((home/"Library/Caches").glob("*.answer.*"))
    print("OK",source,"quiet and resume, clear queued alert, rebind, stop/reopen, ordinary and stop all")

    assert ask("restart") == "empty"
    assert ask("remember "+source) == "ready"
    assert ask("once "+other) == "ready"
    job(241, 0)
    job(241, 0, second)
    job(241, 0, key=other)
    assert page(242) == ("", [])
    request(243, "status", "paused")
    request(244, "all", "restricted")
    assert page(245) == ("", [])
    _, pair = request(246, "bind", "here")
    job(247, 0)
    job(248, 0, second)
    chosen, = page(249)[1]
    assert chosen["start"] == T + 247
    request(250, "all", "restricted")
    assert page(251)[1] == [chosen]
    assert ask("restart") == source
    assert query(252, pair[1], "unconfirmed") == ("", [])
    job(253, 0)
    job(253, 0, second)
    assert page(254) == ("", [])
    request(255, "status", "paused")
    request(256, "bind", "here", second)
    job(257, 0)
    job(258, 0, second)
    chosen, = page(259)[1]
    assert chosen["start"] == T + 258
    request(260, "bind", "elsewhere")
    request(261, "unbind", "paused", second)
    assert page(262) == ("", [])
    assert ask("stop "+source) == "stopped"
    assert ask("restart") == "empty"
    assert ask("once "+source) == "ready"
    request(263, "all", "restricted")
    assert ask("restart") == "empty"
    assert ask("remember "+source) == "ready"
    assert ask("remember "+other) == "ready"
    assert ask("stop "+source) == "stopped"
    assert ask("restart") == other
    assert ask("stop") == "stopped"
    assert ask("restart") == "empty"
    assert not list((home/"Library/Caches").glob("*.answer.*"))
    print("OK", source, "installed skill, request-only, no widening, restart, reject old ticket, switch, forget")


def test():
    if not __debug__ or len(sys.argv) < 3 or sys.argv[1] not in ("swift", "cs"):
        raise SystemExit("test_control.py swift|cs <fixture command>")
    with tempfile.TemporaryDirectory(dir="build") as folder:
        home = Path(folder).resolve() / "Pairing Project"
        (home/"Library/Caches").mkdir(parents=True)
        prefix = "Local\\HachiPet.test."+uuid.uuid4().hex
        deploy = [sys.executable, "-I", "-S", "-B", str(ROOT/"tools/setup.py"),
                  "--project", str(home), *SOURCES]
        token = subprocess.check_output(deploy).decode().split()[-1]
        subprocess.check_output([*deploy, "--apply", token, "--backup", str(home.parent/"backup")])
        subprocess.check_output([*deploy, "--check"])
        locations = {"codex": ".codex/hooks.json", "ant": ".agents/hooks.json",
                     "claude": ".claude/settings.local.json"}
        with subprocess.Popen([*sys.argv[2:],str(home),prefix],stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE,text=True,encoding="utf-8") as proc:
            try:
                for source in SOURCES:
                    space = ".claude" if source == "claude" else ".agents"
                    hook = home/space/"skills"/("hachipet-"+source)/"scripts/hachipet_hook.py"
                    output = (home/locations[source]).read_text(encoding="utf-8")
                    config = json.loads(output)["hachipet" if source == "ant" else "hooks"]
                    exercise(home, proc, sys.argv[1], prefix, source, hook, config)
            finally:
                proc.stdin.close()
                assert proc.wait(timeout=5) == 0


if __name__ == "__main__":
    if sys.argv[1:2] == ["_fixture"]:
        sys.exit(fixture())
    def diagnostic(kind, error, trace):
        line = 0
        while trace:
            if trace.tb_frame.f_code.co_filename == __file__:
                line = trace.tb_lineno
            trace = trace.tb_next
        print("FAIL pairing fixture line", line, file=sys.stderr)
    sys.excepthook = diagnostic
    test()
