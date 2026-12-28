"""HachiRead for HachiMic v0.4.0. Only a scope digest and playback controls on stdin.
The project's existing Codex Stop hook submits eligible text directly to HachiMic.
"""
import base64
import os
from pathlib import Path
import re
import select
import signal
import sys


def send(line):
    print(line, flush=True)


def control(timeout):
    if not select.select([sys.stdin], [], [], timeout)[0]:
        return None
    line = sys.stdin.buffer.readline(16)
    if line not in (b"SKIP\n", b"OK\n"):
        raise EOFError
    return line.strip()


def play(owner, job, duration, request, read_chunk):
    # Whole-utterance mode only. Recheck the same job while the native queue drains.
    if (not isinstance(job, str) or not re.fullmatch("[0-9a-f]{32}", job)
            or type(duration) not in (float, int) or not 0 < duration <= 120):
        raise ValueError
    send("START")
    audio = bytearray()
    while True:
        command = control(0)
        if command == b"SKIP":
            return
        if command is not None:
            raise ValueError
        data, complete, eof = read_chunk(owner, job, len(audio), original=True)
        if not complete or not data or len(data) % 2 or len(audio) + len(data) > 48000 * 120:
            raise ValueError
        audio.extend(data)
        if eof:
            break
    if abs(duration - len(audio) / 48000) > 0.001:
        raise ValueError
    for start in range(0, len(audio), 24000):
        command = control(0)
        if command == b"SKIP":
            return
        if command is not None:
            raise ValueError
        send("PCM " + base64.b64encode(audio[start:start + 24000]).decode("ascii"))
    send("END")
    while control(0.25) is None:
        state = request("reading", dict(op="poll", owner=owner))
        if state.get("active") is not True or state.get("job") != job:
            raise RuntimeError
        send("LIVE")


def listen(scope, request, read_chunk):
    if not re.fullmatch("[0-9a-f]{64}", scope):
        raise ValueError
    owner = request("reading", dict(op="open", scope=scope))["owner"]
    try:
        send("READY")
        while True:
            state = request("reading", dict(op="poll", owner=owner))
            if state.get("active") is not True:
                raise RuntimeError
            job = state["job"]
            if job is not None:
                play(owner, job, state["duration"], request, read_chunk)
                request("reading", dict(op="done", owner=owner, id=job))
                send("IDLE")
            send("LIVE")
            if control(0.35) is not None:
                raise ValueError
    finally:
        request("reading", dict(op="close", owner=owner))


def stop(*_):
    raise SystemExit


if __name__ == "__main__":
    if not (sys.flags.isolated and sys.flags.no_site and sys.dont_write_bytecode):
        sys.exit(2)
    signal.signal(signal.SIGTERM, stop)
    try:
        # Use only the explicitly selected local HachiMic source, never the hook's cwd.
        root = Path(os.getcwd())
        if not (root / "examples/codex_voice.py").is_file():
            sys.exit(2)
        sys.path.insert(0, str(root))
        from studio import client, reader_stream
        if reader_stream.RATE != 24000:
            sys.exit(2)
        listen(sys.stdin.buffer.readline(66).decode("ascii").rstrip("\n"),
               client.request, reader_stream.read_chunk)
    except Exception:
        sys.exit(1)  # No local paths, tokens or exception details on the pipe.
