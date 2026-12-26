"""Offline Windows build inputs. Read only four named files from the fixed SDK."""
import argparse
from io import BytesIO
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

from stage import ROOT, check_path, stage

PACKAGE = ROOT / "win/obj/webview2.nupkg"
EXPECTED = "911a472128c82ac8baa0c486c23342cc9dd6e7dc50d754e676726642ca065c60"
FILES = {
    "lib/net462/Microsoft.Web.WebView2.Core.dll": "Microsoft.Web.WebView2.Core.dll",
    "runtimes/win-x64/native/WebView2Loader.dll": "WebView2Loader.dll",
    "LICENSE.txt": "WebView2-LICENSE.txt",
    "NOTICE.txt": "WebView2-NOTICE.txt",
}


def sdk_files():
    check_path(PACKAGE)
    data = PACKAGE.read_bytes() if PACKAGE.is_file() else b""
    if sha256(data).hexdigest() != EXPECTED:
        raise SystemExit("Expected verified Microsoft.Web.WebView2 1.0.3650.58. See BUILD.md.")
    with ZipFile(BytesIO(data)) as package:
        return {name: package.read(source) for source, name in FILES.items()}


def build_inputs(destination):
    check_path(destination)
    sdk = sdk_files()
    destination.mkdir(parents=True, exist_ok=False)
    for name, data in sdk.items():
        (destination / name).write_bytes(data)
    stage(destination / "web")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("destination", type=Path)
    try:
        build_inputs(parser.parse_args().destination)
    except (OSError, ValueError, KeyError, TypeError):
        raise SystemExit("Cannot stage the Windows build. Check inputs and choose a fresh output directory.")
