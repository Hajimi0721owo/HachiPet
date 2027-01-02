"""HachiPet Hooks 3. Python 3.9+, run with -I -S -B.
No configuration, transcript, network or log access. Only consume bounded
stdin after finding the chosen source's receiver. Never emit model context.
"""
import hashlib
import json
import os
import re
import stat
import sys
import time
import uuid


# Only follow the hook's own immediate launcher(s). No process list, arguments or environment.
# A birth stamp guards against PID reuse. It can retract a task, never start or extend it.
def mac_owner(pid=None, expected=b"agy"):
    import ctypes as c

    class Info(c.Structure):
        _fields_ = [
            ("flags", c.c_uint32 * 3), ("pid", c.c_uint32), ("parent", c.c_uint32),
            ("uid", c.c_uint32), ("ids", c.c_uint32 * 6), ("comm", c.c_char * 16),
            ("name", c.c_char * 32), ("misc", c.c_uint32 * 6),
            ("seconds", c.c_uint64), ("micros", c.c_uint64)
        ]

    query = c.CDLL("/usr/lib/libproc.dylib").proc_pidinfo
    query.argtypes = (c.c_int, c.c_int, c.c_uint64, c.c_void_p, c.c_int)
    if pid is None:
        pid = os.getppid()
    info = Info()
    for _ in range(3):
        if pid <= 1 or query(pid, 3, 0, c.byref(info), c.sizeof(info)) != c.sizeof(info):
            break
        if info.uid != os.getuid() or info.pid != pid:
            break
        if expected is None or info.comm == expected:
            return pid, info.seconds * 1_000_000 + info.micros
        if info.comm not in (b"sh", b"bash", b"zsh"):
            break
        pid = info.parent
    return 0, 0


def windows_owner(pid=None, expected="agy.exe"):
    import ctypes as c
    from ctypes import wintypes as w

    kernel = c.WinDLL("kernel32")
    kernel.OpenProcess.argtypes = (w.DWORD, w.BOOL, w.DWORD)
    kernel.OpenProcess.restype = w.HANDLE
    kernel.CloseHandle.argtypes = (w.HANDLE,)
    kernel.QueryFullProcessImageNameW.argtypes = (w.HANDLE, w.DWORD, w.LPWSTR, c.POINTER(w.DWORD))
    kernel.GetProcessTimes.argtypes = (w.HANDLE,) + (c.POINTER(c.c_uint64),) * 4
    query = c.WinDLL("ntdll").NtQueryInformationProcess
    query.argtypes = (w.HANDLE, w.ULONG, c.c_void_p, w.ULONG, c.POINTER(w.ULONG))
    query.restype = w.LONG
    if pid is None:
        pid = os.getppid()
    for _ in range(3):
        handle = kernel.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not handle:
            break
        try:
            size = w.DWORD(32768)
            image = c.create_unicode_buffer(size.value)
            if not kernel.QueryFullProcessImageNameW(handle, 0, image, c.byref(size)):
                break
            name = os.path.basename(image.value).lower()
            if expected is None or name == expected:
                created, exited, system, user = [c.c_uint64() for _ in range(4)]
                if kernel.GetProcessTimes(handle, created, exited, system, user):
                    return pid, created.value
                break
            if name != "cmd.exe":
                break
            # PROCESS_BASIC_INFORMATION on x64. Query the parent of cmd.exe only.
            basic = (c.c_size_t * 6)()
            length = w.ULONG()
            if query(handle, 0, basic, c.sizeof(basic), c.byref(length)) != 0:
                break
            if length.value != c.sizeof(basic) or basic[4] != pid:
                break
            pid = basic[5]
        finally:
            kernel.CloseHandle(handle)
    return 0, 0


def linux_owner(pid=None, expected=b"agy"):
    if pid is None:
        pid = os.getppid()
    for _ in range(3):
        if pid <= 1:
            break
        try:
            with open(f"/proc/{pid}/comm", "rb") as f:
                comm = f.read(16).strip()
            with open(f"/proc/{pid}/stat", "rb") as f:
                raw = f.read()
            if os.stat(f"/proc/{pid}").st_uid != os.getuid():
                break
            end = raw.rfind(b")")
            fields = raw[end + 2:].split()
            ppid = int(fields[1])
            start = int(fields[19])
        except (OSError, ValueError, IndexError):
            break
        if expected is None or comm == expected:
            return pid, start
        if comm not in (b"sh", b"bash", b"zsh"):
            break
        pid = ppid
    return 0, 0


def launcher():
    try:
        if sys.platform == "darwin":
            return mac_owner()
        if sys.platform == "win32":
            return windows_owner()
        if sys.platform.startswith("linux"):
            return linux_owner()
    except (OSError, AttributeError):
        pass
    return 0, 0


def unique_fields(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError
        result[key] = value
    return result


def ant_signal(event, stop, root):
    kind = event["hookEventName"]
    if stop and kind == "Stop" and type(event.get("fullyIdle")) is bool:
        if event.get("terminationReason") != "NO_TOOL_CALL" or event.get("error"):
            action = "X"
        else:
            action = "S" if event["fullyIdle"] else "H"
    elif not stop and kind in ("PreInvocation", "PostInvocation"):
        # Never start from a child, a later invocation or a missing sequence.
        first = event.get("invocationNum")
        opening = kind == "PreInvocation" and type(first) is int and first == 0
        action = "R" if opening else "H"
    else:
        return None
    return action, root.bytes


def dsh_signal(event):
    """Map the DSH bridge's compact session/event payload to a Hooks 3 action.

    DSH is a plugin host, not a command-hook client. Its bridge plugin sends
    only the session id, turn number, event type and terminal reason: never
    messages, tool arguments or paths. `turn/start` opens the turn; step and
    tool activity keep it alive; only a completed `turn/end` reports success.
    """
    session = event.get("session_id")
    turn = event.get("turn")
    if not valid_id(session) or type(turn) is not int or turn < 0:
        return None
    if event.get("subagent") is True:
        return None
    kind = event.get("hook_event_name")
    if kind == "turn/start":
        action = "B"
    elif kind in ("step/start", "step/end", "tool/call", "tool/result"):
        action = "H"
    elif kind == "turn/end":
        action = "S" if event.get("reason") == "completed" else "X"
    else:
        return None
    return action, (session + "\0" + str(turn)).encode("utf-8")


def dsh_control_event(event, salt, timestamp, source, scope, turn):
    """Pairing receipts for DSH shell tool calls.

    The DSH bridge includes the shell command and its result only for calls
    that mention hachipet_hook.py. A P frame records the call before it runs;
    the command's own I frame carries the request; a later C frame with the
    fresh ticket and this same call confirms it.
    """
    kind = event.get("hook_event_name")
    call_id = event.get("call_id")
    if kind not in ("tool/call", "tool/result") or not valid_id(call_id):
        return None
    if event.get("tool_name") not in ("pwsh", "bash", "sh"):
        return None
    verb = command_verb(event.get("command"), source, event.get("cwd"))
    if not verb:
        return None
    call = tag(salt, b"call", turn + b"\0" + call_id.encode())
    stamp = timestamp
    millis = event.get("event_time_ms")
    if isinstance(millis, (int, float)) and not isinstance(millis, bool) and millis > 0:
        stamp = int(millis * 1000)
    if kind == "tool/call":
        return pack("P", call, stamp, scope, tag(salt, b"turn", turn), verb)
    if event.get("is_error") is True or not isinstance(event.get("result_text"), str):
        return None
    ticket = receipt(event.get("result_text"))
    if not ticket:
        return None
    return pack("C", call, stamp, scope, tag(salt, b"receipt", ticket.encode()), verb=verb)


def turn_signal(event, source):
    # Never fall back to session alone. A late interrupt may concern another turn.
    session = event["session_id"]
    turn = event["turn_id" if source == "codex" else "prompt_id"]
    if not valid_id(turn) or not valid_id(session):
        return None
    if event.get("agent_id") or event.get("parent_agent_id"):
        return None
    kind = event["hook_event_name"]
    if kind == "UserPromptSubmit":
        action = "B"
    elif kind in ("PreToolUse", "PostToolUse"):
        action = "H"
    elif kind in ("Interrupt", "StopFailure"):
        action = "X"
    elif kind == "Stop":
        # Stop is a response boundary, never proof that a tool succeeded.
        if (event.get("error") or event.get("error_details") or event.get("interrupted")
                or event.get("cancelled") or event.get("canceled")
                or event.get("status") not in (None, "completed", "success")
                or type(event.get("stop_hook_active")) is not bool
                or not isinstance(event.get("last_assistant_message"), str)
                or not event["last_assistant_message"]):
            action = "X"
        elif source == "claude" and (event.get("background_tasks") != []
                                     or event.get("session_crons") != []):
            # Absent registries are inconclusive, as are scheduled continuations.
            return None
        else:
            action = "S"
    else:
        return None
    return action, (session + "\0" + turn).encode("utf-8")


# Control uses an explicit command, never a phrase found in a prompt. A ticket is
# generated only in the actual command, after the client's execution approval.
SOURCES = ("codex", "claude", "ant", "dsh")
VERBS = {"bind": "b", "unbind": "u", "all": "a", "status": "q"}
ZERO = "0" * 32
FRAME = 145
MAP_SIZE = 20 + 256 * FRAME
REPLIES = {"here", "elsewhere", "paused", "all", "restricted", "unconfirmed"}


def tag(salt, purpose, data):
    return hashlib.blake2s(purpose + b"\0" + data, key=salt, digest_size=16).hexdigest()


def valid_id(value):
    return isinstance(value, str) and 0 < len(value) <= 256 and value.isprintable() and bool(value.strip())


def pack(action, key, timestamp, session, extra=ZERO, verb="-", pid=0, birth=0):
    text = f"{action}{key}{timestamp:016d}{pid:010d}{birth:020d}{session}{extra}{verb}\n"
    return text.encode("ascii") if len(text) == FRAME else None


def command_verb(command, source, cwd):
    if not isinstance(command, str) or len(command) > 4096 or any(c in command for c in "\r\n\0"):
        return None
    if "hachipet_hook.py" not in command or "-I" not in command:
        return None
    import shlex
    try:
        parts = shlex.split(command)
    except ValueError:
        return None
    windows = sys.platform == "win32"
    if windows and parts[:1] == ["&"]:
        parts.pop(0)
    if len(parts) != 7 or parts[1:4] != ["-I", "-S", "-B"] or parts[-1] != source:
        return None
    # Resolve only the exact script that received the hook. No shell evaluation or path probing.
    normalize = os.path.normcase
    script = parts[4]
    if not os.path.isabs(script):
        if not isinstance(cwd, str) or not os.path.isabs(cwd):
            return None
        script = os.path.join(cwd, script)
    if normalize(os.path.abspath(script)) != normalize(os.path.abspath(__file__)):
        return None
    if normalize(parts[0]) not in ("python3", "python", normalize(sys.executable)):
        return None
    return VERBS.get(parts[5])


def receipt(text):
    if not isinstance(text, str) or len(text) > 1024:
        return None
    match = re.fullmatch(r"HACHI3-([0-9a-f]{32})", text.strip())
    return match[1] if match else None


def output_ticket(event, source):
    if any(event.get(k) for k in ("error", "is_error", "interrupted", "cancelled", "canceled")):
        return None
    if source == "ant":
        text = event.get("result")
        if not isinstance(text, str):
            return None
        # Also accept the documented foreground run_command wrapper.
        text = re.sub(r"^\s*Command exited with code 0\.\s*Command output:\s*", "", text)
        return receipt(text)
    result = event.get("tool_response")
    if isinstance(result, dict):
        if any(result.get(k) for k in ("stderr", "interrupted", "is_error", "error", "exit_code", "exitCode")):
            return None
        return receipt(result.get("stdout", result.get("output")))
    return receipt(result) if source == "codex" else None


def control_event(event, salt, timestamp, source, scope, turn):
    if event.get("agent_id") or event.get("parent_agent_id") or event.get("agent_type"):
        return None
    if source == "ant":
        kind = event.get("hookEventName")
        tool = event.get("toolCall")
        if not isinstance(tool, dict) or tool.get("name") != "run_command":
            return None
        call_id = tool.get("id")
        args = tool.get("args")
        command = args.get("CommandLine") if isinstance(args, dict) else None
    else:
        kind = event.get("hook_event_name")
        if event.get("tool_name") not in (("Bash", "PowerShell") if source == "claude" else ("Bash",)):
            return None
        call_id = event.get("tool_use_id")
        args = event.get("tool_input")
        command = args.get("command") if isinstance(args, dict) else None
    if kind not in ("PreToolUse", "PostToolUse") or not valid_id(call_id):
        return None
    verb = command_verb(command, source, event.get("cwd"))
    if not verb:
        return None
    call = tag(salt, b"call", turn + b"\0" + call_id.encode())
    if kind == "PreToolUse":
        return pack("P", call, timestamp, scope, tag(salt, b"turn", turn), verb)
    ticket = output_ticket(event, source)
    if ticket:
        return pack("C", call, timestamp, scope, tag(salt, b"receipt", ticket.encode()), verb)
    return None


def read_event(stream, salt, timestamp, source, stop=False):
    raw = stream.read(1024 * 1024 + 1)
    if len(raw) > 1024 * 1024:
        return None
    event = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_fields)
    if not isinstance(event, dict):
        return None
    if source == "ant":
        session = uuid.UUID(event["conversationId"])
        if not session.int or session != uuid.UUID(event["rootConversationId"]):
            return None
        scope = tag(salt, b"scope", session.bytes)
        if event.get("hookEventName") in ("PreToolUse", "PostToolUse") and not stop:
            return control_event(event, salt, timestamp, source, scope, session.bytes)
        signal = ant_signal(event, stop, session)
    elif source == "dsh" and not stop:
        signal = dsh_signal(event)
        if not signal:
            return None
        scope = tag(salt, b"scope", event["session_id"].encode())
        if signal[0] == "H":
            control = dsh_control_event(event, salt, timestamp, source, scope, signal[1])
            if control:
                return control
    elif source in ("codex", "claude") and not stop:
        signal = turn_signal(event, source)
        if not signal:
            return None
        scope = tag(salt, b"scope", event["session_id"].encode())
        if signal[0] == "H":
            control = control_event(event, salt, timestamp, source, scope, signal[1])
            if control:
                return control
    else:
        return None
    if not signal:
        return None
    action, identity = signal
    pid, birth = launcher() if action == "R" else (0, 0)
    return pack(action, tag(salt, b"turn", identity), timestamp, scope, pid=pid, birth=birth)


def intent(salt, timestamp, source, verb, ticket):
    expected = ZERO
    if source == "codex":
        thread = os.environ.get("CODEX_THREAD_ID")
        parent = os.environ.get("CODEX_SESSION_ID")
        # Subagent tool hooks can carry their parent's id. Never use that parent
        # as a substitute for the actual executing thread.
        if not valid_id(thread) or (parent and parent != thread):
            verb = "!" if verb == "b" else "-"
        else:
            expected = tag(salt, b"scope", thread.encode())
    if source == "claude" and "CLAUDE_CODE_SESSION_ID" in os.environ:
        thread = os.environ["CLAUDE_CODE_SESSION_ID"]
        if not valid_id(thread):
            verb = "!" if verb == "b" else "-"
        else:
            expected = tag(salt, b"scope", thread.encode())
    return pack("I", tag(salt, b"receipt", ticket.encode()), timestamp, expected, verb=verb)


def mac_path(source):
    from pwd import getpwuid
    home = getpwuid(os.getuid()).pw_dir
    return os.path.join(home, "Library", "Caches", "local.hachipet.hooks3." + source)


def linux_path(source):
    from pwd import getpwuid
    home = getpwuid(os.getuid()).pw_dir
    base = os.environ.get("XDG_CACHE_HOME") or os.path.join(home, ".cache")
    return os.path.join(base, "hachipet", "local.hachipet.hooks3." + source)


def write_fifo(path, build):
    flags = os.O_WRONLY | os.O_NONBLOCK | os.O_NOFOLLOW
    if not stat.S_ISFIFO(os.lstat(path).st_mode):
        return False
    fd = os.open(path, flags)
    try:
        info = os.fstat(fd)
        if (not stat.S_ISFIFO(info.st_mode) or info.st_uid != os.getuid()
                or info.st_mode & 0o077 or info.st_nlink != 1):
            return False
        birth = getattr(info, "st_birthtime", None)
        if birth is None:
            salt = f"{info.st_dev}:{info.st_ino}".encode()
        else:
            salt = f"{info.st_ino}:{birth}".encode()
        frame = build(hashlib.sha256(salt).digest())
        return bool(frame and len(frame) == FRAME and os.write(fd, frame) == FRAME)
    finally:
        os.close(fd)


def send_fifo(path, stream, timestamp, source, stop):
    return write_fifo(path, lambda salt: read_event(stream, salt, timestamp, source, stop))


def enqueue(shared, salt, frame):
    count = int.from_bytes(shared[16:20], "little")
    if shared[:16] != salt or count >= 256 or len(frame) != FRAME:
        return False
    offset = 20 + count * FRAME
    shared[offset:offset + FRAME] = frame
    shared[16:20] = (count + 1).to_bytes(4, "little")
    return True


def windows_name(source):
    return r"Local\HachiPet.Hooks3." + source


def windows_event(stream, timestamp, source, stop, name=None):
    return write_map(name or windows_name(source), lambda salt: read_event(stream, salt, timestamp, source, stop))


def write_map(name, build):
    import ctypes
    import mmap
    from ctypes import wintypes

    kernel = ctypes.WinDLL("kernel32")
    kernel.OpenMutexW.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.LPCWSTR)
    kernel.OpenMutexW.restype = wintypes.HANDLE
    kernel.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
    kernel.WaitForSingleObject.restype = wintypes.DWORD
    kernel.ReleaseMutex.argtypes = kernel.CloseHandle.argtypes = (wintypes.HANDLE,)
    # SYNCHRONIZE | MUTEX_MODIFY_STATE. Never create a gate ourselves.
    gate = kernel.OpenMutexW(0x100001, False, name + ".gate")
    if not gate:
        return
    try:
        with mmap.mmap(-1, MAP_SIZE, tagname=name) as shared:
            salt = shared[:16]
            if salt == bytes(16):
                return
            frame = build(salt)
            if frame and kernel.WaitForSingleObject(gate, 100) in (0, 0x80):
                try:
                    return enqueue(shared, salt, frame)
                finally:
                    kernel.ReleaseMutex(gate)
    finally:
        kernel.CloseHandle(gate)


def dispatch(source, make):
    if sys.platform == "darwin":
        return write_fifo(mac_path(source), make)
    if sys.platform == "win32":
        return write_map(windows_name(source), make)
    if sys.platform.startswith("linux"):
        return write_fifo(linux_path(source), make)
    return False


def read_result(source, ticket):
    # Only this explicit second command waits. No hook waits for a pet poll.
    reply_id = uuid.uuid4().hex

    def ask(salt):
        return pack("?", tag(salt, b"receipt", ticket.encode()), time.time_ns() // 1000, ZERO, reply_id)

    if sys.platform == "darwin" or sys.platform.startswith("linux"):
        import select
        base = mac_path(source) if sys.platform == "darwin" else linux_path(source)
        path = base + ".answer." + reply_id
        os.mkfifo(path, 0o600)
        created = os.lstat(path)
        fd = None
        try:
            fd = os.open(path, os.O_RDWR | os.O_NONBLOCK | os.O_NOFOLLOW)
            info = os.fstat(fd)
            if created.st_ino != info.st_ino:
                return None
            if (stat.S_ISFIFO(info.st_mode) and info.st_uid == os.getuid()
                    and info.st_nlink == 1 and not info.st_mode & 0o077
                    and dispatch(source, ask) and select.select([fd], [], [], 4)[0]):
                return os.read(fd, 16).decode("ascii")
        finally:
            if fd is not None:
                os.close(fd)
            if os.lstat(path).st_ino == created.st_ino and stat.S_ISFIFO(created.st_mode):
                os.unlink(path)
    elif sys.platform == "win32":
        import mmap
        with mmap.mmap(-1, 16, tagname=windows_name(source) + ".answer." + reply_id) as reply:
            if dispatch(source, ask):
                deadline = time.monotonic() + 4
                while time.monotonic() < deadline:
                    if reply[15] == 1:
                        return reply[:15].rstrip(b"\0").decode("ascii")
                    time.sleep(0.05)
    return None


def control(args):
    result = None
    try:
        action, source = args[:2]
        if source not in SOURCES:
            return 2
        if action in VERBS and len(args) == 2:
            ticket = uuid.uuid4().hex
            now = time.time_ns() // 1000
            if dispatch(source, lambda salt: intent(salt, now, source, VERBS[action], ticket)):
                print("HACHI3-" + ticket)
                return 0
        elif action == "result" and len(args) == 3 and receipt(args[2]):
            result = read_result(source, receipt(args[2]))
        else:
            return 2
    except Exception:
        pass
    print(result if result in REPLIES else "unconfirmed")
    return 0 if result in REPLIES - {"unconfirmed"} else 1


def main(args):
    if args and args[0] in (*VERBS, "result"):
        return control(args)
    if args not in (["codex"], ["claude"], ["ant"], ["ant", "--stop"], ["dsh"]):
        return 0
    source = args[0]
    stop = len(args) == 2
    try:
        timestamp = time.time_ns() // 1000
        dispatch(source, lambda salt: read_event(sys.stdin.buffer, salt, timestamp, source, stop))
    except Exception:
        pass
    if source == "ant":
        print('{"decision":"stop"}' if stop else '{}')
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
