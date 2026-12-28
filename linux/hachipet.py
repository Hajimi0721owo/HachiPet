#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""哈基米桌宠 · Linux 外壳。

沿用共享 web/ 页面和 BRIDGE.md 协议。透明全屏窗口 + GTK4/WebKitGTK 6.0，
只有宠物矩形接收鼠标，其余区域点击穿透。系统为 GNOME Wayland 时用 XWayland
（能定位/置顶/塑形）；Hook 接入走 ~/.cache/hachipet 下的私有 FIFO。
"""
from __future__ import annotations

import ctypes
import fcntl
import json
import os
import socket
import stat
import subprocess
import sys
import time
import warnings
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Optional

warnings.filterwarnings("ignore", category=DeprecationWarning)

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
WEB = ROOT / "web"
if not (WEB / "index.html").is_file() and (HERE / "web" / "index.html").is_file():
    WEB = HERE / "web"
    ROOT = HERE

# GNOME Wayland 不允许普通客户端定位/置顶/塑形窗口；用 XWayland 的 X11 后端。
if os.environ.get("XDG_SESSION_TYPE", "").lower() == "wayland":
    os.environ["GDK_BACKEND"] = "x11"

sys.path.insert(0, str(HERE))
import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Gdk", "4.0")
gi.require_version("GdkX11", "4.0")
gi.require_version("WebKit", "6.0")
from gi.repository import Gdk, GdkX11, Gio, GLib, Gtk, WebKit  # noqa: E402

from agents import (  # noqa: E402
    AgentWatch, Consent, RequestMemory, SOURCES, title as source_title,
)

APP_NAME = "哈基米桌宠"
PAGE = "pet://app/index.html"

ACT_ITEMS = [
    ("随便来一个", ""), ("滚圈圈", "roll"), ("弹簧步", "slinky"),
    ("吃小鱼干", "eat"), ("洗澡", "bath"), ("伸懒腰", "stretch"),
    ("转圈圈", "spin"), ("打瞌睡", "doze"), ("打游戏", "game"),
    ("变魔术", "magic"), ("吹泡泡", "blow"), ("跳舞", "dance"),
]

FAIL_SCRIPT = """
for (const k of ['error', 'unhandledrejection']) addEventListener(k, e => {
  if (!window.PET && (e.target === window || e.target?.tagName === 'SCRIPT'))
    window.webkit.messageHandlers.pet.postMessage({ type: 'failed' });
}, true);
"""


def _json(x: Any) -> str:
    return json.dumps(x, ensure_ascii=False)


class _XRect(ctypes.Structure):
    _fields_ = [("x", ctypes.c_short), ("y", ctypes.c_short),
                ("w", ctypes.c_ushort), ("h", ctypes.c_ushort)]


class _XWMHints(ctypes.Structure):
    _fields_ = [("flags", ctypes.c_long), ("input", ctypes.c_int),
                ("initial_state", ctypes.c_int), ("icon_pixmap", ctypes.c_ulong),
                ("icon_window", ctypes.c_ulong), ("icon_x", ctypes.c_int),
                ("icon_y", ctypes.c_int), ("icon_mask", ctypes.c_ulong),
                ("window_group", ctypes.c_ulong)]


class _X11:
    """XWayland 上 GTK4 不提供的窗口操作：定位、置顶、输入形状。"""

    def __init__(self):
        self.x11 = ctypes.CDLL("libX11.so.6")
        self.xext = ctypes.CDLL("libXext.so.6")
        self.x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
        self.x11.XOpenDisplay.restype = ctypes.c_void_p
        self.dpy = self.x11.XOpenDisplay(None)
        if not self.dpy:
            raise OSError("无法打开 X11 连接")
        self.x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
        self.x11.XDefaultRootWindow.restype = ctypes.c_ulong
        self.root = self.x11.XDefaultRootWindow(self.dpy)
        self.x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
        self.x11.XInternAtom.restype = ctypes.c_ulong
        self.x11.XFree.argtypes = [ctypes.c_void_p]
        self.x11.XFree.restype = ctypes.c_int
        self.x11.XChangeProperty.argtypes = [
            ctypes.c_void_p, ctypes.c_ulong, ctypes.c_ulong, ctypes.c_ulong,
            ctypes.c_int, ctypes.c_int, ctypes.POINTER(ctypes.c_ubyte), ctypes.c_int]
        self.x11.XChangeProperty.restype = ctypes.c_int
        self.x11.XGetWMHints.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
        self.x11.XGetWMHints.restype = ctypes.POINTER(_XWMHints)
        self.x11.XSetWMHints.argtypes = [ctypes.c_void_p, ctypes.c_ulong,
                                          ctypes.POINTER(_XWMHints)]
        self.x11.XSetWMHints.restype = ctypes.c_int
        self.x11.XMoveWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int]
        self.x11.XMoveWindow.restype = ctypes.c_int
        self.x11.XRaiseWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
        self.x11.XRaiseWindow.restype = ctypes.c_int
        self.x11.XFlush.argtypes = [ctypes.c_void_p]
        self.x11.XFlush.restype = ctypes.c_int
        self.x11.XQueryPointer.argtypes = [
            ctypes.c_void_p, ctypes.c_ulong, ctypes.POINTER(ctypes.c_ulong),
            ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_int),
            ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int),
            ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_uint)]
        self.x11.XQueryPointer.restype = ctypes.c_int
        self.x11.XTranslateCoordinates.argtypes = [
            ctypes.c_void_p, ctypes.c_ulong, ctypes.c_ulong, ctypes.c_int,
            ctypes.c_int, ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int),
            ctypes.POINTER(ctypes.c_ulong)]
        self.x11.XTranslateCoordinates.restype = ctypes.c_int
        self.xext.XShapeCombineRectangles.argtypes = [
            ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int,
            ctypes.c_int, ctypes.POINTER(_XRect), ctypes.c_int, ctypes.c_int, ctypes.c_int]
        self.xext.XShapeCombineRectangles.restype = None

    def close(self) -> None:
        try:
            self.x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
            self.x11.XCloseDisplay(self.dpy)
        except Exception:
            pass

    def atom(self, name: bytes) -> int:
        return self.x11.XInternAtom(self.dpy, name, 0)

    def pointer(self) -> Optional[tuple[int, int, int, int]]:
        rr = ctypes.c_ulong()
        cr = ctypes.c_ulong()
        rx = ctypes.c_int()
        ry = ctypes.c_int()
        wx = ctypes.c_int()
        wy = ctypes.c_int()
        mask = ctypes.c_uint()
        ok = self.x11.XQueryPointer(self.dpy, self.root, ctypes.byref(rr),
                                    ctypes.byref(cr), ctypes.byref(rx), ctypes.byref(ry),
                                    ctypes.byref(wx), ctypes.byref(wy), ctypes.byref(mask))
        return (rx.value, ry.value, mask.value, cr.value) if ok else None

    def origin(self, win: int) -> Optional[tuple[int, int]]:
        dx = ctypes.c_int()
        dy = ctypes.c_int()
        child = ctypes.c_ulong()
        ok = self.x11.XTranslateCoordinates(self.dpy, win, self.root, 0, 0,
                                            ctypes.byref(dx), ctypes.byref(dy),
                                            ctypes.byref(child))
        return (dx.value, dy.value) if ok else None

    def _set_atoms(self, win: int, name: bytes, names: list[bytes]) -> None:
        arr = (ctypes.c_ulong * len(names))(*[self.atom(n) for n in names])
        self.x11.XChangeProperty(self.dpy, win, self.atom(name), 4, 32, 0,
                                 ctypes.cast(arr, ctypes.POINTER(ctypes.c_ubyte)),
                                 len(names))
        self.x11.XFlush(self.dpy)

    def set_window_props(self, win: int) -> None:
        self._set_atoms(win, b"_NET_WM_WINDOW_TYPE", [b"_NET_WM_WINDOW_TYPE_DOCK"])
        self._set_atoms(win, b"_NET_WM_STATE", [
            b"_NET_WM_STATE_ABOVE", b"_NET_WM_STATE_SKIP_TASKBAR",
            b"_NET_WM_STATE_SKIP_PAGER",
        ])

    def no_focus(self, win: int) -> None:
        hints = self.x11.XGetWMHints(self.dpy, win)
        allocated = bool(hints)
        try:
            if not hints:
                hints = ctypes.pointer(_XWMHints())
            hints.contents.flags |= 1  # InputHint
            hints.contents.input = 0
            self.x11.XSetWMHints(self.dpy, win, hints)
            self.x11.XFlush(self.dpy)
        finally:
            if allocated:
                self.x11.XFree(hints)

    def move(self, win: int, x: int, y: int) -> None:
        self.x11.XMoveWindow(self.dpy, win, int(x), int(y))
        self.x11.XFlush(self.dpy)

    def raise_window(self, win: int) -> None:
        self.x11.XRaiseWindow(self.dpy, win)
        self.x11.XFlush(self.dpy)

    def shape_input(self, win: int, rects: list[tuple[int, int, int, int]]) -> None:
        arr = (_XRect * max(1, len(rects)))()
        for i, (x, y, w, h) in enumerate(rects):
            arr[i].x, arr[i].y = int(x), int(y)
            arr[i].w, arr[i].h = max(0, int(w)), max(0, int(h))
        self.xext.XShapeCombineRectangles(
            self.dpy, win, 2, 0, 0, arr if rects else None, len(rects), 0, 0)
        self.x11.XFlush(self.dpy)


def _socket_path() -> str:
    base = os.environ.get("XDG_RUNTIME_DIR") or os.path.join(os.path.expanduser("~"), ".cache")
    suffix = "-test" if os.environ.get("HACHIPET_TEST_MODE") == "1" else ""
    return os.path.join(base, "hachipet" + suffix + ".sock")


@contextmanager
def _command_socket():
    """在 GTK 启动前占有端点，直到主循环退出。锁文件必须保留同一个 inode。"""
    path = Path(_socket_path())
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with open(str(path) + ".lock", "a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            yield None
            return

        # 兼容没有锁的旧版本。只有明确拒绝连接的原 socket 可以回收。
        try:
            previous = path.lstat()
        except FileNotFoundError:
            previous = None
        if previous is not None:
            if not stat.S_ISSOCK(previous.st_mode) or previous.st_uid != os.getuid():
                raise FileExistsError("命令端点被其他文件占用")
            with socket.socket(socket.AF_UNIX) as probe:
                probe.settimeout(0.4)
                try:
                    probe.connect(str(path))
                except ConnectionRefusedError:
                    if not os.path.samestat(previous, path.lstat()):
                        raise FileExistsError("命令端点已更换")
                    path.unlink()
                else:
                    yield None
                    return

        with socket.socket(socket.AF_UNIX) as listener:
            listener.bind(str(path))
            owned = path.lstat()
            try:
                path.chmod(0o600)
                listener.listen(16)
                listener.setblocking(False)
                yield listener
            finally:
                try:
                    if os.path.samestat(owned, path.lstat()):
                        path.unlink()
                except FileNotFoundError:
                    pass


class App:
    def __init__(self, application, test_mode: Optional[bool] = None):
        self.testing = (os.environ.get("HACHIPET_TEST_MODE") == "1"
                        if test_mode is None else test_mode)
        self.app = application
        self.window: Optional[Gtk.Window] = None
        self.view: Optional[WebKit.WebView] = None
        self.stage: Optional[Gtk.Fixed] = None
        self.view_pos = (0, 0)
        self.manager: Optional[WebKit.UserContentManager] = None
        self.tray = None
        self.ready = False
        self.rects: list[tuple[int, int, int, int]] = []
        self.want_pointer = False
        self.every = 16.0
        self.state: dict[str, Any] = {}
        self.last_pointer: Optional[tuple[int, int]] = None
        self.moved_at = 0.0
        self.sent_at = 0.0
        self.load_generation = 0
        self.retry_tries = 0
        self.gave_up = False
        self.closing = False
        self.agent_timer = 0
        self.idle_timer = 0
        self.last_idle_told = (0.0, 0.0)
        self.memory = None if self.testing else RequestMemory()
        self.watch = AgentWatch(self.memory)
        self.x = _X11()
        self.xid: Optional[int] = None
        self.wa: Optional[tuple[int, int, int, int]] = None
        self.scale = 1.0
        self.actions = Gio.SimpleActionGroup()
        self.menu_popover = None
        self.menu_key = None
        self.menu_pending = False
        self.menu_open = False
        self.web_ctx = WebKit.WebContext.get_default()
        self.web_ctx.register_uri_scheme("pet", self._scheme)
        self.debug = os.environ.get("HACHIPET_DEBUG") == "1"
        self.gtk_window_ready = False
        self.toy_active = False
        self._toy_button_down = False
        self._install_actions()
        self._build_window()
        self._build_web()
        self._watch_layout()
        self._build_tray()
        self._agent_timer_start()

    # ------------------------------------------------------------------ window
    def _layout(self) -> bool:
        # 多屏共用一个静止的透明窗口。工作区只决定落点，屏缝处不搬窗口。
        display = Gdk.Display.get_default()
        monitors = list(display.get_monitors())
        if not monitors:  # 热插拔期间列表可能短暂为空。
            return False
        primary = display.get_primary_monitor()
        monitors.sort(key=lambda m: m != primary)
        bounds = [m.get_geometry() for m in monitors]
        left = min(r.x for r in bounds)
        top = min(r.y for r in bounds)
        width = max(r.x + r.width for r in bounds) - left
        height = max(r.y + r.height for r in bounds) - top

        def relative(r):
            return (r.x - left, r.y - top, r.width, r.height)

        screens = [(relative(g), relative(m.get_workarea()))
                   for g, m in zip(bounds, monitors)]
        scale = float(self.window.get_scale_factor()) if self.window else self.scale
        if any(min(*g[2:], *area[2:]) <= 0 for g, area in screens):
            return False
        desktop = (left, top, width, height)
        if len(monitors) == 1:
            area = screens[0][1]
            desktop = (left + area[0], top + area[1], *area[2:])
        if (screens == getattr(self, "screens", None) and desktop == self.desktop
                and scale == self.scale):
            return False
        self.screens, self.desktop, self.scale = screens, desktop, scale
        self.wa = self.screens[0][1]
        if len(monitors) == 1:
            self.wa = (0, 0, *self.wa[2:])
        return True

    def _watch_layout(self):
        self.monitors = Gdk.Display.get_default().get_monitors()
        self.geometry_signals = []
        self.monitor_signal = self.monitors.connect("items-changed", self._monitors_changed)
        self._monitors_changed()
        self.window.connect("notify::scale-factor", self._refresh_layout)
        # GdkX11.Monitor 没有 workarea 属性通知，面板和主屏也能单独变化。
        self.layout_timer = GLib.timeout_add_seconds(1, self._refresh_layout)

    def _monitors_changed(self, *_args):
        for monitor, signal in self.geometry_signals:
            monitor.disconnect(signal)
        self.geometry_signals = [
            (m, m.connect("notify::geometry", self._refresh_layout)) for m in self.monitors
        ]
        self._refresh_layout()

    def _refresh_layout(self, *_args):
        if self.closing:
            return False
        if self._layout():
            self._size_views()
            if self.xid:
                self.x.move(self.xid, self.desktop[0] * self.scale, self.desktop[1] * self.scale)
            self.rects = []
            self.last_pointer = None
            self._apply_shape()
            self._install_script()
            self.layout_pending = True
            if self.ready:
                self._sync_layout()
        return True

    def _sync_layout(self):
        self.js(self._screen_script() + "PET.setScreens(window.petScreens)")
        self.layout_pending = False

    def _size_views(self):
        self.window.set_default_size(*self.desktop[2:])
        self.window.set_size_request(*self.desktop[2:])
        width = max(area[2] for _, area in self.screens)
        height = max(area[3] for _, area in self.screens)
        self.view_limit = (self.desktop[2] - width, self.desktop[3] - height)
        self.view_pos = (0, 0)
        self.stage.move(self.view, 0, 0)
        self.view.set_size_request(width, height)

    def _build_window(self) -> None:
        if not self._layout():
            raise RuntimeError("没有可用的显示器工作区")
        self.window = Gtk.Window(application=self.app)
        w = self.window
        w.set_title(APP_NAME)
        w.set_decorated(False)
        w.set_resizable(False)
        w.set_focusable(False)
        try:
            w.set_can_focus(False)
            w.set_focus_on_click(False)
        except Exception:
            pass
        w.add_css_class("hachipet")
        css = Gtk.CssProvider()
        css.load_from_data(b"window.hachipet { background-color: transparent; box-shadow: none; }")
        Gtk.StyleContext.add_provider_for_display(
            Gdk.Display.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        w.insert_action_group("win", self.actions)
        try:
            w.connect("close-request", self._on_close_request)
        except Exception:
            pass

    def _on_close_request(self, *_args) -> bool:
        self.quit()
        return True

    def _post_show_hints(self) -> bool:
        if self.xid:
            self.x.set_window_props(self.xid)
            self.x.no_focus(self.xid)
            try:
                surface = self.window.get_surface() if self.window else None
                if surface is not None:
                    GdkX11.X11Surface.set_user_time(surface, 0)
            except Exception:
                pass
        return False

    def _screen_script(self):
        screens = self.screens if len(self.screens) > 1 else None
        return f"window.petScreens = {_json(screens)}; window.petMovingView = !!window.petScreens;"

    def _install_script(self):
        init = FAIL_SCRIPT + "window.petKeepAudioActive = true;" + self._screen_script()
        self.manager.remove_all_scripts()
        script = WebKit.UserScript.new(
            init, WebKit.UserContentInjectedFrames.TOP_FRAME,
            WebKit.UserScriptInjectionTime.START, None, None)
        self.manager.add_script(script)

    def _build_web(self) -> None:
        self.manager = WebKit.UserContentManager()
        self.manager.register_script_message_handler("pet")
        self.manager.connect("script-message-received::pet", self._on_message)
        self.layout_pending = False
        self._install_script()
        self.view = WebKit.WebView(user_content_manager=self.manager)
        try:
            self.view.set_background_color(Gdk.RGBA(0, 0, 0, 0))
        except Exception:
            pass
        settings = self.view.get_settings()
        try:
            settings.set_property("enable-write-console-messages-to-stdout", True)
        except Exception:
            pass
        for key, value in (
            ("enable-javascript", True), ("enable-webaudio", True),
            ("enable-webgl", True),
            ("media-playback-requires-user-gesture", False),
            ("javascript-can-open-windows-automatically", False),
            ("enable-developer-extras", False), ("enable-media-stream", False),
        ):
            try:
                settings.set_property(key, value)
            except Exception:
                pass
        try:
            self.view.connect("context-menu", lambda *_a: True)
        except Exception:
            pass
        try:
            self.view.connect("decide-policy", self._decide_policy)
        except Exception:
            pass
        try:
            self.view.connect("load-changed", lambda _v, ev: self.debug and print("load", ev, file=sys.stderr, flush=True))
        except Exception:
            pass
        try:
            self.view.connect("load-failed", self._load_failed)
        except Exception:
            pass
        if self.window is None:
            return
        # 单屏也保留 Fixed，热插拔时不用重新挂载正在运行的 WebView。
        self.stage = Gtk.Fixed()
        self.stage.put(self.view, 0, 0)
        self.window.set_child(self.stage)
        self._size_views()
        self.window.realize()
        surface = self.window.get_surface()
        if surface is not None:
            self.xid = GdkX11.X11Surface.get_xid(surface)
            self.scale = float(self.window.get_scale_factor() or self.scale)
            try:
                GdkX11.X11Surface.set_user_time(surface, 0)
                GdkX11.X11Surface.set_skip_taskbar_hint(surface, True)
                GdkX11.X11Surface.set_skip_pager_hint(surface, True)
            except Exception:
                pass
            self.x.set_window_props(self.xid)
            self.x.no_focus(self.xid)
            self.x.move(self.xid, self.desktop[0] * self.scale, self.desktop[1] * self.scale)
            self._apply_shape()
        self.window.present()
        if self.xid:
            GLib.idle_add(self._post_show_hints)
        self.gtk_window_ready = True
        self.load_page()

    def _decide_policy(self, _view, decision, decision_type) -> bool:
        try:
            action = decision.get_navigation_action()
            uri = action.get_request().get_uri()
            if uri != PAGE:
                decision.ignore()
                return True
        except Exception:
            pass
        return False

    def _load_failed(self, _view=None, *args) -> bool:
        if self.debug:
            print("load-failed", args, file=sys.stderr, flush=True)
        self._page_failed()
        return False

    # -------------------------------------------------------------------- tray
    def _build_tray(self) -> None:
        if self.testing and os.environ.get("HACHIPET_TEST_TRAY") != "1":
            return
        if os.environ.get("HACHIPET_NO_TRAY") == "1":
            return
        try:
            icon = WEB / "art" / "anime" / "sit.png"
            helper = HERE / "tray.py"
            if not helper.is_file():
                return
            self.tray = subprocess.Popen(
                [sys.executable, str(helper), str(icon), _socket_path(), str(os.getpid())],
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL)
        except Exception:
            self.tray = None

    def _on_tray_activate(self) -> None:
        if self.window is None:
            return
        if not self.window.get_visible():
            self.show_window()
        else:
            self.show_menu()

    def _on_tray_menu(self) -> None:
        if self.window is None:
            return
        if not self.window.get_visible():
            self.show_window()
        GLib.idle_add(self.show_menu)

    def show_window(self) -> None:
        if self.window is None:
            return
        self.window.present()
        if self.xid:
            self.x.set_window_props(self.xid)
            self.x.raise_window(self.xid)
        self._apply_shape()

    # -------------------------------------------------------------------- web
    def _scheme(self, request, *_args) -> None:
        try:
            from urllib.parse import unquote
            path = unquote(request.get_path() or "/")
            if self.debug:
                print("scheme", path, file=sys.stderr, flush=True)
            rel = path.lstrip("/")
            target = (WEB / rel).resolve()
            web_root = WEB.resolve()
            if target != web_root and web_root not in target.parents:
                raise FileNotFoundError(rel)
            data = target.read_bytes()
            ext = target.suffix.lower()
            mime = {
                ".html": "text/html", ".js": "text/javascript",
                ".json": "application/json", ".png": "image/png",
                ".webp": "image/webp", ".m4a": "audio/mp4",
                ".css": "text/css", ".svg": "image/svg+xml",
            }.get(ext, "application/octet-stream")
            request.finish(Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(data)),
                           len(data), mime)
        except Exception:
            try:
                request.finish_error(GLib.Error.new(GLib.FileError, GLib.FileError.NOT_FOUND,
                                                    "not found"))
            except Exception:
                pass

    def load_page(self) -> None:
        if not self.view:
            return
        self.ready = False
        self.rects = []
        if len(self.screens) > 1:
            self.wa = self.screens[0][1]
        self.want_pointer = False
        self.toy_active = False
        self._toy_button_down = False
        self._apply_shape()
        self.load_generation += 1
        mine = self.load_generation
        self.retry_tries += 1
        try:
            self.view.load_uri(PAGE)
        except Exception:
            pass
        waits = [20.0, 30.0, 30.0]
        GLib.timeout_add(int(waits[min(self.retry_tries, 3) - 1] * 1000),
                         lambda: self._not_ready(mine))

    def _not_ready(self, mine: int) -> bool:
        if self.ready or self.closing or mine != self.load_generation:
            return False
        if self.retry_tries < 3:
            self.load_page()
        else:
            self.gave_up = True
        return False

    def _page_failed(self) -> None:
        if not self.ready and not self.closing:
            mine = self.load_generation
            GLib.timeout_add(1000, lambda: self._not_ready(mine))

    def retry(self) -> None:
        self.retry_tries = 0
        self.gave_up = False
        self.load_page()

    def _move_view(self, pos) -> None:
        if self.stage is None or not isinstance(pos, list) or len(pos) != 2:
            return
        if not all(type(v) is int and 0 <= v <= limit for v, limit in zip(pos, self.view_limit)):
            return
        if tuple(pos) != self.view_pos:
            self.view_pos = tuple(pos)
            self.stage.move(self.view, *pos)

    def _on_message(self, _manager, result) -> None:
        try:
            if hasattr(result, "get_js_value"):
                result = result.get_js_value()
            raw = result.to_json(0)
            data = json.loads(raw) if isinstance(raw, str) else raw
            if not isinstance(data, dict):
                return
            typ = data.get("type")
            if self.debug:
                print("msg", typ, file=sys.stderr, flush=True)
            if typ == "hit":
                if self.debug:
                    print("hit", data.get("rects"), file=sys.stderr, flush=True)
                rects = []
                for r in data.get("rects") or []:
                    if isinstance(r, (list, tuple)) and len(r) == 4:
                        rects.append((int(r[0]), int(r[1]), int(r[2]), int(r[3])))
                self.rects = rects
                self._move_view(data.get("view"))
                self._apply_shape()
            elif typ == "screen" and len(self.screens) > 1:
                index = data.get("index")
                if type(index) is int and 0 <= index < len(self.screens):
                    self.wa = self.screens[index][1]
                    self._apply_shape()
            elif typ == "want":
                self.want_pointer = bool(data.get("pointer"))
                self.every = max(16.0, float(data.get("every") or 16))
                self.sent_at = 0.0
            elif typ == "state":
                if self.debug:
                    print("state", data, file=sys.stderr, flush=True)
                toy = bool(data.get("toy"))
                if toy != self.toy_active:
                    self.toy_active = toy
                    if toy:
                        p = self.x.pointer()
                        self._toy_button_down = bool(p and (p[2] & (1 << 8)))
                    else:
                        self._toy_button_down = False
                    self._apply_shape()
                self.state = data
            elif typ == "menu" and not self.menu_pending:
                self.menu_pending = True
                GLib.idle_add(self._menu_after_release)
            elif typ == "failed":
                self._page_failed()
            elif typ == "ready":
                if not self.ready:
                    self.ready = True
                    self.retry_tries = 0
                    self.gave_up = False
                    self._on_ready()
        except Exception as exc:
            if self.debug:
                print("msg error", type(exc).__name__, exc, file=sys.stderr, flush=True)

    def _on_ready(self) -> None:
        if self.layout_pending:
            self._sync_layout()
        if self.window and not self.window.get_visible():
            self.show_window()
        self._apply_shape()
        self._agent_timer_start()
        self._idle_timer_start()
        # 在首次右键之前用空闲时间创建菜单，不显示也不抓取鼠标。
        GLib.idle_add(self._prepare_menu)
        if os.environ.get("HACHIPET_TEST_MENU") == "1":
            GLib.timeout_add(500, self.show_menu)
        if os.environ.get("HACHIPET_TEST_CONTEXTMENU") == "1":
            GLib.timeout_add(700, self._test_contextmenu)

    def _test_contextmenu(self) -> bool:
        if self.rects:
            x = self.rects[0][0] + self.rects[0][2] // 2
            y = self.rects[0][1] + self.rects[0][3] // 2
        else:
            x, y = 200, 200
        self.js("window.dispatchEvent(new MouseEvent('contextmenu',"
                f"{{clientX:{x},clientY:{y},bubbles:true,cancelable:true}}))")
        return False

    def _apply_shape(self) -> None:
        if not self.window or not self.xid:
            return
        try:
            if (self.menu_open or self.toy_active) and self.wa is not None:
                # XWayland only reports the pointer while one of its surfaces
                # is under it.  A popover or the toy needs clicks/motion over
                # the whole work area; the normal pet shape stays transparent.
                rects = [tuple(int(v * self.scale) for v in self.wa)]
            else:
                # Hit rectangles arrive in page CSS pixels. XWayland scales
                # the X11 window (2x here) while the viewport stays logical.
                scale = max(1, int(self.window.get_scale_factor()))
                rects = [(x * scale, y * scale, w * scale, h * scale)
                         for x, y, w, h in self.rects]
            self.x.shape_input(self.xid, rects)
            if self.debug:
                print("shape", len(self.rects), "rects", file=sys.stderr, flush=True)
        except Exception as exc:
            if self.debug:
                print("shape error", type(exc).__name__, exc, file=sys.stderr, flush=True)

    def js(self, code: str) -> None:
        if self.view is None or not self.ready:
            return
        try:
            self.view.evaluate_javascript(code, -1, None, None, None, None, None)
        except Exception:
            pass

    # ------------------------------------------------------------------ pointer
    def _pointer_pos(self) -> Optional[tuple[int, int]]:
        try:
            p = self.x.pointer()
            o = self.x.origin(self.xid) if self.xid else None
            if p is None or o is None:
                return None
            return (int((p[0] - o[0]) / self.scale),
                    int((p[1] - o[1]) / self.scale))
        except Exception:
            return None

    def _poll(self) -> bool:
        if self.closing:
            return False
        try:
            if self.window and self.window.get_visible() and self.ready:
                pos = self._pointer_pos()
                now = time.monotonic()
                changed = pos is not None and pos != self.last_pointer
                if pos is not None and changed:
                    self.last_pointer = pos
                    self.moved_at = now
                if (pos is not None and self.want_pointer
                        and (changed or now - self.sent_at >= self.every / 1000.0)):
                    self.js(f"PET.pointer({pos[0]},{pos[1]})")
                    self.sent_at = now
                # 桌面空闲时长由 _idle_tick 查询，避免在鼠标轮询里同步等待 D-Bus。
                p = self.x.pointer() if self.toy_active or self.menu_open else None
                down = bool(p and (p[2] & (1 << 8)))
                if self.toy_active:
                    # The toy needs the whole work area for XWayland pointer
                    # tracking; a click outside the pet ends the toy and
                    # restores click-through.
                    if (down and not self._toy_button_down and not self.menu_open
                            and not self._pointer_in_pet(pos)):
                        self.js("PET.toy(false)")
                    self._toy_button_down = down
                if self.menu_open and down and p and p[3] == self.xid:
                    self._dismiss_menu()
        except Exception:
            pass
        # 下次轮询：菜单打开/靠近宠物时快一点，平时 5Hz；隐藏时 1Hz
        if not self.window or not self.window.get_visible():
            delay = 1.0
        elif self.menu_open:
            delay = 0.03
        elif self.want_pointer and self.every < 20:
            delay = 1.0 / 60.0 if time.monotonic() - self.moved_at < 3 else 0.05
        else:
            delay = 0.05 if self._near_pet() else 0.2
        GLib.timeout_add(max(16, int(delay * 1000)), self._poll)
        return False

    def _pointer_in_pet(self, pos: Optional[tuple[int, int]]) -> bool:
        if pos is None:
            return False
        x, y = pos
        return any(px <= x <= px + w and py <= y <= py + h
                   for px, py, w, h in self.rects)

    def _near_pet(self) -> bool:
        # 没有全局指针位置时保守地按靠近处理；有位置时判断 350px 区域
        if self.last_pointer is None:
            return True
        x, y = self.last_pointer
        return any(px - 350 <= x <= px + w + 350 and py - 350 <= y <= py + h + 350
                   for px, py, w, h in self.rects)

    def _start_poll(self) -> None:
        GLib.timeout_add(200, self._poll)

    def _is_pointer_down(self) -> bool:
        try:
            p = self.x.pointer()
            return bool(p and (p[2] & (1 << 8)))  # Button1Mask
        except Exception:
            return False

    # ------------------------------------------------------------------- idle
    def _idle_seconds(self) -> Optional[float]:
        try:
            bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
            res = bus.call_sync(
                "org.gnome.Mutter.IdleMonitor", "/org/gnome/Mutter/IdleMonitor/Core",
                "org.gnome.Mutter.IdleMonitor", "GetIdletime", None,
                GLib.VariantType("(t)"), Gio.DBusCallFlags.NONE, 500, None)
            return float(res.unpack()[0]) / 1000.0
        except Exception:
            return None

    def _check_idle(self, now: float) -> None:
        if self.watch.empty or not self.ready:
            return
        real = self._idle_seconds()
        if real is None:
            return
        told = self.last_idle_told[0] + now - self.last_idle_told[1]
        if (now - self.last_idle_told[1] >= 10 or self.last_idle_told[1] == 0
                or real < told - (1 if told > 60 else 15) or real > told + 15):
            self.last_idle_told = (real, now)
            self.js(f"PET.user({real:.3f},false)")

    def _idle_timer_start(self) -> None:
        if self.idle_timer:
            return
        self.idle_timer = GLib.timeout_add(400, self._idle_tick)

    def _idle_tick(self) -> bool:
        if self.closing:
            return False
        if self.watch.empty or not self.ready:
            return True
        self._check_idle(time.monotonic())
        return True

    # ------------------------------------------------------------------ agents
    def _agent_timer_start(self) -> None:
        if self.agent_timer:
            return
        self.agent_timer = GLib.timeout_add(2000, self._agents_tick)

    def _agents_tick(self) -> bool:
        if self.closing:
            return False
        if self.watch.empty or not self.ready:
            return True
        try:
            rows, revoked = self.watch.page_state()
            self.js("PET.agents(" + rows + ")")
            for source in revoked:
                self.js("PET.stopAgents(" + _json(source_title(source)) + ")")
        except Exception:
            pass
        return True

    def _observation_changed(self, stopped: Optional[str]) -> None:
        if self.watch.empty:
            self.js("PET.stopAgents()")
            self.last_idle_told = (0.0, 0.0)
        elif stopped:
            self.js("PET.stopAgents(" + _json(source_title(stopped)) + ")")
        else:
            self._check_idle(time.monotonic())

    # -------------------------------------------------------------------- menu
    def _install_actions(self) -> None:
        for name in ("copy", "stop_all", "retry", "hide", "quit"):
            action = Gio.SimpleAction.new(name, None)
            action.connect("activate", self._on_action_activated)
            self.actions.add_action(action)
        for name in ("cmd", "wait"):
            action = Gio.SimpleAction.new(name, GLib.VariantType.new("s"))
            action.connect("activate", self._on_action_activated)
            self.actions.add_action(action)
        disabled = Gio.SimpleAction.new("disabled", None)
        disabled.set_enabled(False)
        self.actions.add_action(disabled)

    def _on_action_activated(self, action, parameter) -> None:
        name = action.get_name()
        if name == "cmd":
            self.js(parameter.get_string())
        elif name == "wait":
            self._on_wait_toggle(None, parameter.get_string())
        elif name == "copy":
            self._copy_instructions()
        elif name == "stop_all":
            self._on_stop_all()
        elif name == "retry":
            self.retry()
        elif name == "hide":
            self.toggle_visibility()
        elif name == "quit":
            self.quit()

    def _run_dialog(self, title: str, text: str,
                    buttons: list[tuple[str, Any]]) -> Any:
        result: dict[str, Any] = {"value": None}
        loop = GLib.MainLoop()
        win = Gtk.Window(transient_for=self.window, modal=True, title=title)
        win.set_default_size(500, -1)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14)
        for side in ("top", "bottom", "start", "end"):
            getattr(box, f"set_margin_{side}")(18)
        label = Gtk.Label(label=text)
        label.set_wrap(True)
        label.set_max_width_chars(50)
        label.set_xalign(0)
        box.append(label)
        row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        row.set_halign(Gtk.Align.END)
        for label_text, value in buttons:
            button = Gtk.Button(label=label_text)
            button.connect("clicked", lambda _b, v=value: (
                result.__setitem__("value", v), loop.quit()))
            row.append(button)
        box.append(row)
        win.set_child(box)
        win.connect("close-request", lambda *_a: (result.__setitem__("value", None),
                                                   loop.quit(), True)[2])
        win.present()
        loop.run()
        try:
            win.destroy()
        except Exception:
            pass
        return result["value"]

    def _warn(self, text: str) -> None:
        self._run_dialog(APP_NAME, text, [("好", True)])

    def _confirm(self, source: str) -> Optional[str]:
        return self._run_dialog(
            f"怎么陪你等 {source_title(source)}？",
            "选「记住」后，每次打开只等你说「哈基米，陪我干活」。不记上次会话，"
            "再点菜单可关闭并忘记。首次需按复制指引接入。\n\n"
            "本地钩子会在内存处理可能含对话的输入，核对工具调用和回执，只传匿名状态与代号。"
            "桌宠会参考键鼠空闲，不读聊天日志。",
            [("取消", None), ("记住，只等我叫她", Consent.REMEMBER),
             ("仅本次等我叫她", Consent.ONCE), ("仅本次全部会话", Consent.ALL)])

    def _copy_instructions(self) -> None:
        guide = ROOT / "WAIT_AI.txt"
        try:
            text = guide.read_text(encoding="utf-8")
            if not text:
                raise OSError("empty")
            Gdk.Display.get_default().get_clipboard().set(text)
        except Exception:
            self._warn("复制失败。请打开本版 GUIDE.md，手动复制接入指引。")

    def _menu_item(self, label: str, action: str,
                   target: Optional[str] = None, enabled: bool = True) -> Gio.MenuItem:
        if not enabled:
            return Gio.MenuItem.new(label, "win.disabled")
        item = Gio.MenuItem.new(label, "win." + action)
        if target is not None:
            item.set_action_and_target_value("win." + action, GLib.Variant("s", target))
        return item

    def _cmd_item(self, label: str, code: Optional[str], enabled: bool = True,
                  check: Optional[bool] = None) -> Gio.MenuItem:
        if check is not None:
            label = ("✓ " if check else "　") + label
        return self._menu_item(label, "cmd", code if code is not None else "", enabled)

    def _on_wait_toggle(self, _item, source: str) -> None:
        if self.testing:
            return
        if self.watch.enabled(source) or source in self.watch.remembered:
            cleared = self.watch.stop(source)
            self._observation_changed(source)
            if not cleared:
                self._warn("已停止接收，但没有清除记忆。请再次点击忘记，避免重启时再次等待。")
        else:
            consent = self._confirm(source)
            if consent is None:
                return
            if not self.watch.start(source, consent):
                self._warn("无法开启接收或保存选择。请检查权限和其他桌宠实例。")
                return
            self._observation_changed(None)
        self._agent_timer_start()

    def _on_stop_all(self, *_a) -> None:
        cleared = self.watch.stop()
        self._observation_changed(None)
        if not cleared:
            self._warn("已停止全部接收，但部分记忆未清除。请再次点击忘记。")

    def _build_menu(self) -> Gio.Menu:
        menu = Gio.Menu()
        state = self.state
        long_ok = bool(state.get("long", True)) and self.ready
        toy = bool(state.get("toy"))

        sec = Gio.Menu()
        sec.append_item(self._cmd_item(
            "收起逗猫棒" if toy else "拿出逗猫棒",
            "PET.toy(false)" if toy else "PET.toy(true)"))
        sec.append_item(self._cmd_item("快进看她变长", "PET.demo()", long_ok))
        menu.append_section(None, sec)

        sec = Gio.Menu()
        actions = Gio.Menu()
        acts = state.get("acts") or []
        for label, ident in ACT_ITEMS:
            enabled = self.ready and (bool(acts) if ident == "" else ident in acts)
            code = "PET.act()" if not ident else f"PET.act({_json(ident)})"
            actions.append_item(self._cmd_item(label, code, enabled))
        sec.append_submenu("小动作", actions)
        wait = Gio.Menu()
        srcs = Gio.Menu()
        for source in SOURCES:
            remembered = source in self.watch.remembered
            suffix = ""
            if remembered:
                suffix = (" · 已记住，点此关闭并忘记" if self.watch.enabled(source)
                          else " · 未启动，点此忘记")
            label = ("✓ " if self.watch.enabled(source) else "　") + source_title(source) + suffix
            srcs.append_item(self._menu_item(label, "wait", source, not self.testing))
        wait.append_section(None, srcs)
        rest = Gio.Menu()
        rest.append_item(self._menu_item("复制接入指引", "copy"))
        stop = self._menu_item(
            "全部停止并忘记" if self.watch.any_remembered else "全部停止",
            "stop_all", None, not self.watch.empty or self.watch.any_remembered)
        rest.append_item(stop)
        wait.append_section(None, rest)
        sec.append_submenu("陪我等 AI", wait)
        menu.append_section(None, sec)

        sec = Gio.Menu()
        grow = state.get("grow", "little")
        sec.append_item(self._cmd_item("不变长", "PET.grow('none')", long_ok, grow == "none"))
        sec.append_item(self._cmd_item("一点点（你走开才长）", "PET.grow('little')",
                                       long_ok, grow == "little"))
        sec.append_item(self._cmd_item("随便长", "PET.grow('free')", long_ok, grow == "free"))
        menu.append_section(None, sec)

        sec = Gio.Menu()
        sec.append_item(self._cmd_item(
            "出声", "PET.mute(false)" if state.get("muted") else "PET.mute(true)",
            True, not state.get("muted")))
        menu.append_section(None, sec)

        sec = Gio.Menu()
        skin = state.get("skin", "anime")
        sec.append_item(self._cmd_item("原版", "PET.skin('anime')", True, skin == "anime"))
        sec.append_item(self._cmd_item("糖猫玩偶", "PET.skin('tang')", True, skin == "tang"))
        sec.append_item(self._cmd_item("人形", "PET.skin('human')", True, skin == "human"))
        menu.append_section(None, sec)

        sec = Gio.Menu()
        size = state.get("size", 1)
        sec.append_item(self._cmd_item("小只", "PET.setSize(0.75)", True, size == 0.75))
        sec.append_item(self._cmd_item("刚好", "PET.setSize(1)", True, size in (1, 0)))
        sec.append_item(self._cmd_item("大只", "PET.setSize(1.4)", True, size == 1.4))
        menu.append_section(None, sec)

        sec = Gio.Menu()
        if self.gave_up:
            sec.append_item(self._menu_item("再试一次（她没起来）", "retry"))
        sec.append_item(self._cmd_item("叫她回来", "PET.home()", self.ready))
        menu.append_section(None, sec)

        sec = Gio.Menu()
        sec.append_item(self._menu_item("躲起来 / 出来", "hide"))
        sec.append_item(self._menu_item("退出", "quit"))
        menu.append_section(None, sec)
        return menu

    def _root_pointer(self) -> tuple[int, int]:
        return self._pointer_pos() or (0, 0)

    def _menu_after_release(self) -> bool:
        # WebKit 在右键按下时就发送 contextmenu。让原控件先收到松开事件，
        # 避免弹出菜单在同一次点击中途接管 GTK 的指针抓取。
        if self.closing or not self.window.get_visible():
            self.menu_pending = False
            return False
        pointer = self.x.pointer()
        if pointer and pointer[2] & Gdk.ModifierType.BUTTON3_MASK:
            GLib.timeout_add(12, self._menu_after_release)
        else:
            self.menu_pending = False
            self.show_menu()
        return False

    def _prepare_menu(self) -> None:
        if self.closing or self.menu_open:
            return
        # 页面每次右键都会重发 state。只在菜单内容变化时更新 GTK 控件。
        sources = tuple((self.watch.enabled(src), src in self.watch.remembered)
                        for src in SOURCES)
        key = (self.state, self.ready, self.gave_up, sources)
        if self.menu_key == key:
            return
        model = self._build_menu()
        if self.menu_popover is None:
            pop = Gtk.PopoverMenu.new_from_model(model)
            pop.set_has_arrow(False)
            pop.connect("closed", self._on_menu_closed)
            self.menu_popover = pop
        else:
            self.menu_popover.set_menu_model(model)
        self.menu_key = key

    def _on_menu_closed(self, _pop) -> None:
        self.menu_open = False
        self._apply_shape()
        GLib.idle_add(self._detach_menu)

    def _detach_menu(self) -> bool:
        pop = self.menu_popover
        if not self.menu_open and pop is not None and pop.get_parent() is not None:
            pop.unparent()
        return False

    def _dismiss_menu(self) -> None:
        if self.menu_popover is not None:
            self.menu_popover.popdown()

    def show_menu(self) -> bool:
        if self.closing:
            return False
        try:
            if self.window and not self.window.get_visible():
                self.show_window()
            if self.menu_open:
                self._dismiss_menu()
            self._prepare_menu()
            pop = self.menu_popover
            if pop.get_parent() is None:
                pop.set_parent(self.view)
            self.menu_open = True
            self._apply_shape()
            px, py = self._root_pointer()
            px -= self.view_pos[0]
            py -= self.view_pos[1]
            width = self.view.get_width() or 1
            height = self.view.get_height() or 1
            rect = Gdk.Rectangle()
            rect.x = max(0, min(int(px), width - 1))
            rect.y = max(0, min(int(py), height - 1))
            rect.width = 1
            rect.height = 1
            pop.set_pointing_to(rect)
            pop.popup()
        except Exception as exc:
            self.menu_open = False
            self._apply_shape()
            if self.debug:
                print("menu error", type(exc).__name__, exc, file=sys.stderr, flush=True)
        return False

    def toggle_visibility(self) -> None:
        if not self.window:
            return
        if self.window.get_visible():
            self.window.hide()
        else:
            self.show_window()
        if self.window.get_visible():
            self._apply_shape()

    def is_hidden(self) -> bool:
        return bool(self.window and not self.window.get_visible())

    # ------------------------------------------------------------------ socket
    def _on_connection(self, fd, _cond, listener) -> bool:
        try:
            conn, _ = listener.accept()
            conn.settimeout(0.3)
            data = conn.recv(32).decode("utf-8", "replace").strip()
            conn.close()
            if data == "show":
                if self.window and not self.window.get_visible():
                    self.toggle_visibility()
                elif self.window:
                    self.show_window()
            elif data == "toggle":
                self.toggle_visibility()
            elif data == "tray":
                self._on_tray_activate()
            elif data == "menu":
                self._on_tray_menu()
            elif data == "quit":
                self.quit()
        except Exception:
            pass
        return True

    # ------------------------------------------------------------------- quit
    def quit(self) -> None:
        if self.closing:
            return
        self.closing = True
        self.monitors.disconnect(self.monitor_signal)
        for monitor, signal in self.geometry_signals:
            monitor.disconnect(signal)
        GLib.source_remove(self.layout_timer)
        if self.menu_popover is not None and self.menu_popover.get_parent() is not None:
            self.menu_popover.unparent()
        try:
            self.watch.shutdown()
        except Exception:
            pass
        try:
            if self.tray is not None:
                self.tray.terminate()
                try:
                    self.tray.wait(timeout=0.5)
                except Exception:
                    self.tray.kill()
        except Exception:
            pass
        try:
            if self.app is not None:
                self.app.quit()
        except Exception:
            pass


def send_command(cmd: str) -> bool:
    path = _socket_path()
    try:
        with socket.socket(socket.AF_UNIX) as s:
            s.settimeout(0.4)
            s.connect(path)
            s.sendall((cmd + "\n").encode())
        return True
    except OSError:
        return False


def main(argv: list[str]) -> int:
    if (os.environ.get("XDG_SESSION_TYPE", "").lower() == "wayland"
            and not os.environ.get("DISPLAY")):
        print("HachiPet Linux 需要 XWayland（Wayland 会话里没有 DISPLAY）；"
              "请在支持 XWayland 的会话里运行。", file=sys.stderr)
        return 3
    if len(argv) > 1 and not (len(argv) == 2 and argv[1] in ("--show", "--toggle", "--quit")):
        print("用法: linux/hachipet.py [--show|--toggle|--quit]", file=sys.stderr)
        return 2
    target = argv[1][2:] if len(argv) == 2 else "show"
    if send_command(target) or target == "quit":
        return 0
    try:
        with _command_socket() as listener:
            if listener is not None:
                return _run_application(listener)
    except OSError as exc:
        print(f"无法使用桌宠命令端点：{exc.strerror or exc}", file=sys.stderr)
        return 1
    # 另一进程可能刚取得锁，尚未 listen。等它就绪再转发原命令。
    for _ in range(20):
        if send_command(target):
            return 0
        time.sleep(0.05)
    print("已有桌宠实例，但未能发送命令", file=sys.stderr)
    return 1


def _run_application(listener) -> int:
    GLib.set_prgname("hachipet")
    GLib.set_application_name(APP_NAME)
    application = Gtk.Application(
        application_id="dev.jestions.HachiPet.Linux",
        flags=Gio.ApplicationFlags.NON_UNIQUE)
    watch_id = None

    def activate(application):
        nonlocal watch_id
        if watch_id is not None:
            return
        host = App(application)
        host._start_poll()
        watch_id = GLib.io_add_watch(listener.fileno(), GLib.IO_IN, host._on_connection, listener)

    application.connect("activate", activate)
    try:
        return application.run([sys.argv[0]])
    finally:
        if watch_id is not None:
            GLib.source_remove(watch_id)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
