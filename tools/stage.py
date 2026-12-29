"""Stage the same three skins, speech clips and notices for both native shells."""
import argparse
import json
import stat
from pathlib import Path
from shutil import copyfile

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
CODE = "index.html acts.js body.js brain.js buddy.js dance.js doll.js draw.js fx.js gl.js grow.js pet.js rain.js ride.js skins.js skits.js sound.js toy.js ui.js".split()
FISH = ["eat_a", "eat_b", "eat_c"]
HUMAN_SKITS = {
    "eat": FISH,
    "stretch": ["stretch"],
    "spin": ["stand", "spin_a", "spin_b", "spin_c", "pose"],
    "doze": ["doze", "startle"],
    "game": ["game_a", "game_b"],
    "magic": ["magic_a", "magic_b"],
    "blow": ["blow"],
}
DRAGON_DOLL_SKITS = {
    "eat": FISH,
    "bath": ["bath_a", "bath_b"],
    "stretch": ["stretch"],
    "spin": ["stand", "spin_a", "spin_b", "spin_c", "pose"],
    "doze": ["doze", "startle"],
    "game": ["game_a", "game_b"],
    "magic": ["magic_a", "magic_b"],
    "blow": ["blow"],
}
SKITS = {
    "anime": {"eat": FISH, "bath": ["bath_a", "bath_b"]},
    "tang": {"dance": []},
    "human": HUMAN_SKITS,
    "gpt": {"eat": FISH, "bath": ["bath_a", "bath_b"]},
    "gpt_doll": DRAGON_DOLL_SKITS,
    "gpt_human": DRAGON_DOLL_SKITS,
    "fish": {
        "eat": FISH,
        "bath": ["bath_a", "bath_b"],
        "stretch": ["stretch"],
        "spin": ["stand", "spin_a", "spin_b", "spin_c", "pose"],
        "doze": ["doze", "startle"],
        "game": ["game_a", "game_b"],
        "magic": ["magic_a", "magic_b"],
        "blow": ["blow"],
    },
}
VOICE = "done_a done_b long_a hang_a pop_a pop_b panic_a hug_a wake_a poke_a".split()
VOICE_SKIT = "eat_a bath_a stretch_a spin_a doze_a game_a magic_a blow_a".split()
VOICE_DOLL = "shy_a pout_a dizzy_a hide_a".split()
VOICE_BUDDY = "visit_a win_a lose_a cuddle_a laser_a laser_paw_a ball_a pepper_a".split()
VOICE_RIDE_CAT = (
    "ride_0_ask ride_0_trans ride_1_ask ride_1_trans ride_2_ask ride_2_trans "
    "ride_3_ask ride_3_trans ride_4_ask ride_4_trans ride_5_ask ride_5_trans "
    "ride_6_ask ride_6_trans ride_7_ask ride_7_trans ride_8_ask ride_8_trans "
    "ride_9_ask ride_9_trans ride_10_ask ride_10_trans ride_11_ask ride_11_trans "
    "ride_12_ask ride_12_trans ride_13_ask ride_13_trans"
).split()
VOICE_RIDE_DRAGON = (
    "ride_0_raw ride_0_wtf ride_1_raw ride_1_wtf ride_2_raw ride_2_wtf "
    "ride_3_raw ride_3_wtf ride_4_raw ride_4_wtf ride_5_raw ride_5_wtf "
    "ride_6_raw ride_6_wtf ride_7_raw ride_7_wtf ride_8_raw ride_8_wtf "
    "ride_9_raw ride_9_wtf ride_10_raw ride_10_wtf ride_11_raw ride_11_wtf "
    "ride_12_raw ride_12_wtf ride_13_raw ride_13_wtf"
).split()
VOICE_CAT_EXTRA = VOICE_SKIT + VOICE_DOLL + VOICE_BUDDY + VOICE_RIDE_CAT
VOICE_EXTRA = {
    "gpt": VOICE_SKIT + VOICE_DOLL + VOICE_BUDDY + VOICE_RIDE_DRAGON,
    "fish": VOICE_SKIT + VOICE_BUDDY,
}
POSES = "ball_a ball_b hang laser_a laser_b noodle_free noodle_held noodle_panic noodle_reach noodle_work sit sit_happy sit_hug sit_sleep spicy_a spicy_b toy_fish".split()
HUMAN = "ball_a ball_b dizzy held_a held_b hide laser_a laser_b lazy_a lazy_b pout reach shy sit sit_blink sit_happy sit_hug sit_sleep spicy_a spicy_b stand startle toy_fish work_a work_b".split()      # 人形不变长，没有长条图
DOCUMENTS = [
    "LICENSE", "VOICE_LICENSE.md", "ARTWORK_LICENSE.md", "LICENSES/CC-BY-NC-SA-4.0.txt",
    "AGENTS.md", "CHANGELOG.md", "WAIT_AI.txt", "GUIDE.md", "PAIRING.md", "tools/hachipet_hook.py", "tools/hook_config.py",
    "tools/setup.py", "tools/skill-template.md",
    "RELEASING.md", "NOTICE.md", "README.md", "BUILD.md", "CONTRIBUTING.md", "BRIDGE.md",
    "docs/cover.png", "docs/cover.webp", "docs/skins.webp", "docs/watch-ai.webp", "docs/watch-ai-dark.webp",
]


def check_path(path):
    """Reject links and Windows junctions before reading or creating build files."""
    path = path.absolute()
    try:
        parts = path.relative_to(ROOT).parts
    except ValueError:
        raise SystemExit("Build files must stay inside the project.")
    current = ROOT
    for part in parts:
        if part == "..":
            raise SystemExit("Invalid build directory.")
        current /= part
        try:
            info = current.lstat()
        except FileNotFoundError:
            return
        if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise SystemExit("Unexpected link or junction.")


def checked_file(root, relative):
    path = root / relative
    check_path(path)
    if not path.is_file():
        raise SystemExit(f"Missing file or unexpected link: {relative}")
    return path


def dance_files():
    index = "art/tang/dance.json"
    info = json.loads(checked_file(WEB, index).read_text(encoding="utf-8"))
    sizes = info["size"]
    part = info["part"]
    if (len(sizes), len(info["at"]), len(info["shape"]), part, info["frames"]) != (478, 478, 478, 60, 507):
        raise SystemExit("Invalid dance index.")
    yield index
    for start in range(0, len(sizes), part):
        name = f"art/tang/dance{start // part}.bin"
        data = checked_file(WEB, name).read_bytes()
        offset = 0
        for size in sizes[start:start + part]:
            frame = data[offset:offset + size]
            if (size < 12 or len(frame) != size or frame[:4] != b"RIFF" or
                    frame[8:12] != b"WEBP" or int.from_bytes(frame[4:8], "little") != size - 8):
                raise SystemExit("Invalid dance frame.")
            offset += size
        if offset != len(data):
            raise SystemExit("Unexpected extra dance data.")
        yield name


def stage_files(target):
    assets = CODE + [f"voice/{name}.m4a" for name in VOICE + VOICE_CAT_EXTRA]
    for voice_char in ("gpt", "fish"):
        assets.extend(f"voice/{voice_char}/{name}.m4a" for name in VOICE + VOICE_EXTRA[voice_char])
    for skin in SKITS:
        poses = HUMAN if skin in ("human", "gpt_doll", "gpt_human") else POSES + (["sit_blink"] if skin != "tang" else [])
        info = f"art/{skin}/art.json"
        cfg = json.loads(checked_file(WEB, info).read_text(encoding="utf-8"))
        if sorted(cfg["images"]) != sorted(poses):
            raise SystemExit(f"Unexpected pose list for {skin}")
        drawn = {name: skit["images"] for name, skit in cfg.get("skits", {}).items()}
        if drawn != SKITS[skin]:
            raise SystemExit(f"Unexpected skit list for {skin}")
        poses = list(dict.fromkeys(poses + [image for skit in cfg.get("skits", {}).values() for image in skit["images"]]))
        assets.append(info)
        assets.extend(f"art/{skin}/{pose}.png" for pose in poses)
        packed = {key: skit["pack"] for key, skit in cfg.get("skits", {}).items() if "pack" in skit}
        if packed != ({"dance": "dance"} if skin == "tang" else {}):
            raise SystemExit("Unexpected dance package.")
    for ride_pack in ("anime_gpt", "anime_gpt_doll", "anime_gpt_human", "human_gpt", "human_gpt_doll", "human_gpt_human"):
        assets.append(f"art/ride/{ride_pack}/art.json")
        assets.extend(f"art/ride/{ride_pack}/{pose}.png" for pose in ("walk_a", "walk_b", "trans", "wtf"))
    assets.extend(dance_files())
    files = [(checked_file(WEB, name), target / name) for name in assets]
    files.extend((checked_file(ROOT, name), target.parent / name) for name in DOCUMENTS)
    return files


def stage(target):
    check_path(target)
    if target.exists():
        raise SystemExit("Choose a fresh build directory.")
    files = stage_files(target)
    for _, dest in files:
        check_path(dest)
        if dest.exists():
            raise SystemExit(f"Output exists: {dest.name}")
    for src, dest in files:
        dest.parent.mkdir(exist_ok=True, parents=True)
        copyfile(src, dest)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("destination", type=Path)
    try:
        stage(parser.parse_args().destination)
    except (OSError, ValueError, KeyError, TypeError):
        raise SystemExit("Cannot stage resources. Check the manifest, permissions and build directory.")
