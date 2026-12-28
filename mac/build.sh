#!/bin/sh
# Run from the project root. Use --trial for a separate preferences domain, --test for the automated checks.
set -eu
cd "$(dirname "$0")/.."
mode=app
flags=''
id=local.hachipet.community
if [ "${1:-}" = --trial ]; then
    shift
    mode=trial
    id="$id.trial040"
elif [ "${1:-}" = --test ]; then
    shift
    mode=test
    flags='-D SELFTEST mac/selftest.swift mac/selftest_shell.swift mac/selftest_human.swift mac/selftest_dance.swift mac/selftest_start.swift'
    id="$id.test"
fi
if [ "$#" -ne 0 ]; then
    echo 'Usage: sh mac/build.sh [--test|--trial]' >&2
    exit 2
fi
id="$id.skins"
out="build/$mode"
mkdir -p "$out"
app="$out/哈基米桌宠.app"
if [ -e "$app" ] || [ -L "$app" ]; then
    echo "Output already exists. Move the previous app before rebuilding: $app" >&2
    exit 1
fi
contents="$app/Contents"
mkdir -p "$contents/MacOS"
python3 tools/stage.py "$contents/Resources/web"
cp mac/hachiread.py "$contents/Resources/"
swiftc -j 1 -O -target "$(uname -m)-apple-macosx13.0" -module-cache-path build/modules \
    -file-prefix-map "$PWD"=. -o "$contents/MacOS/HachiPet" \
    mac/main.swift mac/reader.swift mac/startup.swift mac/agents.swift mac/scope.swift mac/hooks.swift mac/wait_menu.swift mac/menu.swift mac/presence.swift mac/screens.swift $flags
cat > "$contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>HachiPet</string>
<key>CFBundleIdentifier</key><string>$id</string>
<key>CFBundleName</key><string>哈基米桌宠</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>0.4.0</string>
<key>CFBundleVersion</key><string>400</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSUIElement</key><true/>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
codesign --force --sign - "$app"
codesign --verify --strict "$app"
echo "$app"
