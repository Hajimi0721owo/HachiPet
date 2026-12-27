#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""哈基米桌宠 · Linux 外壳。

沿用共享 web/ 页面和 BRIDGE.md 协议。透明全屏窗口 + WebKit2GTK，只有宠物
矩形接收鼠标，其余区域点击穿透。系统为 GNOME Wayland 时优先用 XWayland
（能定位/置顶/塑形）；Hook 接入走 ~/.cache/hachipet 下的私有 FIFO。
"""
from __future__ import annotations

import ctypes
import json
import os
import socket
import sys
import time
import warnings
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
gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gdk, Gio, GLib, Gtk, WebKit2  # noqa: E402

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


_DRAW_CB = None


def _gptr(obj):
    cap = obj.__gpointer__
    pyapi = ctypes.pythonapi
    pyapi.PyCapsule_GetName.argtypes = [ctypes.py_object]
    pyapi.PyCapsule_GetName.restype = ctypes.c_char_p
    pyapi.PyCapsule_GetPointer.argtypes = [ctypes.py_object, ctypes.c_char_p]
    pyapi.PyCapsule_GetPointer.restype = ctypes.c_void_p
    name = pyapi.PyCapsule_GetName(cap)
    return pyapi.PyCapsule_GetPointer(cap, name)


def _install_clear_draw(widget) -> None:
    """Clear a GtkWidget's Cairo buffer before its children draw."""
    global _DRAW_CB
    try:
        cairo = ctypes.CDLL("libcairo.so.2")
        gobject = ctypes.CDLL("libgobject-2.0.so.0")
        cb_type = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p,
                                   ctypes.c_void_p)
        if _DRAW_CB is None:
            def clear(widget_p, cr_p, _data):
                cairo.cairo_save.argtypes = [ctypes.c_void_p]
                cairo.cairo_set_operator.argtypes = [ctypes.c_void_p, ctypes.c_int]
                cairo.cairo_paint.argtypes = [ctypes.c_void_p]
                cairo.cairo_restore.argtypes = [ctypes.c_void_p]
                try:
                    cairo.cairo_save(cr_p)
                    cairo.cairo_set_operator(cr_p, 0)
                    cairo.cairo_paint(cr_p)
                    cairo.cairo_restore(cr_p)
                except Exception:
                    pass
                return 0
            _DRAW_CB = cb_type(clear)
        gobject.g_signal_connect_data.argtypes = [
            ctypes.c_void_p, ctypes.c_char_p, ctypes.c_void_p, ctypes.c_void_p,
            ctypes.c_void_p, ctypes.c_int]
        gobject.g_signal_connect_data.restype = ctypes.c_ulong
        gobject.g_signal_connect_data(
            _gptr(widget), b"draw", ctypes.cast(_DRAW_CB, ctypes.c_void_p),
            None, None, 0)
    except Exception:
        pass


def _xshape_set(gdk_window, rects: list[tuple[int, int, int, int]]) -> bool:
    """X11 ShapeInput: only hit rectangles receive pointer events."""
    try:
        xid = gdk_window.get_xid()
    except Exception:
        return False
    try:
        x11 = ctypes.CDLL("libX11.so.6")
        xext = ctypes.CDLL("libXext.so.6")
        x11.XOpenDisplay.restype = ctypes.c_void_p
        dpy = x11.XOpenDisplay(None)
        if not dpy:
            return False
        try:
            arr = (_XRect * max(1, len(rects)))()
            for i, (x, y, w, h) in enumerate(rects):
                arr[i].x, arr[i].y = int(x), int(y)
                arr[i].w, arr[i].h = max(0, int(w)), max(0, int(h))
            xext.XShapeCombineRectangles.argtypes = [
                ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int,
                ctypes.c_int, ctypes.POINTER(_XRect), ctypes.c_int, ctypes.c_int,
                ctypes.c_int]
            xext.XShapeCombineRectangles(
                dpy, xid, 2, 0, 0, arr if rects else None, len(rects), 0, 0)
        finally:
            x11.XCloseDisplay(dpy)
        return True
    except Exception:
        return False


def _socket_path() -> str:
    base = os.environ.get("XDG_RUNTIME_DIR") or os.path.join(os.path.expanduser("~"), ".cache")
    suffix = "-test" if os.environ.get("HACHIPET_TEST_MODE") == "1" else ""
    return os.path.join(base, "hachipet" + suffix + ".sock")


class App:
    def __init__(self, test_mode: Optional[bool] = None):
        self.testing = (os.environ.get("HACHIPET_TEST_MODE") == "1"
                        if test_mode is None else test_mode)
        self.window: Optional[Gtk.Window] = None
        self.view: Optional[WebKit2.WebView] = None
        self.manager: Optional[WebKit2.UserContentManager] = None
        self.status: Optional[Gtk.StatusIcon] = None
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
        self.lock_fd: Optional[int] = None
        self.listener: Optional[socket.socket] = None
        self.agent_timer = 0
        self.idle_timer = 0
        self.last_idle_told = (0.0, 0.0)
        self.memory = None if self.testing else RequestMemory()
        self.watch = AgentWatch(self.memory)
        self.web_ctx = WebKit2.WebContext.get_default()
        self.web_ctx.register_uri_scheme("pet", self._scheme)
        self.debug = os.environ.get("HACHIPET_DEBUG") == "1"
        self.gtk_window_ready = False
        self._build_window()
        self._build_web()
        self._build_tray()
        self._start_socket()
        self._agent_timer_start()

    # ------------------------------------------------------------------ window
    def _workarea(self) -> tuple[int, int, int, int]:
        display = Gdk.Display.get_default()
        monitor = display.get_primary_monitor() or display.get_monitor(0)
        area = monitor.get_workarea()
        return area.x, area.y, area.width, area.height

    def _build_window(self) -> None:
        self.window = Gtk.Window()
        w = self.window
        w.set_title(APP_NAME)
        w.set_decorated(False)
        w.set_resizable(False)
        w.set_accept_focus(False)
        w.set_focus_on_map(False)
        w.set_skip_taskbar_hint(True)
        w.set_skip_pager_hint(True)
        w.set_keep_above(True)
        w.set_app_paintable(True)
        w.set_type_hint(Gdk.WindowTypeHint.DOCK)
        screen = Gdk.Screen.get_default()
        visual = screen.get_rgba_visual() if screen else None
        if visual:
            w.set_visual(visual)
        w.override_background_color(Gtk.StateFlags.NORMAL, Gdk.RGBA(0, 0, 0, 0))
        w.connect("delete-event", self._on_delete)
        w.connect("destroy", self._on_destroy)
        x, y, ww, hh = self._workarea()
        w.set_default_size(ww, hh)
        w.move(x, y)

    def _on_delete(self, *_args) -> bool:
        self.quit()
        return True

    def _on_destroy(self, *_args) -> None:
        self.quit()

    def _build_web(self) -> None:
        self.window.show_all()
        self.gtk_window_ready = True
        self.manager = WebKit2.UserContentManager()
        self.manager.register_script_message_handler("pet")
        self.manager.connect("script-message-received::pet", self._on_message)
        try:
            script = WebKit2.UserScript.new(
                FAIL_SCRIPT, WebKit2.UserContentInjectedFrames.TOP_FRAME,
                WebKit2.UserScriptInjectionTime.START)
            self.manager.add_script(script)
        except Exception:
            pass
        self.view = WebKit2.WebView.new_with_user_content_manager(self.manager)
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
            self.view.connect("load-failed", self._load_failed)
        except Exception:
            pass
        try:
            self.view.connect("load-failed", self._load_failed)
        except Exception:
            pass
        self.window.add(self.view)
        self.window.show_all()
        _install_clear_draw(self.view)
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
        try:
            icon = WEB / "art" / "anime" / "sit.png"
            self.status = Gtk.StatusIcon.new_from_file(str(icon))
            self.status.set_tooltip_text(APP_NAME)
            self.status.connect("activate", self._on_status_activate)
            self.status.connect("popup-menu", lambda *_a: self.show_menu())
        except Exception:
            self.status = None

    def _on_status_activate(self, *_args) -> None:
        if self.window is None:
            return
        if not self.window.get_visible():
            self.show_window()
        else:
            self.show_menu()

    def show_window(self) -> None:
        if self.window is None:
            return
        self.window.show_all()
        self.window.set_keep_above(True)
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
        self.want_pointer = False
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

    def _on_message(self, _manager, result) -> None:
        try:
            raw = result.get_js_value().to_json(0)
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
                self._apply_shape()
            elif typ == "want":
                self.want_pointer = bool(data.get("pointer"))
                self.every = max(16.0, float(data.get("every") or 16))
                self.sent_at = 0.0
            elif typ == "state":
                if self.debug:
                    print("state", data, file=sys.stderr, flush=True)
                self.state = data
                self._sync_ready_ui()
            elif typ == "menu":
                GLib.idle_add(self.show_menu)
            elif typ == "failed":
                self._page_failed()
            elif typ == "ready":
                if not self.ready:
                    self.ready = True
                    self.retry_tries = 0
                    self.gave_up = False
                    self._on_ready()
        except Exception:
            pass

    def _on_ready(self) -> None:
        if self.window and not self.window.get_visible() and not self.is_hidden():
            self.window.show_all()
        self._apply_shape()
        self._agent_timer_start()
        self._idle_timer_start()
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

    def _sync_ready_ui(self) -> None:
        # 菜单每次打开时重新构建，这里不需要刷新打开中的菜单；只处理菜单可用性。
        pass

    def _apply_shape(self) -> None:
        if not self.window:
            return
        try:
            gdk_win = self.window.get_window()
            if gdk_win is None:
                return
            # Hit rectangles arrive in page CSS pixels. XWayland scales the
            # X11 window (2x here) while the page viewport stays logical.
            scale = max(1, int(self.window.get_scale_factor()))
            rects = [(x * scale, y * scale, w * scale, h * scale)
                     for x, y, w, h in self.rects]
            # Shape only the toplevel before the page has drawn.  Giving the
            # WebView's own GdkWindow an empty input shape makes WebKitGTK
            # 2.52 render black (and sometimes crash WebKitWebProcess); only
            # shape it once a real (non-empty) hit rectangle is known.
            _xshape_set(gdk_win, rects)
            if rects and self.view is not None:
                vw = self.view.get_window()
                if vw is not None:
                    _xshape_set(vw, rects)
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
            try:
                self.view.run_javascript(code, None, None, None)
            except Exception:
                pass

    # ------------------------------------------------------------------ pointer
    def _pointer_pos(self) -> Optional[tuple[int, int]]:
        # GDK/XQueryPointer gives root coordinates under X11/XWayland.
        try:
            seat = Gdk.Display.get_default().get_default_seat()
            dev = seat.get_pointer()
            _screen, x, y = dev.get_position()
            if self.window:
                wx, wy = self.window.get_position()
                return int(x - wx), int(y - wy)
        except Exception:
            pass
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
                self._check_idle(now)
        except Exception:
            pass
        # 下次轮询：靠近宠物时快一点，平时 5Hz；隐藏时 1Hz
        if not self.window or not self.window.get_visible():
            delay = 1.0
        elif self.want_pointer and self.every < 20:
            delay = 1.0 / 60.0 if time.monotonic() - self.moved_at < 3 else 0.05
        else:
            delay = 0.05 if self._near_pet() else 0.2
        GLib.timeout_add(max(16, int(delay * 1000)), self._poll)
        return False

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
            seat = Gdk.Display.get_default().get_default_seat()
            return bool(seat.get_pointer().get_state().contains(Gdk.ModifierType.BUTTON1_MASK))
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
            self.js(f"PET.user({real:.3f},False)")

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
    def _warn(self, text: str) -> None:
        dialog = Gtk.MessageDialog(transient_for=self.window, modal=True,
                                   message_type=Gtk.MessageType.INFO,
                                   buttons=Gtk.ButtonsType.OK, text=text)
        dialog.set_title(APP_NAME)
        dialog.run()
        dialog.destroy()

    def _confirm(self, source: str) -> Optional[str]:
        dialog = Gtk.Dialog(title=f"怎么陪你等 {source_title(source)}？",
                            transient_for=self.window, modal=True)
        dialog.add_button("取消", Gtk.ResponseType.CANCEL)
        dialog.add_button("记住，只等我叫她", 1)
        dialog.add_button("仅本次等我叫她", 2)
        dialog.add_button("仅本次全部会话", 3)
        content = dialog.get_content_area()
        label = Gtk.Label(label=(
            "选「记住」后，每次打开只等你说「哈基米，陪我干活」。不记上次会话，"
            "再点菜单可关闭并忘记。首次需按复制指引接入。\n\n"
            "本地钩子会在内存处理可能含对话的输入，核对工具调用和回执，只传匿名状态与代号。"
            "桌宠会参考键鼠空闲，不读聊天日志。"))
        label.set_line_wrap(True)
        label.set_max_width_chars(48)
        label.set_xalign(0)
        content.pack_start(label, True, True, 14)
        dialog.show_all()
        response = dialog.run()
        dialog.destroy()
        return {1: Consent.REMEMBER, 2: Consent.ONCE, 3: Consent.ALL}.get(response)

    def _copy_instructions(self) -> None:
        guide = ROOT / "WAIT_AI.txt"
        try:
            text = guide.read_text(encoding="utf-8")
            if not text:
                raise OSError("empty")
            clip = Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD)
            clip.set_text(text, -1)
        except Exception:
            self._warn("复制失败。请打开本版 GUIDE.md，手动复制接入指引。")

    def _add_action_items(self, menu: Gtk.Menu) -> None:
        acts = self.state.get("acts") or []
        for label, ident in ACT_ITEMS:
            enabled = self.ready and (bool(acts) if ident == "" else ident in acts)
            item = Gtk.MenuItem(label=label)
            item.set_sensitive(enabled)
            item.connect("activate", self._on_action, ident)
            menu.append(item)

    def _on_action(self, _item, ident: str) -> None:
        self.js("PET.act()" if not ident else f"PET.act({_json(ident)})")

    def _menu_cmd(self, label: str, code: Optional[str], enabled: bool = True,
                  check: Optional[bool] = None) -> Gtk.MenuItem:
        if check is not None:
            item = Gtk.CheckMenuItem(label=label)
            item.set_active(bool(check))
        else:
            item = Gtk.MenuItem(label=label)
        item.set_sensitive(enabled and (self.ready if code is not None else True))
        if code is not None:
            item.connect("activate", lambda *_a, c=code: self.js(c))
        return item

    def _build_wait_menu(self) -> Gtk.Menu:
        sub = Gtk.Menu()
        for source in SOURCES:
            remembered = source in self.watch.remembered
            suffix = ""
            if remembered:
                suffix = (" · 已记住，点此关闭并忘记" if self.watch.enabled(source)
                          else " · 未启动，点此忘记")
            item = Gtk.CheckMenuItem(label=source_title(source) + suffix)
            item.set_active(self.watch.enabled(source))
            item.set_sensitive(not self.testing)
            item.connect("activate", self._on_wait_toggle, source)
            sub.append(item)
        sub.append(Gtk.SeparatorMenuItem())
        copy = Gtk.MenuItem(label="复制接入指引")
        copy.connect("activate", lambda *_a: self._copy_instructions())
        sub.append(copy)
        stop = Gtk.MenuItem(label="全部停止并忘记" if self.watch.any_remembered else "全部停止")
        stop.set_sensitive(not self.watch.empty or self.watch.any_remembered)
        stop.connect("activate", self._on_stop_all)
        sub.append(stop)
        sub.show_all()
        return sub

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

    def _build_menu(self) -> Gtk.Menu:
        menu = Gtk.Menu()
        menu.attach_to_widget(self.window, None)
        state = self.state
        long_ok = bool(state.get("long", True)) and self.ready
        toy = bool(state.get("toy"))
        toy_item = self._menu_cmd("收起逗猫棒" if toy else "拿出逗猫棒",
                                  "PET.toy(false)" if toy else "PET.toy(true)")
        menu.append(toy_item)
        menu.append(self._menu_cmd("快进看她变长", "PET.demo()", long_ok))
        actions_item = Gtk.MenuItem(label="小动作")
        actions = Gtk.Menu()
        self._add_action_items(actions)
        actions.show_all()
        actions_item.set_submenu(actions)
        actions_item.set_sensitive(self.ready)
        menu.append(actions_item)
        menu.append(Gtk.SeparatorMenuItem())
        wait_item = Gtk.MenuItem(label="陪我等 AI")
        wait_item.set_submenu(self._build_wait_menu())
        menu.append(wait_item)
        menu.append(Gtk.SeparatorMenuItem())
        grow = state.get("grow", "little")
        menu.append(self._menu_cmd("不变长", "PET.grow('none')", long_ok, grow == "none"))
        menu.append(self._menu_cmd("一点点（你走开才长）", "PET.grow('little')", long_ok,
                                   grow == "little"))
        menu.append(self._menu_cmd("随便长", "PET.grow('free')", long_ok, grow == "free"))
        menu.append(Gtk.SeparatorMenuItem())
        menu.append(self._menu_cmd("出声", "PET.mute(false)" if state.get("muted")
                                   else "PET.mute(true)", True, not state.get("muted")))
        menu.append(Gtk.SeparatorMenuItem())
        skin = state.get("skin", "anime")
        menu.append(self._menu_cmd("原版", "PET.skin('anime')", True, skin == "anime"))
        menu.append(self._menu_cmd("糖猫玩偶", "PET.skin('tang')", True, skin == "tang"))
        menu.append(self._menu_cmd("人形", "PET.skin('human')", True, skin == "human"))
        menu.append(Gtk.SeparatorMenuItem())
        size = state.get("size", 1)
        menu.append(self._menu_cmd("小只", "PET.setSize(0.75)", True, size == 0.75))
        menu.append(self._menu_cmd("刚好", "PET.setSize(1)", True, size in (1, 0)))
        menu.append(self._menu_cmd("大只", "PET.setSize(1.4)", True, size == 1.4))
        if self.gave_up:
            menu.append(Gtk.SeparatorMenuItem())
            retry = Gtk.MenuItem(label="再试一次（她没起来）")
            retry.connect("activate", lambda *_a: self.retry())
            menu.append(retry)
        menu.append(Gtk.SeparatorMenuItem())
        menu.append(self._menu_cmd("叫她回来", "PET.home()", self.ready))
        hide = Gtk.MenuItem(label="躲起来 / 出来")
        hide.connect("activate", lambda *_a: self.toggle_visibility())
        menu.append(hide)
        quit_item = Gtk.MenuItem(label="退出")
        quit_item.connect("activate", lambda *_a: self.quit())
        menu.append(quit_item)
        menu.show_all()
        return menu

    def _root_pointer(self) -> tuple[int, int]:
        try:
            seat = Gdk.Display.get_default().get_default_seat()
            _screen, x, y = seat.get_pointer().get_position()
            return int(x), int(y)
        except Exception:
            return 0, 0

    def show_menu(self) -> bool:
        if self.closing:
            return False
        try:
            menu = self._build_menu()
            px, py = self._root_pointer()

            def position(*_args):
                return px, py, False

            menu.popup(None, None, position, None, 0, Gdk.CURRENT_TIME)
        except Exception:
            pass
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
    def _start_socket(self) -> None:
        path = _socket_path()
        try:
            if os.path.exists(path):
                try:
                    os.unlink(path)
                except OSError:
                    pass
            self.listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            self.listener.bind(path)
            os.chmod(path, 0o600)
            self.listener.listen(1)
            self.listener.setblocking(False)
            GLib.io_add_watch(self.listener.fileno(), GLib.IO_IN | GLib.IO_HUP,
                              self._on_connection)
        except Exception:
            self.listener = None

    def _on_connection(self, fd, _cond) -> bool:
        try:
            conn, _ = self.listener.accept()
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
        try:
            self.watch.shutdown()
        except Exception:
            pass
        try:
            if self.listener:
                self.listener.close()
            p = _socket_path()
            if os.path.exists(p):
                os.unlink(p)
        except Exception:
            pass
        try:
            Gtk.main_quit()
        except Exception:
            pass


def send_command(cmd: str) -> bool:
    path = _socket_path()
    try:
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        s.settimeout(0.4)
        s.connect(path)
        s.sendall((cmd + "\n").encode())
        s.close()
        return True
    except OSError:
        return False


def main(argv: list[str]) -> int:
    if (os.environ.get("XDG_SESSION_TYPE", "").lower() == "wayland"
            and not os.environ.get("DISPLAY")):
        print("HachiPet Linux 需要 XWayland（Wayland 会话里没有 DISPLAY）；"
              "请在支持 XWayland 的会话里运行。", file=sys.stderr)
        return 3
    # 短命令：--show / --toggle / --quit，发送给正在运行的实例
    if len(argv) == 2 and argv[1] in ("--show", "--toggle", "--quit"):
        ok = send_command(argv[1][2:])
        if ok:
            return 0
        if argv[1] == "--quit":
            return 0
    if len(argv) > 1 and not (len(argv) == 2 and argv[1] in ("--show", "--toggle", "--quit")):
        print("用法: linux/hachipet.py [--show|--toggle|--quit]", file=sys.stderr)
        return 2
    testing = os.environ.get("HACHIPET_TEST_MODE") == "1"
    if not testing:
        # 已经有一个实例：默认启动等价于 —show（把躲起来的叫出来）
        target = argv[1][2:] if len(argv) == 2 else "show"
        if send_command(target):
            return 0
    GLib.set_prgname("hachipet")
    GLib.set_application_name(APP_NAME)
    Gtk.init([])
    app = App()
    app._start_poll()
    Gtk.main()
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
