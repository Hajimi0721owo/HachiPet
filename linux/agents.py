# -*- coding: utf-8 -*-
"""Linux Hooks 3 receiver / pairing scope.

Mirrors mac/agents.swift, mac/hooks.swift and mac/scope.swift. The transport is
a private FIFO under ~/.cache/hachipet, matching tools/hachipet_hook.py.
No chat log, network, or raw session id is touched; only 145-byte anonymous
frames reach the page.
"""
from __future__ import annotations

import errno
import hashlib
import json
import os
import stat
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

SOURCES = ("codex", "claude", "ant", "dsh")
HEADER = 20
FRAME = 145
LIMIT = 256
ZERO = "0" * 32


def title(source: str) -> str:
    return {"codex": "Codex", "claude": "Claude Code", "ant": "Antigravity",
            "dsh": "DeepSeek Harness"}[source]


def fifo_path(source: str) -> str:
    base = os.environ.get("XDG_CACHE_HOME")
    if not base:
        try:
            from pwd import getpwuid
            home = getpwuid(os.getuid()).pw_dir
        except (ImportError, OSError):
            home = os.path.expanduser("~")
        base = os.path.join(home, ".cache")
    return os.path.join(base, "hachipet", "local.hachipet.hooks3." + source)


def _salt(info: os.stat_result) -> bytes:
    # macOS has a stable birthtime. Linux has none, and a FIFO's ctime/mtime
    # change on every write, so use device+inode (stable for the FIFO's life).
    birth = getattr(info, "st_birthtime", None)
    if birth is not None:
        return f"{info.st_ino}:{int(birth)}".encode()
    return f"{info.st_dev}:{info.st_ino}".encode()


class Consent:
    ONCE = "once"
    REMEMBER = "remember"
    ALL = "all"


@dataclass
class AgentRun:
    id: str
    who: str
    start: float
    working: Optional[bool] = True
    uncertain: bool = False
    end: Optional[float] = None

    def page(self) -> dict[str, Any]:
        row: dict[str, Any] = {
            "id": self.id, "who": self.who, "start": self.start,
            "working": None if self.uncertain else self.working,
        }
        if self.end is not None:
            row["end"] = self.end
        return row


class SessionScope:
    """One source's in-memory scope. Keys are receiver-salted tags."""
    def __init__(self, request_only: bool, call_window: float = 90.0,
                 allow_delayed_p: bool = False):
        self.request_only = request_only
        self.call_window = call_window
        self.allow_delayed_p = allow_delayed_p
        self.selected: Optional[str] = ZERO if request_only else None
        self.since = 0.0
        self.calls: dict[str, dict[str, Any]] = {}
        self.intents: dict[str, dict[str, Any]] = {}
        self.replies: dict[str, dict[str, Any]] = {}
        self.consumed: dict[str, float] = {}

    def expire(self, now: float) -> None:
        self.calls = {k: v for k, v in self.calls.items() if now - v["time"] < self.call_window}
        self.intents = {k: v for k, v in self.intents.items() if now - v["time"] < 15}
        self.replies = {k: v for k, v in self.replies.items() if now - v["time"] < 60}
        self.consumed = {k: v for k, v in self.consumed.items() if now - v < 90}

    def allows(self, scope: str, time_: float) -> bool:
        return scope != ZERO and time_ >= self.since and (
            self.selected is None or self.selected == scope)

    def ended(self, turn: str) -> None:
        self.calls = {k: v for k, v in self.calls.items() if v["extra"] != turn}

    def status(self, scope: str) -> str:
        if self.selected is None:
            return "all"
        if self.selected == ZERO:
            return "paused"
        return "here" if self.selected == scope else "elsewhere"

    @staticmethod
    def _answer(text: str, path: str) -> None:
        try:
            fd = os.open(path, os.O_WRONLY | os.O_NONBLOCK | os.O_NOFOLLOW)
        except OSError:
            return
        try:
            info = os.fstat(fd)
            if not (stat.S_ISFIFO(info.st_mode) and info.st_uid == os.getuid()
                    and info.st_mode & 0o077 == 0 and info.st_nlink == 1):
                return
            os.write(fd, text.encode("utf-8")[:16])
        except OSError:
            pass
        finally:
            os.close(fd)

    def control(self, action: str, key: str, scope: str, extra: str, verb: str,
                time_: float, now: float, path: str) -> bool:
        if now - time_ >= 15:
            return False
        if action == "?":
            reply = (self.replies.get(key) or {}).get("extra", "unconfirmed")
            self._answer(reply, path + ".answer." + extra)
            return False
        if time_ < self.since and not (
                self.allow_delayed_p and action == "P" and self.selected == ZERO
                and self.intents and verb in ("b", "!")):
            return False
        record = {"verb": verb, "scope": scope, "extra": extra, "time": time_}
        if action == "P":
            if scope != ZERO and len(self.calls) < 64 and key not in self.calls:
                self.calls[key] = record
            return False
        if action == "I":
            if key in self.consumed or key in self.intents or len(self.intents) >= 32:
                return False
            self.intents[key] = record
            if self.selected is None and verb in ("b", "!"):
                self.selected = ZERO
                self.since = time_
                self.replies.clear()
                self.intents = {key: record}
                self.calls = {k: v for k, v in self.calls.items() if v["verb"] == "b"}
                return True
            return False
        if action == "C":
            start = self.calls.get(key)
            request = self.intents.get(extra)
            if not (start and request and start["scope"] == scope
                    and start["verb"] == verb and request["verb"] == verb
                    and start["time"] <= request["time"] <= time_
                    and request["scope"] in (ZERO, scope)
                    and extra not in self.consumed and len(self.consumed) < 256):
                return False
            self.calls.pop(key, None)
            self.intents.pop(extra, None)
            self.consumed[extra] = now
            previous = self.selected
            if self.status(scope) != "elsewhere":
                if verb == "b":
                    self.selected = scope
                elif verb == "u":
                    self.selected = ZERO
                elif verb == "a":
                    if self.request_only:
                        self.replies[extra] = {"verb": verb, "scope": scope,
                                               "extra": "restricted", "time": now}
                        return False
                    self.selected = None
                elif verb != "q":
                    return False
            changed = previous != self.selected
            if changed:
                self.since = time_
                self.calls.clear()
                self.intents.clear()
                self.replies.clear()
            self.replies[extra] = {"verb": verb, "scope": scope,
                                   "extra": self.status(scope), "time": now}
            return changed
        return False


class HookInput:
    def __init__(self, source: str, request_only: bool):
        self.source = source
        self.selection = SessionScope(
            request_only=request_only,
            call_window=900.0 if source == "dsh" else 90.0,
            allow_delayed_p=source == "dsh")
        self.revoked = False
        self.finished: dict[str, float] = {}
        self.turns: dict[str, dict[str, Any]] = {}
        self.fragment = bytearray()
        folder = Path(fifo_path(source)).parent
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        try:
            os.chmod(folder, 0o700)
        except OSError:
            pass
        self.path = str(folder / ("local.hachipet.hooks3." + source))
        if os.path.lexists(self.path):
            if not self._private(os.lstat(self.path)):
                raise OSError("existing path is not a private FIFO")
            try:
                probe = os.open(self.path, os.O_WRONLY | os.O_NONBLOCK | os.O_NOFOLLOW)
            except OSError as exc:
                if exc.errno != errno.ENXIO:
                    raise
                os.unlink(self.path)
            else:
                os.close(probe)
                raise OSError("FIFO already has a reader")
        os.mkfifo(self.path, 0o600)
        self.fd = os.open(self.path, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW)
        info = os.fstat(self.fd)
        if not self._private(info):
            os.close(self.fd)
            os.unlink(self.path)
            raise OSError("FIFO is not private")
        self.inode = info.st_ino
        self.salt = _salt(info)

    @staticmethod
    def _private(info: os.stat_result) -> bool:
        return (stat.S_ISFIFO(info.st_mode) and info.st_uid == os.getuid()
                and info.st_mode & 0o077 == 0 and info.st_nlink == 1)

    def close(self) -> None:
        try:
            info = os.lstat(self.path)
            if info.st_ino == self.inode and self._private(info):
                os.unlink(self.path)
        except OSError:
            pass
        try:
            os.close(self.fd)
        except Exception:
            pass
        self.turns.clear()
        self.finished.clear()
        self.fragment.clear()

    def scan(self, now: float, quiet: float = 660.0) -> list[AgentRun]:
        if self.fd < 0:
            return []
        self.revoked = False
        self.selection.expire(now)
        self.finished = {k: v for k, v in self.finished.items() if now - v < quiet}
        for key, turn in list(self.turns.items()):
            if now - turn["seen"] >= quiet or turn["seen"] > now + 2:
                self._retire(key, now)
        output: list[AgentRun] = []
        buffer = bytearray()
        for _ in range(4):
            try:
                chunk = os.read(self.fd, 16384)
            except OSError:
                break
            if not chunk:
                break
            buffer += chunk
            if len(buffer) > 262144:
                buffer = buffer[-145:]
        for byte in buffer:
            if byte == 10:
                if len(self.fragment) == 144:
                    self._accept(bytes(self.fragment), now, quiet, output)
                self.fragment.clear()
            elif len(self.fragment) < 145:
                self.fragment.append(byte)
        for key, turn in list(self.turns.items()):
            if self._exited(turn):
                self._retire(key, now)
        for turn in self.turns.values():
            run = turn["run"]
            crossed = now - turn["start"] >= 45 and turn["seen"] - turn["start"] < 45
            uncertain = int(turn.get("pid") or 0) == 0 and (
                now - turn["seen"] >= 12 or crossed)
            output.append(AgentRun(id=run.id, who=run.who, start=run.start,
                                   working=True, uncertain=uncertain))
        return output

    @staticmethod
    def _exited(turn: dict[str, Any]) -> bool:
        pid = int(turn.get("pid") or 0)
        if pid <= 1:
            return False
        return not os.path.exists(f"/proc/{pid}")

    def _retire(self, key: str, at: float) -> None:
        self.turns.pop(key, None)
        if len(self.finished) >= 512:
            oldest = min(self.finished.items(), key=lambda kv: kv[1])[0]
            self.finished.pop(oldest, None)
        self.finished[key] = at

    def _accept(self, frame: bytes, now: float, quiet: float,
                output: list[AgentRun]) -> None:
        if len(frame) != 144:
            return
        action = chr(frame[0])
        try:
            token = frame[1:33].decode("ascii")
            micros = frame[33:49].decode("ascii")
            pid_s = frame[49:59].decode("ascii")
            birth_s = frame[59:79].decode("ascii")
            scope = frame[79:111].decode("ascii")
            extra = frame[111:143].decode("ascii")
            verb = chr(frame[143])
            value = float(micros)
            pid = int(pid_s)
            birth = int(birth_s)
        except (UnicodeDecodeError, ValueError):
            return
        if not (all(c in "0123456789abcdef" for c in token)
                and all(c in "0123456789abcdef" for c in scope + extra)
                and all(c.isdigit() for c in micros + pid_s + birth_s)
                and ((pid == 0 and birth == 0) or (pid > 1 and birth > 0))):
            return
        time_ = value / 1_000_000.0
        if time_ > now + 2 or now - time_ >= quiet:
            return
        key = token
        if action in "PIC?":
            if pid != 0:
                return
            if self.selection.control(action, key, scope, extra, verb,
                                      time_, now, self.path):
                self.revoked = True
                self.turns.clear()
                output.clear()
            return
        if action in "SX":
            self.selection.ended(key)
        if not (verb == "-" and self.selection.allows(scope, time_)):
            return
        if self.source != "ant" and pid != 0:
            return
        if action == "R" and self.source == "ant":
            prior = self.turns.get(key)
            if prior and (time_ <= prior["seen"] or time_ - prior["start"] < 1):
                return
            if key in self.finished and time_ <= self.finished[key]:
                return
            self.finished.pop(key, None)
            self.turns.pop(key, None)
        elif action == "B" and self.source != "ant":
            if key in self.turns or key in self.finished:
                return
        elif key in self.turns:
            turn = self.turns[key]
            if time_ < turn["seen"]:
                return
            if action == "H":
                turn["seen"] = time_
                return
            if action in "SX":
                self._retire(key, time_)
                if action == "S" and time_ - turn["start"] >= 45 and now - time_ <= 120:
                    output.append(AgentRun(id=turn["run"].id, who=self.who,
                                           start=turn["start"], working=False,
                                           end=time_))
            return
        else:
            if action in "SX":
                self._retire(key, time_)
            return
        if len(self.turns) >= 256:
            return
        run = AgentRun(id=uuid.uuid4().hex, who=self.who, start=time_, working=True)
        self.turns[key] = {"run": run, "start": time_, "seen": time_,
                           "pid": pid, "birth": birth}
        return

    @property
    def who(self) -> str:
        return title(self.source)

    def snapshot(self, now: float, quiet: float = 660.0) -> list[dict[str, Any]]:
        """Run.scan and convert; used by AgentWatch."""
        return [r.page() for r in self.scan(now, quiet)]


class RequestMemory:
    """Persist only request-only grants (onDemand3.<source>), nothing else."""
    def __init__(self, path: Optional[str] = None):
        base = os.environ.get("XDG_CONFIG_HOME") or os.path.join(os.path.expanduser("~"), ".config")
        self.path = path or os.path.join(base, "hachipet", "preferences.json")

    def _read(self) -> dict[str, Any]:
        try:
            with open(self.path, encoding="utf-8") as f:
                data = json.load(f)
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def contains(self, source: str) -> bool:
        return self._read().get("onDemand3." + source) is True

    def change(self, source: str, value: bool) -> bool:
        data = self._read()
        key = "onDemand3." + source
        if value:
            data[key] = True
        else:
            data.pop(key, None)
        try:
            folder = Path(self.path).parent
            folder.mkdir(mode=0o700, parents=True, exist_ok=True)
            tmp = self.path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False)
            os.chmod(tmp, 0o600)
            os.replace(tmp, self.path)
            return self.contains(source) == value
        except OSError:
            return False


class AgentWatch:
    def __init__(self, memory: Optional[RequestMemory] = None):
        self.memory = memory
        self.inputs: dict[str, HookInput] = {}
        self.remembered: set[str] = set()
        if memory:
            for source in SOURCES:
                if memory.contains(source):
                    self.remembered.add(source)
                    try:
                        self.inputs[source] = HookInput(source, request_only=True)
                    except OSError:
                        pass

    @property
    def empty(self) -> bool:
        return not self.inputs

    @property
    def any_remembered(self) -> bool:
        return bool(self.remembered)

    def enabled(self, source: str) -> bool:
        return source in self.inputs

    def start(self, source: str, consent: str) -> bool:
        if self.enabled(source) or source in self.remembered:
            return False
        try:
            inp = HookInput(source, request_only=consent != Consent.ALL)
        except OSError:
            return False
        if consent == Consent.REMEMBER:
            if not self.memory or not self.memory.change(source, True):
                inp.close()
                return False
            self.remembered.add(source)
        self.inputs[source] = inp
        return True

    def stop(self, source: Optional[str] = None) -> bool:
        ok = True
        for src in SOURCES:
            if source is not None and source != src:
                continue
            inp = self.inputs.pop(src, None)
            if inp:
                inp.close()
            if src in self.remembered:
                if self.memory and self.memory.change(src, False):
                    self.remembered.discard(src)
                else:
                    ok = False
        return ok

    def shutdown(self) -> None:
        for inp in self.inputs.values():
            inp.close()
        self.inputs.clear()

    def page_state(self, now: Optional[float] = None) -> tuple[str, list[str]]:
        rows: list[dict[str, Any]] = []
        revoked: list[str] = []
        now = time.time() if now is None else now
        for source, inp in self.inputs.items():
            rows.extend(r.page() for r in inp.scan(now))
            if inp.revoked:
                revoked.append(source)
        return json.dumps(rows, ensure_ascii=False), revoked
