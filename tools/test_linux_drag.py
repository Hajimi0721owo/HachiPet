"""Run the real GTK/WebKit drag path on an isolated Xvfb with a synthetic L layout."""
import ctypes
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace


def exercise(scale):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "linux"))
    from hachipet import App, GdkX11, GLib, Gtk

    def monitor(x, y, w, h, panel=0):
        return SimpleNamespace(
            get_geometry=lambda: SimpleNamespace(x=x, y=y, width=w, height=h),
            get_workarea=lambda: SimpleNamespace(x=x, y=y + panel, width=w, height=h - panel))

    screens = [monitor(1200, 800, 1200, 900, 30), monitor(1200, 0, 1200, 800),
               monitor(0, 0, 1200, 800)]
    GdkX11.X11Display.get_primary_monitor = lambda _: screens[0]
    GdkX11.X11Display.get_monitors = lambda _: screens
    app = Gtk.Application()
    app.register()
    host = App(app, test_mode=True)
    host._start_poll()
    xt = ctypes.CDLL("libXtst.so.6")
    dpy = ctypes.c_void_p(host.x.dpy)

    def wait(ms):
        loop = GLib.MainLoop()
        GLib.timeout_add(ms, loop.quit)
        loop.run()

    def until(condition):
        end = time.monotonic() + 10
        while not condition():
            if time.monotonic() > end:
                raise AssertionError((host.wa, host.x.origin(host.xid), host.rects[:1]))
            wait(20)

    def move(x, y):
        xt.XTestFakeMotionEvent(dpy, -1, x * scale, y * scale, ctypes.c_ulong(0))
        host.x.x11.XFlush(dpy)

    def button(down):
        xt.XTestFakeButtonEvent(dpy, 1, down, ctypes.c_ulong(0))
        host.x.x11.XFlush(dpy)

    def head():
        x, y, w, h = host.rects[0]
        return x + w / 2, y + h / 2

    def over_window():
        pointer = host.x.pointer()
        return pointer is not None and pointer[3] == host.xid

    def grab():
        x, y = head()
        move(int(x), int(y))
        until(over_window)
        button(True)
        return int(y)

    def follow(x, y):
        move(x, y)
        until(lambda: abs(head()[0] - x) < 12 and abs(head()[1] - (y - 46)) < 18)
        assert host.x.origin(host.xid) == (0, 0)
        assert (host.view.get_width(), host.view.get_height()) == (1200, 870)
        vx, vy = host.view_pos
        hx, hy = head()
        assert vx <= hx < vx + 1200 and vy <= hy < vy + 870, (head(), host.view_pos)

    try:
        until(lambda: host.rects)
        assert host.wa == (1200, 830, 1200, 870)
        grab()
        follow(2050, 1250)
        follow(1900, 801)
        follow(1900, 799)
        follow(1900, 500)
        follow(1201, 460)
        follow(1199, 460)
        follow(500, 460)
        follow(2100, 530)
        follow(1800, 1100)
        follow(550, 400)
        button(False)
        until(lambda: host.wa == (0, 0, 1200, 800) and len(host.rects) == 1
              and 790 <= sum(host.rects[0][1::2]) <= 800)
        # 等松手回弹、滑动结束后，再抓坐姿中心。
        wait(1500)
        move(50, 50)
        until(lambda: not over_window())
        y = grab()
        move(1199, y)
        until(lambda: abs(head()[0] - 1199) < 4)
        wait(400)
        before = head()[0]
        move(1201, y)
        until(lambda: host._pointer_pos() == (1201, y))
        wait(400)
        assert abs(head()[0] - before) <= 4, (before, head())
        button(False)
        until(lambda: host.wa == (1200, 0, 1200, 800) and 1238 <= head()[0] <= 1300)
        # 菜单定位需要扣除 WebView 在透明窗口中的偏移。
        host._test_contextmenu()
        until(lambda: host.menu_open)
        anchored, rect = host.menu_popover.get_pointing_to()
        vx, vy = host.view_pos
        assert anchored and (rect.x + vx, rect.y + vy) == (1201, y)
        host._dismiss_menu()
        until(lambda: not host.menu_open)
        print(f"PASS Linux {scale}x drag across three displays, release, click-through, re-grab and menu")
    finally:
        host.quit()


if __name__ == "__main__":
    for scale in (1, 2):
        with tempfile.TemporaryDirectory() as home:
            env = dict(os.environ, GDK_BACKEND="x11", GDK_SCALE=str(scale), HACHIPET_TEST_MODE="1",
                       XDG_RUNTIME_DIR=home, XDG_CACHE_HOME=home, XDG_DATA_HOME=home, XDG_CONFIG_HOME=home)
            screen = f"-screen 0 {2400 * scale}x{1700 * scale}x24"
            subprocess.run(["xvfb-run", "-a", "-s", screen, sys.executable, "-B", "-c",
                            f"from test_linux_drag import exercise; exercise({scale})"],
                           cwd=Path(__file__).resolve().parent, env=env, check=True)
