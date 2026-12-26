"""Preview by default. Only modify named project files after a matching reviewed plan."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import runpy
import stat
import sys
import tempfile

HERE = Path(__file__).resolve().parent
CLIENTS = {
    "codex": (".codex/hooks.json", ".agents", "Codex", "Bash"),
    "claude": (".claude/settings.local.json", ".claude", "Claude Code", "Bash 或兼容 PowerShell"),
    "ant": (".agents/hooks.json", ".agents", "Antigravity", "run_command"),
}


class Conflict(Exception):
    pass


def require(ok, reason="conflict"):
    if not ok:
        raise Conflict(reason)


def digest(data):
    return hashlib.sha256(data).hexdigest() if data is not None else "-"


def safe(path):
    for entry in [*reversed(path.parents), path]:
        try:
            info = entry.lstat()
        except FileNotFoundError:
            break
        require(not stat.S_ISLNK(info.st_mode) and not (
            getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT), "link")
        if entry != path:
            require(stat.S_ISDIR(info.st_mode), "parent")


def read(path):
    safe(path)
    if not path.exists():
        return None
    info = path.stat()
    require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_size <= 4_194_304, "file")
    return path.read_bytes()


def unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate_key")
        result[key] = value
    return result


def decode(data):
    obj = json.loads(data.decode("utf-8-sig"), object_pairs_hook=unique)
    require(isinstance(obj, dict), "json_object")
    return obj


def encode(doc, original=b""):
    raw = json.dumps(doc, ensure_ascii=False, indent=2, allow_nan=False).encode() + b"\n"
    if b"\r\n" in original:
        raw = raw.replace(b"\n", b"\r\n")
    if original.startswith(b"\xef\xbb\xbf"):
        raw = b"\xef\xbb\xbf" + raw
    return raw


def skill(source, relative):
    _, _, title, tool = CLIENTS[source]
    text = read(HERE/"skill-template.md").decode()
    values = {"KEY": source, "TITLE": title, "TOOL": tool, "SCRIPT": relative.as_posix(),
              "PYTHON": "python" if sys.platform == "win32" else "python3"}
    for key, value in values.items():
        text = text.replace("@" + key + "@", value)
    return text.encode()


def inspect_source(root, source, remove, snippet):
    path, location, _, _ = CLIENTS[source]
    folder = Path(location)/"skills"/("hachipet-" + source)
    script = folder/"scripts/hachipet_hook.py"
    info = folder/"install.json"
    assets = {script: read(HERE/"hachipet_hook.py"), folder/"SKILL.md": skill(source, script)}
    require(all(assets.values()), "missing_tool")
    group = snippet(source, sys.executable, str(root/script), sys.platform == "win32")
    events = group["hachipet" if source == "ant" else "hooks"]
    original = read(root/path)
    config = decode(original) if original is not None else {}
    relevant = config if source == "ant" else config.get("hooks", {})
    marker = read(root/info)
    installed = marker is not None
    if installed:
        meta = decode(marker)
        require(meta.get("version") == 3 and meta.get("source") == source and
                type(meta.get("new")) is bool and type(meta.get("newHooks")) is bool and
                isinstance(meta.get("added"), list) and set(meta["added"]) <= set(events), "ownership")
        for name, expected in assets.items():
            require(read(root/name) == expected, "modified_skill")
    else:
        require(not (root/folder).exists(), "skill_exists")
        meta = {"version": 3, "source": source, "new": original is None,
                "newHooks": "hooks" not in config, "added": []}
    if source == "ant":
        if installed:
            require(config.get("hachipet") == events, "modified_hook")
            if remove:
                del config["hachipet"]
        else:
            require("hachipet" not in config, "existing_hook")
            if not remove:
                config["hachipet"] = events
    else:
        hooks = config.get("hooks", {})
        require(isinstance(hooks, dict), "hook_shape")
        for event, groups in events.items():
            current = hooks.get(event, [])
            require(isinstance(current, list), "hook_shape")
            if installed:
                require(current.count(groups[0]) == 1, "modified_hook")
                if remove:
                    current.remove(groups[0])
                    if not current and event in meta["added"]:
                        del hooks[event]
            elif not remove:
                if event not in hooks:
                    meta["added"].append(event)
                hooks.setdefault(event, []).extend(groups)
        if hooks or not meta["newHooks"]:
            config["hooks"] = hooks
        else:
            config.pop("hooks", None)
    # Each registration contributes exactly one command per declared event.
    # Compare before installing or after removing, including extra Ant groups.
    if not installed:
        relevant = decode(original) if original is not None else {}
        if source != "ant":
            relevant = relevant.get("hooks", {})
    text = json.dumps(relevant).lower()
    expected = len(events) if installed and not remove else 0
    require("antigravity.py" not in text and "antigravity_hook.py" not in text, "legacy_hook")
    require(text.count("hachipet_hook.py") == expected, "duplicate_or_legacy_hook")

    changed = installed == remove
    entries = {}
    assets[info] = marker if installed else encode(meta)
    for name, value in assets.items():
        entries[name] = (value if installed else None, None if remove else value)
    updated = original
    if changed:
        updated = None if remove and meta["new"] and not config else encode(config, original or b"")
    entries[Path(path)] = (original, updated)
    operation = "unchanged"
    if changed:
        operation = "remove" if remove else "add"
    print(source, operation, path, folder.as_posix(), ",".join(events))
    if changed:
        print("  Command: <current Python> -I -S -B <project>/" + script.as_posix(), source,
              "[--stop for Stop]" if source == "ant" else "")
        print("  SHA256 script", digest(assets[script]), "SKILL.md", digest(assets[folder/"SKILL.md"]))
    return entries


def plan(root, sources, remove):
    safe(root)
    require(root.is_dir() and root.parent != root, "project")
    helper = HERE/"hook_config.py"
    require(read(helper), "missing_tool")
    snippet = runpy.run_path(str(helper))["snippet"]
    entries = {}
    for source in sorted(set(sources)):
        entries.update(inspect_source(root, source, remove, snippet))
    fingerprint = [[str(key), digest(before), digest(after)] for key, (before, after) in entries.items()]
    token = digest(encode([str(root), remove, fingerprint]))
    changes = {key: pair for key, pair in entries.items() if pair[0] != pair[1]}
    return token, changes


def put(path, expected, data):
    require(read(path) == expected, "changed_during_apply")
    if data is None:
        path.unlink()
        return
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    safe(path)
    fd, name = tempfile.mkstemp(prefix=".pet-", dir=path.parent)
    temp = Path(name)
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
        if expected is not None:
            temp.chmod(stat.S_IMODE(path.stat().st_mode))
        require(read(path) == expected, "changed_during_apply")
        os.replace(temp, path)
    finally:
        if temp.exists():
            temp.unlink()


def apply(root, changes, backup):
    require(root != backup and root not in backup.parents and backup not in root.parents, "backup_outside")
    safe(backup)
    require(not backup.exists() and backup.parent.is_dir(), "new_private_backup")
    backup.mkdir(mode=0o700)
    manifest = {}
    for path, (before, after) in changes.items():
        require(read(root/path) == before, "preview_stale")
        manifest[path.as_posix()] = {"before": digest(before), "after": digest(after)}
        if before is not None:
            put(backup/path, None, before)
            require(read(backup/path) == before, "backup_failed")
    put(backup/"manifest.json", None, encode(manifest))
    done = []
    # Enable only after scripts exist. On removal, detach commands first.
    def order(item):
        path, (_, after) = item
        config = path.as_posix() in {spec[0] for spec in CLIENTS.values()}
        if not config:
            return 1
        removing = any(pair[1] is None for pair in changes.values())
        return 0 if removing else 2

    try:
        for path, (before, after) in sorted(changes.items(), key=order):
            put(root/path, before, after)
            done.append(path)
            require(read(root/path) == after, "verify")
    except Exception:
        errors = False
        for path in reversed(done):
            before, after = changes[path]
            try:
                put(root/path, after, before)
            except Exception:
                errors = True
        raise Conflict("backup_needed" if errors else "rolled_back")
    finally:
        for path in changes:
            if path.name == "install.json":
                for folder in (root/path.parent/"scripts", root/path.parent):
                    try:
                        safe(folder)
                        folder.rmdir()  # Only empty managed skill directories.
                    except (OSError, Conflict):
                        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--project", type=Path, required=True)
    parser.add_argument("sources", nargs="+", choices=sorted(CLIENTS))
    parser.add_argument("--remove", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--apply", metavar="REVIEWED_SHA256")
    parser.add_argument("--backup", type=Path)
    args = parser.parse_args()
    require(not (args.check and args.apply), "choose_check_or_apply")
    require(bool(args.apply) == bool(args.backup), "review_plan_and_backup")
    root = Path(os.path.abspath(args.project))
    token, changes = plan(root, args.sources, args.remove)
    if args.apply and changes:
        require(token == args.apply, "review_plan_and_backup")
    if not changes:
        print("OK no changes")
        return 0
    if args.check:
        print("Not in requested state")
        return 1
    if not args.apply:
        print("Preview only. Plan", token)
        return 0
    apply(root, changes, Path(os.path.abspath(args.backup)))
    print("OK verified files", len(changes))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Conflict as error:
        sys.exit("STOP " + str(error))
    except Exception:
        sys.exit("STOP invalid JSON, unsafe path or I/O failure. Check the private backup.")
