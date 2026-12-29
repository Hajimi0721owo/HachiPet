"""Synthetic text and 24 kHz mono PCM16 tests. No speech engine or playback."""

import io
from pathlib import Path
import sys
import unittest
import wave

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reader_prosody import SHAPES, SpeechStream, classify, plan_reply
from preview import compare, pcm


def tones(parts):
    names = {shape: name for name, shape in SHAPES.items()}
    result = []
    for _, shape in plan_reply(parts):
        result.append(names[shape._replace(turn=())])
        if shape.turn:
            result.append(names[shape.turn[1]])
    return result


class PlanningTests(unittest.TestCase):
    def test_intent(self):
        for text, expected in [
            ("房间里有两盆花！", "plain"),
            ("太好了，全部通过了！", "bright"),
            ("没有报错，顺利完成。", "bright"),
            ("晚安，好梦。", "soft"),
            ("让我想想……", "thinking"),
            ("你选哪个呢？", "question"),
            ("版本是 3.14.2。", "explain"),
            ("举例说明生气这个词。", "explain"),
            ("辛苦了，但备份失败了。", "careful"),
            ("请勿删除原件。", "careful"),
        ]:
            with self.subTest(text=text):
                self.assertEqual(classify(text), expected)

    def test_negation_and_conditionals(self):
        for text in (
            "并非全部通过。",
            "还没成功！",
            "我一点也不高兴。",
            "如果测试通过了，就运行下一步。",
        ):
            with self.subTest(text=text):
                self.assertNotIn("bright", tones([text]))
        self.assertNotIn("angry", tones(["我没有生气。"]))
        self.assertEqual(classify("我不开心。"), "hurt")

    def test_reported_speech(self):
        for text in ("她生气了。", "他说：“我很开心！我好生气！”", "“真好！太棒了！”她说。"):
            with self.subTest(text=text):
                plan = list(plan_reply([text]))
                self.assertEqual("".join(t for t, _ in plan), text)
                self.assertTrue({"angry", "bright"}.isdisjoint(tones([text])))

    def test_neighbours_do_not_leak_between_replies(self):
        self.assertEqual(tones(["哼！", "我赢啦！"]), ["bright", "bright"])
        self.assertEqual(tones(["哼！", "我生气了！"]), ["angry", "angry"])
        self.assertEqual(tones(["再陪我一下嘛。", "好不好？"]), ["coax", "coax"])
        self.assertEqual(tones(["好不好？"]), ["question"])
        self.assertEqual(list(plan_reply([])), [])

    def test_turn_keeps_one_utterance(self):
        text = "我有点害羞，不过还是很开心！"
        self.assertEqual(tones([text]), ["shy", "bright"])
        [(spoken, shape)] = list(plan_reply([text]))
        self.assertEqual(spoken, text)
        self.assertEqual(shape.turn, (5, SHAPES["bright"]))

    def test_preserve_words_and_chunk_boundaries(self):
        parts = ["版本 3.14.2，金额 1.50 元。", "太好了！今晚早点休息。"]
        plan = [text for text, _ in plan_reply(parts)]
        self.assertEqual(plan[0], parts[0])
        self.assertEqual("".join(plan), "".join(parts))
        self.assertEqual(tones(["早些休息。", "晚安。"]), ["soft", "soft"])


RATE = 24000


class PreviewTests(unittest.TestCase):
    @staticmethod
    def wav(rate=RATE):
        buf = io.BytesIO()
        with wave.open(buf, "wb") as out:
            out.setparams((1, 2, rate, 0, "NONE", "NONE"))
            out.writeframes(tone())
        return buf.getvalue()

    def test_one_take_per_phrase(self):
        calls = []

        def render(text):
            calls.append(text)
            return self.wav()

        plan = list(plan_reply(["好耶！晚安。"]))
        result = compare(plan, render)
        self.assertEqual(calls, ["好耶！", "晚安。"])
        prefix = tone() * 2 + bytes(2 * RATE)
        self.assertTrue(result.startswith(prefix))
        self.assertNotEqual(result[len(prefix) :], tone() * 2)

    def test_reject_invalid_audio(self):
        with self.assertRaises(ValueError):
            pcm(self.wav(16000))
        with self.assertRaises(ValueError):
            pcm(self.wav()[:-2])


def tone(samples=RATE, peak=12000):
    wave = np.sin(2 * np.pi * 240 * np.arange(samples) / RATE)
    return (wave * peak).astype("<i2").tobytes()


def dominant_hz(raw):
    samples = np.frombuffer(raw, "<i2")
    spectrum = np.fft.rfft(samples * np.hanning(len(samples)), n=RATE)
    return int(np.argmax(np.abs(spectrum)))


class StreamTests(unittest.TestCase):
    def test_rate_and_peak(self):
        raw = tone()
        for name, shape in SHAPES.items():
            for speed in (0.7, 1.0, 1.5):
                with self.subTest(name=name, speed=speed):
                    data = SpeechStream(shape, speed, volume=0.5).feed(raw, final=True)
                    samples = np.frombuffer(data, "<i2").astype(np.int32)
                    expected = min(1.5, max(0.7, speed * shape.rate))
                    self.assertEqual(len(samples), round(RATE / expected))
                    self.assertGreater(np.max(np.abs(samples)), 4000)
                    self.assertLessEqual(np.max(np.abs(samples)), 6000)

    def test_ending_pitch(self):
        for name, direction in (("question", 1), ("soft", -1)):
            with self.subTest(name=name):
                data = SpeechStream(SHAPES[name]).feed(tone(2 * RATE), final=True)
                change = dominant_hz(data[-6000:]) - dominant_hz(data[4800:10800])
                self.assertGreater(direction * change, 2)

    def test_break_detection_and_packet_boundaries(self):
        shape = SHAPES["angry"]._replace(turn=(6, SHAPES["coax"]))
        for pause_ms in (0, 40, 180, 520):
            raw = tone() + bytes(48 * pause_ms) + tone()
            reference = SpeechStream(shape)
            expected = reference.feed(raw, final=True)
            self.assertEqual(reference.transition is not None, pause_ms >= 100)
            if reference.transition is not None:
                self.assertTrue(100 <= reference.transition <= 100 + pause_ms // 10)
            for width in (509, 7680, 10921):
                with self.subTest(pause_ms=pause_ms, width=width):
                    stream = SpeechStream(shape)
                    pieces = [stream.feed(raw[i : i + width]) for i in range(0, len(raw), width)]
                    self.assertTrue(any(pieces))
                    self.assertEqual(b"".join(pieces) + stream.feed(final=True), expected)
                    self.assertEqual(stream.transition, reference.transition)

    def test_trailing_silence_is_not_a_turn(self):
        shape = SHAPES["angry"]._replace(turn=(6, SHAPES["coax"]))
        raw = tone(2 * RATE) + bytes(48 * 500)
        stream = SpeechStream(shape)
        result = stream.feed(raw, final=True)
        self.assertIsNone(stream.transition)
        self.assertEqual(result, SpeechStream(SHAPES["angry"]).feed(raw, final=True))

    def test_trailing_silence_and_gap(self):
        shape = SHAPES["question"]
        raw = tone(peak=160)
        for pause_ms in (0, 120, 450, 1200):
            data = raw + bytes(48 * pause_ms)
            expected = SpeechStream(shape, followed=True).feed(data, final=True)
            stream = SpeechStream(shape, followed=True)
            pieces = [stream.feed(data[i : i + 3469]) for i in range(0, len(data), 3469)]
            self.assertEqual(b"".join(pieces) + stream.feed(final=True), expected)
            no_gap = SpeechStream(shape).feed(data, final=True)
            if pause_ms >= shape.gap:
                self.assertEqual(expected, no_gap)
            else:
                self.assertGreater(len(expected), len(no_gap))

    def test_silence_and_finalization(self):
        for n in (0, 1, 959, 960, 961, 7200, 4 * RATE):
            stream = SpeechStream(SHAPES["soft"], followed=True)
            data = stream.feed(bytes(2 * n)) + stream.feed(final=True)
            self.assertFalse(any(data))
            self.assertEqual(len(data), 2 * round(n / SHAPES["soft"].rate))
            with self.assertRaises(ValueError):
                stream.feed(final=True)
        with self.assertRaises(ValueError):
            SpeechStream(SHAPES["soft"]).feed(b"x", final=True)


if __name__ == "__main__":
    unittest.main()
