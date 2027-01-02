"""Build an unsigned preview with the Android SDK. No art or signing defaults."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent
WEB = ROOT.parent / "web"
MODULES = ("grow", "acts", "body", "toy", "brain", "draw", "gl", "doll", "fx", "skits")
SKINS = ("anime", "tang", None, "human")


def bundle():
    # Expose named exports in dependency order for file:///android_asset.
    # Each module retains its own lexical scope. No desktop host or hooks.
    parts = []
    for name in MODULES:
        src = (WEB / (name + ".js")).read_text("utf8")
        names = re.findall(r"^export (?:class|const|function) (\w+)", src, re.M)
        src = re.sub(r"^import \{.*?\} from .*?;$", "", src, flags=re.M)
        src = re.sub(r"^export ", "", src, flags=re.M)
        fields = "{" + ",".join(names) + "}"
        parts.append(f"const {fields}=(()=>{{\n{src}\nreturn {fields};\n}})();")
    return "\n".join(parts)


def resources(folder):
    configs = [None] * len(SKINS)
    files = {}
    if folder:
        for index, name in enumerate(SKINS):
            if not name or (index and not (folder / name).exists()):
                continue
            path = folder / name
            cfg = json.loads((path / "art.json").read_text("utf8"))
            cfg.get("skits", {}).pop("dance", None)
            keys = set(cfg["images"])
            for action in cfg.get("skits", {}).values():
                keys.update(action["images"])
            # Compare names only. Never copy the reference artwork or its coordinates.
            reference = json.loads((WEB / "art" / name / "art.json").read_text("utf8"))
            expected = set(reference["images"])
            for action, data in reference.get("skits", {}).items():
                if action != "dance":
                    expected.update(data["images"])
                    if action not in cfg.get("skits", {}):
                        raise ValueError(f"Missing action: {action}")
            if keys != expected:
                raise ValueError(f"Incomplete skin: {name}")
            for key in sorted(keys):
                if not re.fullmatch("[a-z_]+", key):
                    raise ValueError("Invalid image name")
                image = path / (key + ".png")
                with image.open("rb") as f:
                    if f.read(8) != b"\x89PNG\r\n\x1a\n":
                        raise ValueError(f"Not PNG: {key}")
                files[name + "/" + image.name] = image
            configs[index] = cfg
    # Data only. Never concatenate external JSON into executable JavaScript.
    return files, json.dumps(configs, ensure_ascii=True)


def run(*args):
    subprocess.run([str(x) for x in args], check=True, cwd=ROOT)


def build(args):
    files, configs = resources(args.art)
    output = ROOT / "build"
    output.mkdir(exist_ok=True)
    java = args.jdk / "bin"
    with tempfile.TemporaryDirectory(dir=output) as tmp:
        stage = Path(tmp)
        classes = stage / "classes"
        classes.mkdir()
        apk = stage / "preview-unsigned.apk"
        run(args.aapt2, "link", "-I", args.platform, "--manifest", "AndroidManifest.xml", "-o", apk)
        run(java / "javac", "-J-XX:ActiveProcessorCount=1", "-J-Xmx256m", "--release", "8",
            "-encoding", "UTF-8", "-cp", args.platform, "-d", classes, *sorted((ROOT / "src").glob("*.java")))
        run(java / "java", "-XX:ActiveProcessorCount=1", "-Xmx256m", "-cp", args.d8,
            "com.android.tools.r8.D8", "--release", "--min-api", "26", "--thread-count", "1",
            "--lib", args.platform, "--output", stage, *sorted(classes.rglob("*.class")))
        with zipfile.ZipFile(apk, "a", compression=zipfile.ZIP_DEFLATED) as z:
            z.write(stage / "classes.dex", "classes.dex")
            z.writestr("assets/original.js", bundle())
            z.writestr("assets/skins.json", configs)
            for item in ("index.html", "screen.js", "play.js"):
                z.write(ROOT / "assets" / item, "assets/" + item)
            for item in ("LICENSE", "NOTICE.md", "ARTWORK_LICENSE.md", "VOICE_LICENSE.md",
                         "LICENSES/CC-BY-NC-SA-4.0.txt"):
                z.write(ROOT.parent / item, "assets/" + item)
            for key, path in files.items():
                z.write(path, "assets/" + key)
        apk.replace(output / apk.name)
        print(f"Built build/{apk.name} with {len(files)} images")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for option in ("jdk", "aapt2", "platform", "d8"):
        parser.add_argument("--" + option, type=Path, required=True)
    parser.add_argument("--art", type=Path, help="Optional trusted v0.4.0 skin directory")
    args = parser.parse_args()
    for opt, path in vars(args).items():
        if path:
            setattr(args, opt, path.resolve())
    build(args)
