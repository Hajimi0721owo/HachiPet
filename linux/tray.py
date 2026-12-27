#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""GTK3 tray icon for the GTK4 host.  GTK4 has no Gtk.StatusIcon."""
import os
import socket
import sys

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import GLib, Gtk  # noqa: E402

APP_NAME = "哈基米桌宠"


def send(path: str, command: str) -> None:
    try:
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        s.settimeout(0.4)
        s.connect(path)
        s.sendall((command + "\n").encode())
        s.close()
    except OSError:
        pass


def main() -> int:
    if len(sys.argv) != 4:
        return 2
    icon_path, socket_path, parent_text = sys.argv[1:]
    try:
        Gtk.init([])
    except Exception:
        pass
    try:
        parent = int(parent_text)
    except ValueError:
        parent = 0
    status = Gtk.StatusIcon.new_from_file(icon_path)
    status.set_tooltip_text(APP_NAME)
    status.connect("activate", lambda *_a: send(socket_path, "tray"))
    status.connect("popup-menu", lambda *_a: send(socket_path, "menu"))

    def check_parent():
        if parent:
            try:
                os.kill(parent, 0)
            except OSError:
                status.set_visible(False)
                Gtk.main_quit()
                return False
        return True

    GLib.timeout_add(1000, check_parent)
    Gtk.main()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
