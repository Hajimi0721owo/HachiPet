"""Optional Antigravity native hook. Run with Python 3.9+ -I -S -B.

No settings, transcript, network or log access. Only read stdin after finding
the local receiver. Return a neutral JSON response even on malformed input.
"""
import hashlib
import json
import os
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


def launcher():
    try:
        if sys.platform == "darwin":
            return mac_owner()
        if sys.platform == "win32":
            return windows_owner()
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


def read_event(stream, salt, timestamp, stop):
    raw = stream.read(1024 * 1024 + 1)
    if len(raw) > 1024 * 1024:
        return None
    event = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_fields)
    if not isinstance(event, dict):
        return None
    conversation = uuid.UUID(event["conversationId"])
    root = uuid.UUID(event["rootConversationId"])
    if not conversation.int or not root.int:
        return None

    kind = event["hookEventName"]
    if stop and kind == "Stop" and type(event.get("fullyIdle")) is bool:
        # A child exiting, or a loop with live background work, cannot end the root.
        action = "H"
        if conversation == root and event["fullyIdle"]:
            # Unknown stops, budget limits, errors and cancellations never earn a success.
            success = event.get("terminationReason") == "NO_TOOL_CALL" and not event.get("error")
            action = "S" if success else "X"
    elif not stop and kind in ("PreInvocation", "PostInvocation"):
        action = "H"
        if conversation == root and kind == "PreInvocation":
            # Zero marks a fresh invocation sequence. A previous Stop may never have arrived.
            number = event.get("invocationNum")
            action = "R" if type(number) is int and number == 0 else "B"
    else:
        return None

    token = hashlib.blake2s(root.bytes, key=salt, digest_size=16).hexdigest()
    pid, birth = launcher() if action in ("B", "R") else (0, 0)
    return f"{action}{token}{timestamp:016d}{pid:010d}{birth:020d}\n".encode("ascii")


def mac_event(stream, timestamp, stop):
    from pwd import getpwuid

    home = getpwuid(os.getuid()).pw_dir
    path = os.path.join(home, "Library", "Caches", "local.hachipet.ant-v3")
    send_fifo(path, stream, timestamp, stop)


def send_fifo(path, stream, timestamp, stop):
    # No reader (including after a crash) -> nonblocking open fails before stdin.
    flags = os.O_WRONLY | os.O_NONBLOCK | os.O_NOFOLLOW
    if not stat.S_ISFIFO(os.lstat(path).st_mode):
        return
    fd = os.open(path, flags)
    try:
        info = os.fstat(fd)
        if (not stat.S_ISFIFO(info.st_mode) or info.st_uid != os.getuid()
                or info.st_mode & 0o077 or info.st_nlink != 1):
            return
        salt = f"{info.st_ino}:{info.st_birthtime}".encode()
        frame = read_event(stream, hashlib.sha256(salt).digest(), timestamp, stop)
        if frame:
            os.write(fd, frame)  # 80 bytes, below PIPE_BUF, one atomic write.
    finally:
        os.close(fd)


def enqueue(shared, salt, frame):
    count = int.from_bytes(shared[16:20], "little")
    if shared[:16] != salt or count >= 256:
        return
    offset = 20 + count * 80
    shared[offset:offset + 80] = frame
    shared[16:20] = (count + 1).to_bytes(4, "little")


def windows_event(stream, timestamp, stop, name=r"Local\HachiPet.Ant.v3"):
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
        with mmap.mmap(-1, 20 + 256 * 80, tagname=name) as shared:
            salt = shared[:16]
            if salt == bytes(16):
                return
            frame = read_event(stream, salt, timestamp, stop)
            if frame and kernel.WaitForSingleObject(gate, 100) in (0, 0x80):
                try:
                    enqueue(shared, salt, frame)
                finally:
                    kernel.ReleaseMutex(gate)
    finally:
        kernel.CloseHandle(gate)


if __name__ == "__main__":
    stop = sys.argv[1:] == ["--stop"]
    try:
        timestamp = time.time_ns() // 1000
        if sys.platform == "darwin":
            mac_event(sys.stdin.buffer, timestamp, stop)
        elif sys.platform == "win32":
            windows_event(sys.stdin.buffer, timestamp, stop)
    except Exception:
        # A missing/closed receiver or invalid payload must never interfere with a turn.
        pass
    print('{"decision":"stop"}' if stop else '{}')
