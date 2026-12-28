#!/bin/sh
# Run from anywhere; builds a runnable directory at build/linux/HachiPet.
set -eu
cd "$(dirname "$0")/.."
out=build/linux
app="$out/HachiPet"
if [ -e "$app" ] || [ -L "$app" ]; then
    echo "Output already exists. Move the previous build before rebuilding: $app" >&2
    exit 1
fi
. ./linux/python.sh
"$python" - <<'PY'
try:
    import gi
    gi.require_version("Gtk", "4.0")
    gi.require_version("GdkX11", "4.0")
    gi.require_version("WebKit", "6.0")
    from gi.repository import Gtk, GdkX11, WebKit  # noqa: F401
except Exception as exc:
    raise SystemExit("缺少 GTK4/WebKitGTK 6.0 Python 绑定：sudo apt install python3-gi gir1.2-gtk-4.0 gir1.2-webkit-6.0（%s）" % exc)
PY
NO_AT_BRIDGE=1 "$python" - <<'PY'
try:
    import gi
    gi.require_version("Gtk", "3.0")
    from gi.repository import Gtk  # noqa: F401
except Exception as exc:
    raise SystemExit("托盘小进程需要 GTK3 绑定：sudo apt install python3-gi gir1.2-gtk-3.0（%s）" % exc)
PY
mkdir -p "$out"
"$python" tools/stage.py "$app/web"
cp linux/hachipet.py linux/agents.py linux/tray.py "$app/"
cp linux/python.sh "$app/"
cat > "$app/HachiPet" <<'EOF'
#!/bin/sh
set -eu
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
. "$DIR/python.sh"
exec "$python" "$DIR/hachipet.py" "$@"
EOF
chmod +x "$app/HachiPet"
echo "$app/HachiPet"
