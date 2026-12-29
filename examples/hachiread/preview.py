"""Try a single synthetic reply without installing hooks or starting the pet."""

import argparse
import io
from pathlib import Path
import sys
import wave

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reader_prosody import SHAPES, SpeechStream, phrases

EXAMPLES = {
    "bright": "好耶，拼图完成啦！我有点害羞，不过还是很开心呀。再夸夸我嘛！",
    "hurt": "哼！我生气了！明明说好了，结果又不理我。哄哄我，好不好嘛？",
    "explain": "如果测试通过了，就运行下一步。注意，备份失败了！要再试一次吗？",
}
RATE = 24000


def label(shape):
    return next(name for name, value in SHAPES.items() if value == shape)


def pcm(data):
    with wave.open(io.BytesIO(data)) as source:
        if (
            source.getnchannels(),
            source.getsampwidth(),
            source.getframerate(),
            source.getcomptype(),
        ) != (1, 2, RATE, "NONE"):
            raise ValueError("需要单声道、24 kHz、16 位 PCM。")
        count = source.getnframes()
        if not 0 < count <= RATE * 30:
            raise ValueError("单句音频为空或过长。")
        raw = source.readframes(count)
        if len(raw) != count * 2:
            raise ValueError("单句音频不完整。")
        return raw


def compare(plan, render):
    """A and B use the same take for every sentence, including its pauses."""
    original, adjusted = bytearray(), bytearray()
    for index, (text, shape) in enumerate(plan):
        raw = pcm(render(text))
        original.extend(raw)
        stream = SpeechStream(shape, followed=index + 1 < len(plan))
        for offset in range(0, len(raw), 7680):
            adjusted.extend(stream.feed(raw[offset : offset + 7680]))
        adjusted.extend(stream.feed(final=True))
    return original + bytes(RATE * 2) + adjusted


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("example", choices=EXAMPLES)
    parser.add_argument("--studio", type=Path, help="可信的 HachiMic v0.4.0 源码目录")
    parser.add_argument("--out", type=Path, help="新的对比 WAV 文件")
    args = parser.parse_args()
    if bool(args.studio) != bool(args.out):
        parser.error("--studio 和 --out 须一起提供。")
    plan = list(phrases(EXAMPLES[args.example]))
    for text, shape in plan:
        names = [label(shape._replace(turn=()))]
        if shape.turn:
            names.append(label(shape.turn[1]))
        print(" → ".join(names), text)
    if not args.studio:
        return

    if not (args.studio / "studio/client.py").is_file():
        parser.error("请指定可信的哈基麦源码目录。")
    if args.out.suffix.lower() != ".wav" or args.out.exists() or not args.out.parent.is_dir():
        parser.error("请在已有目录里指定一个未占用的 WAV 文件名。")

    # Explicitly selected local client. Do not start a server or open a reader session.
    import numpy  # noqa: F401 - check the optional dependency before any synthesis

    sys.path.insert(0, str(args.studio.resolve()))
    from studio import client

    def render(text):
        status = client.request("status")
        if not status.get("tts") or status.get("preset_source") != "bundled":
            raise ValueError("需要已启动的哈基麦和随附的哈基米音色。")
        job = client.render(dict(text=text, voice="kimi", temporary=True, seed=13))
        return client.audio(job["id"])

    data = compare(plan, render)
    with args.out.open("xb") as output, wave.open(output, "wb") as wav:
        wav.setparams((1, 2, RATE, 0, "NONE", "NONE"))
        wav.writeframes(data)


if __name__ == "__main__":
    try:
        main()
    except ImportError:
        sys.exit("请核对哈基麦客户端和 NumPy 环境。")
    except Exception:
        sys.exit("试听未完成，请检查本地工作室、音色和输出位置。")
