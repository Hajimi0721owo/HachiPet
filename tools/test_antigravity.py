"""Drive the Swift or C# headless fixture with the same synthetic hook payloads."""
from datetime import datetime
import io
import json
import mmap
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import uuid

import antigravity as hook


class Unread:
    def read(self, size):
        raise AssertionError("stdin read without an active observer")


def test(home, command, swift):
    pipe = home / "Library/Caches/local.hachipet.ant-v3"
    pipe.parent.mkdir(parents=True)
    name = "Local\\HachiPet.test." + uuid.uuid4().hex
    root, child, other = [str(uuid.uuid4()) for _ in range(3)]
    now = time.time_ns() // 1000
    claude = home / ".claude/projects/synthetic"
    codex = home / ".codex/sessions" / datetime.now().strftime("%Y/%m/%d")
    for directory, record in [
        (claude, {"type": "user", "message": {"content": "synthetic-canary"}}),
        (codex, {"type": "event_msg", "payload": {"type": "task_started"}})
    ]:
        directory.mkdir(parents=True)
        (directory / (root + ".jsonl")).write_text(json.dumps(record, separators=(",", ":")) + "\n")

    def send_raw(stream, when, stop=False):
        if swift:
            try:
                hook.send_fifo(pipe, stream, when, stop)
            except (FileNotFoundError, BrokenPipeError):
                assert isinstance(stream, Unread)
        elif sys.platform == "win32":
            hook.windows_event(stream, when, stop, name)
        elif (home / "buffer").exists():
            with (home / "buffer").open("r+b") as file, mmap.mmap(file.fileno(), 0) as view:
                salt = view[:16]
                if salt != bytes(16):
                    frame = hook.read_event(stream, salt, when, stop)
                    if frame:
                        hook.enqueue(view, salt, frame)

    def event(kind="PreInvocation", age=0, current=root, parent=root, **fields):
        data = dict(hookEventName=kind, conversationId=current, rootConversationId=parent,
                    lastUserInput="synthetic-canary", transcriptPath=str(home / "never-read"),
                    cwd=str(home), **fields)
        when = now - int(age * 1_000_000)
        send_raw(io.BytesIO(json.dumps(data).encode()), when, kind == "Stop")

    def ask(command):
        proc.stdin.write(command + "\n")
        proc.stdin.flush()
        return proc.stdout.readline().strip()

    def page():
        result = ask("page")
        assert not any(secret in result for secret in [root, child, other, str(home), "synthetic-canary"])
        agents = json.loads(result)
        assert {"Claude Code", "Codex"} <= {item["who"] for item in agents}
        assert len({item["id"] for item in agents}) == len(agents)
        for item in agents:
            assert set(item) == {"id", "who", "working", "start"}
            assert uuid.UUID(item["id"]).version == 4
            assert type(item["working"]) is bool or (item["who"] == "Antigravity" and item["working"] is None)
        return [item for item in agents if item["who"] == "Antigravity"]

    send_raw(Unread(), now)
    with subprocess.Popen([*command, str(home), name], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          text=True, encoding="utf-8") as proc:
        assert ask("page") == "[]"
        if swift:
            pipe.write_bytes(b"keep")
            assert ask("open") == "unavailable" and pipe.read_bytes() == b"keep"
            pipe.unlink()
            pipe.symlink_to(home / "link-target")
            assert ask("open") == "unavailable" and pipe.is_symlink()
            pipe.unlink()
        assert ask("open") == "ready"
        if swift:
            assert ask("open") == "unavailable"
            assert pipe.stat().st_mode & 0o777 == 0o600
        print("OK 仅授权后接收，隔离目录或独立命名对象")

        event("SessionStart")
        event("PostInvocation")
        event("Stop", fullyIdle=True)
        event(current=child)
        event(age=700)
        event(age=-100)
        assert page() == []
        event(age=200)
        first, = page()
        assert first["working"] is None and first["start"] == now / 1_000_000 - 200
        event(age=175)
        event("PostInvocation", age=150)
        event("Stop", age=145, current=child, fullyIdle=True)
        event("Stop", age=140, fullyIdle=False, terminationReason="NO_TOOL_CALL")
        event("Stop", age=130, fullyIdle="true")
        event("Stop", age=128)
        event("Stop", age=199, fullyIdle=True)
        assert page() == [first]
        print("OK 开工、续时、子任务、后台未完、乱序、无效状态、私密字段")

        event(age=120, current=other, parent=other)
        together = page()
        assert len(together) == 2 and first in together
        second, = [item for item in together if item["id"] != first["id"]]
        event("Stop", age=90, terminationReason="USER_CANCELED", fullyIdle=True)
        event("Stop", age=89, terminationReason="USER_CANCELED", fullyIdle=True)
        event(age=80)
        batch = page()
        assert len(batch) == 2 and first["id"] not in {item["id"] for item in batch} and second in batch
        restarted, = [item for item in batch if item["start"] == now / 1_000_000 - 80]
        assert restarted["working"] is None and restarted["id"] != first["id"]
        assert len(page()) == 2
        event("Stop", age=30, fullyIdle=True, terminationReason="NO_TOOL_CALL")
        event("Stop", age=40, current=other, parent=other, fullyIdle=True,
              terminationReason="ERROR", error="synthetic-canary")
        ended = page()
        assert ended == [dict(restarted, working=False)]
        assert page() == []
        print("OK 并行独立、取消、重复停止、同一轮扫描内重开、正常结束和出错")

        for reason in ("USER_CANCELED", "ERROR", "MAX_INVOCATIONS", "FUTURE_REASON", None):
            event(age=300)
            assert len(page()) == 1
            event("Stop", fullyIdle=True, terminationReason=reason)
            assert page() == []
        print("OK 长任务取消、错误、限额、未知或缺失原因均不发成功信号")

        for duration in (44.5, 45, 45.5, 300):
            event(age=duration + 2)
            started, = page()
            event("Stop", age=2, fullyIdle=True, terminationReason="NO_TOOL_CALL")
            assert page() == ([dict(started, working=False)] if duration >= 45 else [])
        print("OK 按事件时刻判定 44.5 / 45 / 45.5 秒，正常长任务只收工一次")
        now = time.time_ns() // 1000
        event(age=500, invocationNum=0)
        quiet, = page()
        assert quiet["working"] is None
        event(age=11, invocationNum=1)
        assert page() == [dict(quiet, working=True)]
        event("Stop", fullyIdle=True, terminationReason="NO_TOOL_CALL")
        assert page() == [dict(quiet, working=False)]
        assert page() == []
        print("OK 无进程可核对时，长时间无事件仅暂停展示，后续调用恢复原编号与计时")

        event(age=50, invocationNum=0)
        event(age=6, invocationNum=1)
        stale, = page()
        assert stale["working"] is None
        event(age=4, current=other, parent=other, invocationNum=0)
        sibling, = [item for item in page() if item["id"] != stale["id"]]
        assert sibling["working"]
        event(age=2, invocationNum=0)
        event(age=2, invocationNum=0)
        event(age=3, invocationNum=0)
        resumed = page()
        assert len(resumed) == 2 and sibling in resumed
        current, = [item for item in resumed if item != sibling]
        assert current["id"] != stale["id"] and current["working"]
        assert current["start"] == now / 1_000_000 - 2
        event("Stop", fullyIdle=True, terminationReason="NO_TOOL_CALL")
        assert page() == [sibling]
        event("Stop", current=other, parent=other, fullyIdle=True, terminationReason="USER_CANCELED")
        assert page() == []
        print("OK 旧事件不跨起身线，缺 Stop 后同会话新轮独立计时，乱序、重复和并行")

        if swift or sys.platform == "win32":
            identify = hook.mac_owner if swift else hook.windows_owner
            original = hook.launcher
            # Isolated, idle process in place of the CLI. No real client, no user settings.
            with subprocess.Popen([sys.executable, "-I", "-S", "-c", "input()"],
                                  stdin=subprocess.PIPE) as child_process:
                try:
                    pid, birth = identify(child_process.pid, expected=None)
                    assert pid == child_process.pid and birth > 0
                    assert identify(child_process.pid) == (0, 0)
                    hook.launcher = lambda: (pid, birth)
                    event(age=500, invocationNum=0)
                    alive, = page()
                    assert alive["working"]
                    hook.launcher = lambda: (pid, birth + 1)
                    event(age=100, current=other, parent=other)
                    assert page() == [alive]
                    hook.launcher = lambda: (0, 0)
                    event(age=200, current=other, parent=other)
                    pair = page()
                    assert len(pair) == 2 and alive in pair
                    remaining, = [item for item in pair if item != alive]
                    child_process.communicate(b"done\n", timeout=5)
                    assert page() == [remaining]
                    hook.launcher = lambda: (pid, birth)
                    event(age=49)
                    assert page() == [remaining]
                    event("Stop", current=other, parent=other, fullyIdle=True, terminationReason="NO_TOOL_CALL")
                    assert page() == [dict(remaining, working=False)]
                finally:
                    hook.launcher = original
                    if child_process.poll() is None:
                        child_process.terminate()
            print("OK 500 秒长任务、创建时间不符、退出丢 Stop、延迟开工不复活、并行任务不受影响")

        if sys.platform == "win32":
            shell = Path(os.environ["SystemRoot"]) / "System32/cmd.exe"
            with subprocess.Popen([shell, "/d", "/q", "/k"], stdin=subprocess.PIPE,
                                  stdout=subprocess.DEVNULL) as wrapper:
                try:
                    pid, birth = hook.windows_owner(wrapper.pid, Path(sys.executable).name.lower())
                    assert pid == os.getpid() and birth > 0
                finally:
                    wrapper.communicate(b"exit\r\n", timeout=5)
            print("OK 通过 cmd.exe 识别调用它的测试进程")

        event()
        assert ask("stop") == "stopped"
        send_raw(Unread(), now)
        if swift:
            assert not pipe.exists()
        assert ask("open") == "ready" and page() == []
        event()
        assert page()[0]["id"] != first["id"]
        assert ask("expire") == "0" and page() == []
        print("OK 与 Claude/Codex 同时出现且编号独立，超时静默移除")
        assert ask("stop") == "stopped"
        proc.stdin.close()
        assert proc.wait(timeout=5) == 0
        print("OK 停用丢弃未取事件，重开无旧状态，编号重置")


def malformed():
    for raw in [b"{", b'{"a":1,"a":2}', b"[]", b"{}", b"x" * 1_048_577, b"\xff"]:
        try:
            assert hook.read_event(io.BytesIO(raw), bytes(16), 1, False) is None
        except (ValueError, KeyError):
            pass
    shared = bytearray(20 + 256 * 80)
    hook.enqueue(shared, b"x" * 16, b"y" * 80)
    assert not any(shared)
    print("OK 损坏、重复字段、超大输入、观察轮次不匹配")


if __name__ == "__main__":
    if not __debug__ or len(sys.argv) < 3 or sys.argv[1] not in ("swift", "cs"):
        raise SystemExit("test_antigravity.py swift|cs <driver command...>")
    malformed()
    with tempfile.TemporaryDirectory(dir="build") as folder:
        test(Path(folder).resolve(), sys.argv[2:], sys.argv[1] == "swift")
