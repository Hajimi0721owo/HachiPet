"""Only synthetic project trees. Run from the source root with Python -I -S -B."""
import contextlib
import hashlib
import io
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

SETUP = Path(__file__).resolve().with_name("setup.py")
SOURCES = ["codex", "claude", "ant"]
SECRET = "synthetic-private-value"


def files(root):
    return {p.relative_to(root): p.read_bytes() for p in root.rglob("*") if p.is_file()}


def main(work):
    root = work / "Project with spaces"
    root.mkdir()
    base = [sys.executable, "-I", "-S", "-B", str(SETUP), "--project", str(root)]

    def run(*args, fail=False):
        task = subprocess.run([*base, *args], capture_output=True, timeout=6)
        text = (task.stdout + task.stderr).decode()
        assert (task.returncode != 0) == fail, text
        assert all(s not in text for s in (str(work), SECRET, "Traceback"))
        return text

    def preview(*sources):
        before = files(root)
        message = run(*sources)
        assert files(root) == before and "Preview only" in message
        token = message.split()[-1]
        assert len(token) == 64
        return token

    def change(name, *sources):
        token = preview(*sources)
        dest = work/name
        before = files(root)
        run(*sources, "--apply", token, "--backup", dest)
        after = files(root)
        manifest = json.loads((dest/"manifest.json").read_bytes())
        for key, pair in manifest.items():
            path = Path(key)
            if path in before:
                assert before[path] == (dest/path).read_bytes()
            for data, label in [(before, "before"), (after, "after")]:
                expected = hashlib.sha256(data[path]).hexdigest() if path in data else "-"
                assert pair[label] == expected
        assert "no changes" in run(*sources, "--check")
        assert "no changes" in run(*sources, "--apply", token, "--backup", dest)
        assert files(root) == after

    change("first", *SOURCES, "codex")
    index = root/".codex/hooks.json"
    codex = json.loads(index.read_bytes())["hooks"]
    assert len(codex) == 5 and all(len(groups) == 1 for groups in codex.values())
    assert len(json.loads((root/".claude/settings.local.json").read_bytes())["hooks"]) == 6
    assert len(json.loads((root/".agents/hooks.json").read_bytes())["hachipet"]) == 5
    original = files(root)
    change("one", "claude", "--remove")
    assert files(root) == {path: data for path, data in original.items() if path.parts[0] != ".claude"}
    change("rest", *SOURCES, "--remove")
    assert files(root) == {}
    print("OK empty project, three skills, idempotent install/remove, selected uninstall, private backup")

    ant = root/".agents/hooks.json"
    claude = root/".claude/settings.local.json"
    kept = {"hooks": {"Stop": [{"hooks": [{"type": "command", "command": SECRET}]}],
                      "Interrupt": []}, "other": [SECRET, 123]}
    index.write_bytes(b"\xef\xbb\xbf" + json.dumps(kept).encode() + b"\r\n")
    ant.write_text(json.dumps({"another": {"Stop": []}}), encoding="utf-8")
    claude.write_text(json.dumps({"permissions": {"allow": [SECRET]}}), encoding="utf-8")
    stale = preview(*SOURCES)
    ant.write_bytes(ant.read_bytes() + b"\n")
    before = files(root)
    run(*SOURCES, "--apply", stale, "--backup", work/"stale", fail=True)
    run(*SOURCES, "--apply", preview(*SOURCES), "--backup", root/"oops", fail=True)
    assert files(root) == before and not (work/"stale").exists()
    change("joined", *SOURCES)
    assert index.read_bytes().startswith(b"\xef\xbb\xbf") and b"\r\n" in index.read_bytes()
    assert json.loads(index.read_bytes())["hooks"]["Stop"][0] == kept["hooks"]["Stop"][0]
    skill = root/".agents/skills/hachipet-codex/SKILL.md"
    pristine = skill.read_bytes()
    skill.write_bytes(pristine + b"\n")
    run("codex", "--remove", fail=True)
    skill.write_bytes(pristine)
    settings = json.loads(claude.read_bytes())
    settings["model"] = SECRET
    claude.write_text(json.dumps(settings), encoding="utf-8")
    change("left", *SOURCES, "--remove")
    assert json.loads(index.read_bytes()) == kept
    assert json.loads(ant.read_bytes()) == {"another": {"Stop": []}}
    assert json.loads(claude.read_bytes()) == {"permissions": {"allow": [SECRET]}, "model": SECRET}
    print("OK preserve custom settings, unrelated hooks, later edits, BOM and CRLF, stale plan, safe output")

    for data in [b"{} trailing", b'{"hooks":{},"hooks":{}}', b'{"hooks":[]}',
                 b'{"hooks":{"Stop":[{"command":"hachipet_hook.py"}]}}']:
        index.write_bytes(data)
        run("codex", fail=True)
        assert index.read_bytes() == data
    index.unlink()
    if sys.platform != "win32":
        index.symlink_to(ant)
        assert "link" in run("codex", fail=True)
        index.unlink()
    skill.parent.mkdir()
    assert "skill_exists" in run("codex", fail=True)
    skill.parent.rmdir()
    print("OK reject malformed, duplicate, legacy and conflicting entries")

    # Fail after at least one config has changed, then verify byte-for-byte rollback.
    before = files(root)
    api = runpy.run_path(str(SETUP))
    with contextlib.redirect_stdout(io.StringIO()):
        _, changes = api["plan"](root, SOURCES, False)
    real_put = api["put"]

    def inject(path, expected, data):
        if path == index:
            raise OSError("fixture")
        real_put(path, expected, data)

    api["apply"].__globals__["put"] = inject
    try:
        api["apply"](root, changes, work/"recovery")
        raise AssertionError("expected failed write")
    except api["Conflict"] as error:
        assert str(error) == "rolled_back"
    assert files(root) == before
    preview(*SOURCES)
    print("OK interrupted merge rolls back all modified files, retry possible")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Assertions required.")
    Path("build").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir="build") as folder:
        main(Path(folder).resolve())
