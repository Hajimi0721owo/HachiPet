"""Local phrasing for cleaned text. Never opens a conversation or changes the words."""

import re
from typing import NamedTuple


class Shape(NamedTuple):
    rate: float = 1.0
    cents: float = 0.0
    ending: float = 0.0
    level: float = 1.0
    gap: int = 0  # minimum following pause, milliseconds
    onset: float = 0.0  # initial emphasis in cents
    bend: float = 0.0  # glide before the final syllable
    turn: tuple = ()  # (expected syllables to pause, second Shape)


PLAIN = Shape()
SHAPES = {
    "plain": PLAIN,
    "bright": Shape(1.085, 72, 27, 1.0, 130, 35, 30),
    "angry": Shape(1.04, -85, -193, 1.0, 116, 142, 105),
    "hurt": Shape(0.89, -42, -102, 0.87, 270, -17, -24),
    "coax": Shape(0.918, 68, 156, 0.955, 195, 22, -124),
    "shy": Shape(0.93, -13, -86, 0.84, 230, -40, 57),
    "soft": Shape(0.90, -35, -87, 0.90, 200),
    "thinking": Shape(0.915, -18, -62, 0.95, 245),
    "question": Shape(0.975, 4, 103, 1.0, 165),
    "careful": Shape(0.94, -23, -54, 0.99, 165),
    "explain": Shape(0.955, 0, -31, 1.0, 130),
}
# Keep closing punctuation attached. Never split a dotted number or a filename.
_STOP = re.compile(r"""(?:[。！？!?]+|[.](?=\s|$))[”’"')）】」』]*""")
_WORD = re.compile(r"[^\W_]")
_ALERT = re.compile(
    (
        r"注意|警告|危险|风险|谨慎|请勿|不要(?!嘛|啦|看我|笑我|再夸|生气|难过)|务必|当心|"
        r"报错|失败|错误|异常|出错|无法|不成功|没成功|未成功|未通过|没通过|没有通过|"
        r"未完成|没完成|不行(?!嘛|啦)|不对(?!嘛|啦)|遗憾|抱歉(?!嘛|啦)|对不起(?!嘛|啦)|"
        r"严重|故障|问题尚未|暂停操作|\b(?:error|warning|failed|caution)\b"
    ),
    re.I,
)
_GENTLE = re.compile(
    (
        r"晚安|好梦|睡吧|早些?休息|休息一下|辛苦|别着急|别急|别担心|没关系|慢慢来|不用怕|"
        r"我陪你|抱抱|good night"
    ),
    re.I,
)
_THINK = re.compile(r"……|\.{3}|让我想|我想想|再想一想|我在想|稍等|^嗯[，、 ]")
_GOOD = re.compile(
    (
        r"太好|太棒|真棒|好耶|好棒|成功[啦了！!]|搞定|顺利完成|都通过|全部通过|通过了|"
        r"好消息|恭喜|好开心|哈哈|真厉害|完成啦|修好啦|好哇|万岁|开心|耶[！!]|\b(?:yay|"
        r"hooray|congrats)\b"
    ),
    re.I,
)
_DATA = re.compile(
    (
        r"首先|其次|最后[，,]|第[一二三四五六七八九十0-9]+[步条点项]|步骤|例如|建议|参数|"
        r"说明|原因|[0-9]+(?:[.:/][0-9]+)+|[0-9]+[%％]|[0-9]{3,}"
    )
)
_NEG = re.compile(r"未(?!来)|没(?!关系)|并非|不(?!过)|别|难过|糟糕|伤心|可惜|差点|差一点|险些")
_CLEARED = re.compile(
    r"(?:没有|没有再|未出现|不再|无)(?:任何|新的)?(?:报错|错误|失败|异常|故障|风险)"
)
_BAD_NEWS = re.compile(
    r"不算成功|并未通过|没能通过|没有成功|没有完成|未能完成|未能通过|并非全部通过|不通过"
)

# The speaker can change attitude mid-sentence. Score only cleaned speech,
# never an instruction, a history file or the last message's emotional state.
_SOCIAL = frozenset(("bright", "angry", "hurt", "coax", "shy"))
_CUE = {
    "angry": re.compile(
        (
            r"生气|气死|气坏|气炸|气鼓鼓|火大|气人|过分了|太过分|可恶|恼火|气得|气到|发火|"
            r"气呼呼|岂有此理|不许笑|不理你了|不想理你了|别再欺负我|讨厌死了|坏蛋|你怎么又"
        )
    ),
    "hurt": re.compile(
        (
            r"委屈|难过|伤心|失落|冤枉|哭了|想哭|呜呜|鼻子一酸|嫌弃|嫌我|凶我|欺负我|冷落|"
            r"不喜欢我|不理我|不疼我|不爱我|不开心|明明.{0,8}(?:却|还|就)|说我笨"
        )
    ),
    "coax": re.compile(
        (
            r"撒个娇|撒娇嘛|抱抱我|给我.{0,3}抱抱|抱一下|摸摸|哄哄|哄好|哄我|求求|拜托啦|再夸|"
            r"夸夸|偏要嘛|给个抱抱|再陪我|亲亲|陪陪我|喜欢我嘛|好不好嘛|不要嘛|对不起嘛|"
            r"抱歉嘛|可以嘛|行不行嘛|就一下|人家想|人家要|要嘛|好嘛|给我嘛"
        )
    ),
    "shy": re.compile(
        (
            r"害羞|不好意思啦|不好意思了|羞死|脸(?:都|又|有点|一下子)?红|红着脸|耳(?:朵|尖|"
            r"根).{0,4}(?:红|烫)|难为情|别看我|不要看我|被.{0,5}夸|夸得|别再夸|羞答答|有点羞|"
            r"躲进.{0,3}怀里|心跳加速"
        )
    ),
    "bright": re.compile(
        _GOOD.pattern
        + (
            r"|高兴|快乐|好棒|我赢|赢啦|真好|太赞|喜欢你|好耶|好诶|好极了|当然.{0,7}(?:可爱|"
            r"漂亮|棒|聪明|厉害)|我就知道|得意|嘻嘻|嘿嘿|开心死了|乐坏|好喜欢|好幸福"
        ),
        re.I,
    ),
}
_UNDO = re.compile(
    (
        r"(?:从来没|并不|一点也不|不再|没有|才没|没|并非|不是|不会|不许|不要|别|未曾|假装|"
        r"如果|并没有|不)(?:真的|那么|很|太|再|很想|会|有|要|觉得|算|让人|故意|想|说|承认|"
        r"让你|让她|那么容易)?$"
    )
)
_TOPIC = re.compile(
    (
        r"这个词|词语|举例|示例|例句|模拟|关键词|[一二三四五六七八九十几多0-9]种(?:语气|"
        r"情绪)|情绪分析|描写|(?:生气|害羞|撒娇|委屈)[、和与](?:生气|害羞|撒娇|委屈)|"
        r"情绪识别|语气分类|语速设置|音高|参数|误判|识别成|识别为|读成|变量|正则|字面意思|"
        r"的意思|怎么翻译|怎么读|用英语|规则|情绪标签|语气模式|代码|模型|语料|测试用例"
    )
)
_REPORT = re.compile(
    r"[他她它](?:刚|已经|又|有点|好像|似乎|很|真的|感觉|特别|也|非常|要|在|太|想)*$"
)
_LEAD = re.compile(r"^[“「『]*(?:哼+|哎呀|切|呜+|诶|唉|嗯)[，。！？、…!? ]*")
_HINGE = re.compile(
    r"不过|但是|可是|反而|却|转眼|结果|可你|偏偏|但我|但其实|其实|现在却|然而|还是|只是"
)
_ECHO = re.compile(
    (
        r"尾巴|尾尖|低下头|小声|扭过头|偏过头|捂住|才没有|真是的|人家|好不好|行不行|"
        r"可以吗|再来一次|就这一次|再来一句|好嘛|才不|还想听|再说一遍"
    )
)
_BLUSH = re.compile(r"尾(?:巴|尖).{0,10}(?:翘|藏|摇|晃)|不敢看|捂住脸|藏起来|小声|低下头")
_QUOTE = re.compile(r'“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"|‘[^’]*’')
_CONDITIONAL = re.compile(r"如果|假如|假设|倘若|要是|一旦|除非|若是|只要|即使|即便")
_NEG_EMOTION = re.compile(
    (
        r"(?:别|没|不要|不再|并不|不是|才没|不)(?:真的|有|要|觉得|再|太)?(?:生气|发火|"
        r"难过|委屈|害羞|开心|伤心|高兴|撒娇)"
    )
)


def _direct(text):
    t = text.strip().rstrip("”’\"')）】」』")
    signal = _CLEARED.sub("", _QUOTE.sub("", text.strip()))
    if _ALERT.search(signal) or _BAD_NEWS.search(signal):
        return "careful"
    question = t.endswith(("？", "?", "吗", "吗。")) or bool(
        re.search(r"怎么|什么|为何|为什么|哪[个里种]|是否|好不好|行不行", t)
        and t.rstrip("。").endswith("呢")
    )
    if _TOPIC.search(t) or _CONDITIONAL.search(signal):
        return "question" if question else "explain"
    spoken = signal
    if re.search(
        r"(?:他|她|对方|小猫)(?:刚才|刚|以前|曾经)?(?:说|问|回答|喊|写道)|的是[他她]|[他她]的感受",
        spoken,
    ):
        return "question" if question else "plain"
    # Strong evidence after a contrast carries more weight than an earlier cue.
    hinge = max((m.end() for m in _HINGE.finditer(spoken)), default=0)
    weights = {}
    for label, pattern in _CUE.items():
        for m in pattern.finditer(spoken):
            before = spoken[max(0, m.start() - 9) : m.start()]
            if _UNDO.search(before) or _REPORT.search(before):
                continue
            clause = spoken[hinge:] if m.start() >= hinge else spoken[:hinge]
            if label == "bright" and (
                _NEG.search(before[-5:])
                or re.search(
                    r"并非|别高兴|不是真的|不代表|不意味着|可惜|才怪|还夸|刚.{0,3}说", clause
                )
            ):
                continue
            if label in ("angry", "hurt", "shy") and (
                re.search(r"(?:你|他|她|让你|有人)(?:会|很|真|是不是|觉得|有点)?$", before)
                and m[0]
                not in (
                    "太过分",
                    "过分了",
                    "气人",
                    "坏蛋",
                    "嫌弃",
                    "冷落",
                    "嫌我",
                    "欺负我",
                    "凶我",
                    "不理我",
                    "不爱我",
                    "不喜欢我",
                    "不疼我",
                )
            ):
                continue
            if label == "coax" and m[0] == "摸摸" and "哄" not in spoken and "我" not in spoken:
                continue
            weight = 4 if m.start() >= hinge else 1
            if label == "hurt" and re.search(r"刚.{0,8}还|转眼|却|明明", spoken):
                weight += 2
            if label == "coax" and re.search("哄|求求|嘛|好不好", spoken):
                weight += 2
            if label == "angry" and re.search("气死|生气|过分", spoken):
                weight += 1
            weights[label] = max(weights.get(label, (0, 0)), (weight, m.start()))
    if re.search("才没.{0,3}生气|才不生气", spoken) and re.search("哼|嘛|啦", spoken):
        return "shy"
    if re.search("不抱就哭|不哄我就|好不好嘛", spoken):
        return "coax"
    if re.search("难道不.{0,3}(棒|可爱|厉害|聪明)", spoken):
        return "bright"
    if weights:
        best = max(weights, key=weights.get)
        if question and best in ("bright", "shy") and not re.search("难道|怎么可能", spoken):
            return "question"
        return best
    if question:
        return "question"
    if _GENTLE.search(spoken) or re.search("别生气|不要难过|不要生气", spoken):
        return "soft"
    if _DATA.search(t):
        return "explain"
    if _THINK.search(spoken):
        return "thinking"
    return "plain"


def classify(text):
    return _direct(text)


def _sentences(part):
    # Mask quoted runs for boundary detection only. Keep the original wording
    # and offsets, including punctuation within reported speech.
    boundaries = _QUOTE.sub(lambda m: " " * len(m[0]), part)
    start = 0
    prefix = ""
    cuts = [m.end() for m in _STOP.finditer(boundaries)]
    out = []
    for end in cuts + [len(part)]:
        s = prefix + part[start:end]
        prefix = ""
        start = end
        if not s.strip():
            continue
        if len(_WORD.findall(s)) < 2 and end < len(part):
            prefix = s
        elif _WORD.search(s):
            out.append(s)
        elif out:
            out[-1] += s
    return out


def _resolve(text, mood, before, after):
    """One-step neighbours are immutable. No emotional carry-over to other replies."""
    if mood in _SOCIAL or mood in ("careful", "explain") or _NEG_EMOTION.search(text):
        return mood
    if _TOPIC.search(text) or _QUOTE.search(text):
        return mood
    if _BLUSH.search(text) and before in ("bright", "shy", "coax"):
        return "shy"
    if _ECHO.search(text):
        if before in _SOCIAL and re.search("好不好|行不行|再来|再说|可以吗|还想听|就这一次", text):
            return "coax"
        if before in ("angry", "hurt") and re.search("人家|尾巴|低下头|扭过头|真是的", text):
            return "hurt"
        if before in _SOCIAL and mood == "plain":
            return before
    if _LEAD.match(text) and mood in ("thinking", "plain"):
        if after in _SOCIAL:
            return after
        if before in _SOCIAL:
            return before
    return mood


def _shape(text, mood, before, after):
    # Preserve a natural take across a comma. If both sides have a clear
    # intention, shift at a detected pause instead of chopping through a word.
    if mood in _SOCIAL and not _TOPIC.search(text) and not _QUOTE.search(text):
        for mark in re.finditer(r"[，,；;]", text):
            left, right = text[: mark.start()], text[mark.end() :]
            size = len(_WORD.findall(left))
            if not 3 <= size <= 15 or len(_WORD.findall(right)) < 3:
                continue
            first, last = _direct(left), _direct(right)
            if (
                first not in _SOCIAL
                and before in ("bright", "shy")
                and re.search("被|夸|这么说", left)
            ):
                first = "shy"
            if (
                first not in _SOCIAL
                and last == "hurt"
                and _LEAD.match(left)
                and after in ("angry", "coax")
            ):
                first = "angry"
            if first in _SOCIAL and last in _SOCIAL and first != last:
                return SHAPES[first]._replace(turn=(size, SHAPES[last]))
    return SHAPES[mood]


def plan_reply(parts):
    """Gather neighbouring cues across the original size cuts; never join across them."""
    rows = [(i, t) for i, part in enumerate(parts) for t in _sentences(part)]
    labels = [_direct(t) for _, t in rows]
    states = ["plain"] + labels + ["plain"]
    resolved = [_resolve(t, labels[k], states[k], states[k + 2]) for k, (_, t) in enumerate(rows)]
    pending = None
    for k, (i, text) in enumerate(rows):
        before = resolved[k - 1] if k else "plain"
        after = resolved[k + 1] if k + 1 < len(resolved) else "plain"
        mood = resolved[k]
        shape = _shape(text, mood, before, after)
        if pending:
            j, previous, old = pending
            if i == j and old == shape and not shape.turn and len(previous) + len(text) <= 36:
                pending = (i, previous + text, shape)
                continue
            yield previous.strip(), old
        pending = (i, text, shape)
    if pending:
        yield pending[1].strip(), pending[2]


def phrases(text):
    yield from plan_reply([text])


class _ToneStream:
    """24 kHz PCM16. Pitch follows the local sample grid, tempo the frame hop.
    Keep a short lookahead to shape the last voiced syllable instead of the silence.
    No FFT phase reset, no buffering a whole answer, no boost over user volume.
    """

    HOP = 480
    SEARCH = 194
    TAIL = 7200

    def __init__(self, shape, speed=1.0, volume=1.0, followed=False):
        import numpy as np

        self.np = np
        self.shape = shape
        self.speed = max(0.7, min(1.5, speed * shape.rate))
        self.gain = volume * shape.level
        self.followed = followed
        self.data = np.empty(0, dtype=np.float32)
        self.base = self.pos = self.last_voice = 0
        self.peak = 0.0
        self.first_voice = None
        self.partial = b""
        self.tail = None
        self.phase = np.arange(2 * self.HOP, dtype=np.float64)
        self.fade = (0.5 - 0.5 * np.cos(np.pi * self.phase[: self.HOP] / self.HOP)).astype("f")
        self.closed = False

    def _frame(self, pos, ratio):
        # Match the end of the last frame at the new pitch, then cross-fade.
        np, h, x = self.np, self.HOP, self.data
        left = max(0, pos - self.SEARCH)
        right = min(len(x) - int(2 * h * ratio) - 2, pos + self.SEARCH)
        start = pos
        if self.tail is not None and right > left and np.max(np.abs(self.tail)) > 12:
            length = int((h - 1) * ratio) + 1
            ref = np.interp(np.arange(length) / ratio, self.phase[:h], self.tail)
            z = x[left : right + length].astype("d")
            power = np.empty(len(z) + 1)
            power[0] = 0
            np.cumsum(z * z, out=power[1:])
            score = np.correlate(z, ref, "valid")
            score /= np.sqrt((power[length:] - power[:-length] + 1.0) * (ref @ ref + 1.0))
            score -= 0.04 * ((np.arange(len(score)) + left - pos) / self.SEARCH) ** 2
            best = int(score.argmax())
            if score[best] > 0.12:
                start = left + best
        grid = start + self.phase * ratio
        i = grid.astype(np.intp)
        mix = (grid - i).astype("f")
        block = x[i] * (1 - mix) + x[i + 1] * mix
        out = block[:h]
        if self.tail is not None:
            out = out * self.fade + self.tail * (1.0 - self.fade)
        else:
            out[:72] *= np.linspace(0, 1, 72)
        self.tail = block[h:]
        return out

    def feed(self, raw=b"", final=False):
        if self.closed:
            raise ValueError("invalid prosody stream")
        raw = self.partial + raw
        self.partial = raw[len(raw) & ~1 :]
        if self.partial:
            if final:
                raise ValueError("incomplete PCM16 sample")
            raw = raw[:-1]
        np, h = self.np, self.HOP
        if raw:
            part = np.frombuffer(raw, dtype="<i2").astype("f")
            amplitude = np.abs(part)
            envelope = np.maximum.accumulate(amplitude)
            envelope = np.maximum(envelope, self.peak)
            self.peak = float(envelope[-1])
            audible = np.flatnonzero(amplitude > np.clip(envelope * 0.016, 12.0, 200.0))
            if len(audible):
                if self.first_voice is None:
                    self.first_voice = self.base + len(self.data) + int(audible[0])
                self.last_voice = self.base + len(self.data) + int(audible[-1]) + 1
            self.data = np.concatenate((self.data, part))
        total = self.base + len(self.data)
        if final:
            self.closed = True
            if not total:
                return b""
            self.data = np.pad(self.data, (0, 3 * h))
        # Anchor lookahead on speech, not packet length. Bound memory even for
        # a stalled producer that emits nothing but zeros.
        boundary = max(self.last_voice - self.TAIL, total - 48000)
        stop = int(round((total if final else boundary) / self.speed))
        frames = []
        while self.pos < stop:
            anchor = int(round(self.pos * self.speed))
            shape = self.shape
            # Smooth the last ~300 ms. Ignore a long silent tail.
            progress = 0.0
            if self.last_voice:
                span = min(float(self.TAIL), self.last_voice * 0.48)
                progress = min(1.0, max(0.0, 1.0 - (self.last_voice - anchor) / span))
                progress = progress * progress * (3.0 - 2.0 * progress)
            elapsed = max(0, anchor - (self.first_voice or 0))
            attack = max(0.0, 1.0 - elapsed / 11280.0) ** 2
            cents = (
                shape.cents
                + (shape.ending - shape.cents) * progress
                + shape.onset * attack * (1.0 - progress)
                + shape.bend * 4 * progress * (1.0 - progress)
            )
            frame = self._frame(anchor - self.base, 2.0 ** (cents / 1200.0))
            take = min(h, stop - self.pos) if final else h
            frames.append(frame[:take])
            self.pos += take
        if not final:
            trim = max(0, int(self.pos * self.speed) - self.SEARCH - 2 - self.base)
            self.data = self.data[trim:].copy()
            self.base += trim
        if not frames:
            return b""
        out = np.concatenate(frames)
        if final:
            n = min(120, len(out))
            out[-n:] *= np.linspace(1.0, 0.0, n)
        result = np.clip(out * self.gain, -32768, 32767).astype("<i2").tobytes()
        if final and self.followed and self.last_voice:
            pad = round(shape.gap * 24 - (total - self.last_voice) / self.speed)
            result += b"\x00\x00" * max(0, pad)
        return result


class SpeechStream:
    """Use the first suitably long quiet interval around the estimated clause
    boundary. Keep at most 120 ms of extra audio while looking for the turn.
    A seamless sentence with no break stays in its original voice.
    """

    BLOCK = 240
    QUIET = 10

    def __init__(self, shape, speed=1.0, volume=1.0, followed=False):
        self.stream = _ToneStream(shape, speed, volume, followed)
        self.options = (speed, volume, followed)
        self.remaining = shape.turn
        self.buffer = b""
        self.frames = 0
        self.peak = 0.0
        self.quiet = 0
        self.consumed = 0
        self.transition = None

    def feed(self, raw=b"", final=False):
        if not self.remaining:
            return self.stream.feed(raw, final)
        np = self.stream.np
        n, following = self.remaining
        self.buffer += raw
        block = self.BLOCK * 2
        keep = (self.QUIET + 1) * block
        # Every complete block is inspected once, even on odd transport splits.
        start = (self.frames * self.BLOCK * 2) - self.consumed
        for offset in range(start, len(self.buffer) - block + 1, block):
            data = np.frombuffer(self.buffer, offset=offset, count=self.BLOCK, dtype="<i2").astype(
                "f"
            )
            rms = float(np.sqrt(np.mean(data * data)))
            self.frames += 1
            self.peak = max(self.peak, rms)
            if self.frames > n * 32 + 65:
                self.remaining = ()
                break
            if self.frames < max(38, n * 10) or self.peak < 50:
                self.quiet = 0
                continue
            if rms <= max(10, min(260, self.peak * 0.03)):
                self.quiet += 1
                continue
            # A quiet tail is not a clause break. Switch only when speech
            # resumes, keeping the splice inside the last 100 ms of silence.
            if self.quiet >= self.QUIET:
                cut = offset - self.QUIET // 2 * block
                self.transition = self.frames - 1 - self.QUIET // 2
                self.stream.followed = False
                first = self.stream.feed(self.buffer[:cut], True)
                self.stream = _ToneStream(following, *self.options)
                self.remaining = ()
                rest, self.buffer = self.buffer[cut:], b""
                return first + self.stream.feed(rest, final)
            self.quiet = 0
        if final or not self.remaining:
            rest, self.buffer = self.buffer, b""
            self.remaining = ()
            return self.stream.feed(rest, final)
        drop = max(0, len(self.buffer) // block * block - keep)
        if not drop:
            return b""
        self.consumed += drop
        ready, self.buffer = self.buffer[:drop], self.buffer[drop:]
        return self.stream.feed(ready)
