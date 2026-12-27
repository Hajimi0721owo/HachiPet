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
python3 - <<'PY'
try:
    import gi
    gi.require_version("Gtk", "3.0")
    gi.require_version("WebKit2", "4.1")
    from gi.repository import Gtk, WebKit2  # noqa: F401
except Exception as exc:
    raise SystemExit("缺少 GTK3/WebKit2GTK Python 绑定：sudo apt install python3-gi gir1.2-webkit2-4.1（%s）" % exc)
PY
mkdir -p "$out"
python3 tools/stage.py "$app/web"
cp linux/hachipet.py linux/agents.py "$app/"
cat > "$app/HachiPet" <<'EOF'
#!/bin/sh
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec python3 "$DIR/hachipet.py" "$@"
EOF
chmod +x "$app/HachiPet"
echo "$app/HachiPet"
