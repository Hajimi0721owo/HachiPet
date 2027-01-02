"""In-memory, synthetic HachiRead checks. No studio, audio device or hook required."""
import base64
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "mac"))
import hachiread as reader

SCOPE = "a" * 64
JOB = "b" * 32


class ReaderTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.sent = []
        self.state = dict(active=True, job=JOB, duration=0.5)
        self.audio = bytes(24000)
        sender = patch.object(reader, "send", self.sent.append)
        sender.start()
        self.addCleanup(sender.stop)

    def request(self, route, data):
        self.assertEqual(route, "reading")
        op = data["op"]
        self.calls.append(op)
        if op == "open":
            self.assertEqual(data, dict(op="open", scope=SCOPE))
            return {"owner": "test"}
        self.assertEqual(data["owner"], "test")
        if op == "poll":
            return self.state
        if op == "done":
            self.assertEqual(data["id"], JOB)
        return {}

    def chunk(self, owner, job, offset, *, original):
        self.assertEqual((owner, job, original), ("test", JOB, True))
        return self.audio[offset:offset + 12000], True, offset == 12000

    def run_session(self, controls):
        with patch.object(reader, "control", side_effect=controls):
            reader.listen(SCOPE, self.request, self.chunk)

    def test_refuse_invalid_scope_before_connecting(self):
        for value in ("", "x" * 64, "a" * 65):
            with self.assertRaises(ValueError):
                reader.listen(value, self.request, self.chunk)
        self.assertFalse(self.calls)

    def test_parent_exit_while_idle(self):
        self.state["job"] = None
        with self.assertRaises(EOFError):
            self.run_session([EOFError])
        self.assertEqual(self.calls, ["open", "poll", "close"])
        self.assertEqual(self.sent, ["READY", "LIVE"])

    def test_skip_then_play_next(self):
        # Skip during fetch, then complete a new turn after a heartbeat.
        with self.assertRaises(EOFError):
            self.run_session([b"SKIP", None, None, None, None, None, b"OK", EOFError])
        self.assertEqual(self.calls, ["open", "poll", "done", "poll", "poll", "done", "close"])
        packet = "PCM " + base64.b64encode(self.audio).decode("ascii")
        self.assertEqual(self.sent, ["READY", "START", "IDLE", "LIVE", "START", packet,
                                     "END", "LIVE", "IDLE", "LIVE"])

    def test_skip_while_draining(self):
        with self.assertRaises(EOFError):
            self.run_session([None, None, None, b"SKIP", EOFError])
        self.assertEqual(self.calls, ["open", "poll", "done", "close"])
        self.assertEqual(self.sent[-3:], ["END", "IDLE", "LIVE"])

    def test_fail_closed_on_invalid_audio(self):
        for pcm in (b"", b"x", bytes(12000)):
            self.audio = pcm
            with self.assertRaises(ValueError):
                self.run_session([None, None])
            self.assertEqual(self.calls[-1], "close")
        self.assertFalse(any(s.startswith("PCM ") for s in self.sent))

    def test_revoked_or_changed_job(self):
        def revoke_after_packet(timeout):
            if timeout:
                self.state = {}
            return None
        with patch.object(reader, "control", side_effect=revoke_after_packet):
            with self.assertRaises(RuntimeError):
                reader.listen(SCOPE, self.request, self.chunk)
        self.assertNotIn("done", self.calls)
        self.assertEqual(self.calls[-1], "close")


if __name__ == "__main__":
    unittest.main()
