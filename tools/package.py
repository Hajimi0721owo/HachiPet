"""Verify a clean normal build. Only verified bytes enter an optional offline ZIP."""
import argparse
import plistlib
import stat
import subprocess
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from stage import ROOT, check_path, stage_files
from win_stage import sdk_files


def expected_files(platform):
    windows = platform == "windows"
    folder = ROOT / ("win/build/app" if windows else "build/app")
    base = folder if windows else folder / "哈基米桌宠.app/Contents"
    resources = base if windows else base / "Resources"
    expected = {dest: src.read_bytes() for src, dest in stage_files(resources / "web")}
    if windows:
        expected.update({base / name: data for name, data in sdk_files().items()})
        executable = base / "HachiPet.exe"
    else:
        executable = base / "MacOS/HachiPet"
        helper = ROOT / "mac/hachiread.py"
        check_path(helper)
        expected[resources / helper.name] = helper.read_bytes()
        expected[base / "Info.plist"] = None
        expected[base / "_CodeSignature/CodeResources"] = None
    expected[executable] = None
    return folder, expected, executable


def checked_build(platform):
    folder, expected, executable = expected_files(platform)
    check_path(folder)
    files = {}
    names = {path.relative_to(folder).as_posix(): path for path in expected}
    directories = {parent for path in expected for parent in path.parents}

    def inspect(directory):
        for path in directory.iterdir():
            check_path(path)
            info = path.lstat()
            if stat.S_ISDIR(info.st_mode) and path in directories:
                inspect(path)
                continue
            name = path.relative_to(folder).as_posix()
            if name not in names or not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                raise SystemExit("Unexpected build entry. Start from a clean normal build.")
            data = path.read_bytes()
            reference = expected[names[name]]
            if reference is not None and data != reference:
                raise SystemExit("Staged content differs from the source or SDK. Rebuild.")
            files[name] = data

    inspect(folder)
    if files.keys() != names.keys():
        raise SystemExit("Incomplete build.")
    program = executable.relative_to(folder).as_posix()
    binary = files[program]
    # Reject accidental local source paths and debug references. This is not authentication.
    markers = (".pdb", "/Users/", ":\\Users\\", str(ROOT))
    if b"RSDS" in binary or any(marker.encode(encoding) in binary
                                 for marker in markers for encoding in ("utf-8", "utf-16-le")):
        raise SystemExit("Unexpected local or debug reference. Inspect compiler settings.")
    if platform == "windows":
        if (not binary.startswith(b"MZ") or b"HachiPet.Desktop.App" not in binary
                or b"HachiPet.SelfTest.Only" in binary):
            raise SystemExit("Expected a normal Windows binary.")
    else:
        info = plistlib.loads(files["哈基米桌宠.app/Contents/Info.plist"])
        if info.get("CFBundleIdentifier") != "local.hachipet.community.skins":
            raise SystemExit("Expected the normal Mac app.")
        result = subprocess.run(["/usr/bin/codesign", "--verify", "--strict", str(executable.parents[2])],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if result.returncode:
            raise SystemExit("Mac signature check failed.")
    return files, program


def write_archive(platform, files, program):
    # No source timestamps, local file attributes, alternate streams or extra folders.
    data = BytesIO()
    with ZipFile(data, "w") as archive:
        for name, contents in sorted(files.items()):
            item = ZipInfo(name)
            item.create_system = 3
            item.external_attr = (0o100755 if name == program else 0o100644) << 16
            archive.writestr(item, contents, compress_type=ZIP_DEFLATED)
    output = ROOT / "dist" / ("HachiPet-" + platform + ".zip")
    check_path(output)
    output.parent.mkdir(exist_ok=True)
    with output.open("xb") as stream:
        stream.write(data.getvalue())
    print(output.relative_to(ROOT).as_posix())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("platform", choices=["mac", "windows"])
    parser.add_argument("--zip", action="store_true")
    args = parser.parse_args()
    try:
        files, program = checked_build(args.platform)
        print("Checked", args.platform, len(files), "files")
        if args.zip:
            write_archive(args.platform, files, program)
    except (OSError, ValueError, TypeError, KeyError, plistlib.InvalidFileException):
        raise SystemExit("Cannot verify or package build. Check inputs and choose a fresh output.")
