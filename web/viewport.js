// 桌宠在工作区内做物理模拟。窗口覆盖整个桌面，WebView 只绘制其中一块。
// 快速甩动时脚会滞后，头脚不能同时容纳时，优先让头留在画面里。
function followAxis(pos, foot, head, size, total) {
  const pad = Math.min(280, size / 3);
  const low = Math.max(head + pad, foot + 100) - size;
  const high = Math.min(head - pad, foot - 100);
  // GTK 移动和 WebKit 绘制可能错开一帧，只移到最近的安全边界，避免旧画面闪到远处。
  const next = low <= high ? Math.max(low, Math.min(pos, high))
    : head + (foot > head ? -pad : pad - size);
  return Math.round(Math.max(0, Math.min(next, total - size)));
}

export class Viewport {
  constructor(screens, moving = false) {
    this.moving = moving;
    this.viewX = this.viewY = 0;
    this.screens = screens;
    this.index = 0;
    this.offsetX = this.offsetY = 0;
    if (screens) {
      this.desktopW = Math.max(...screens.map(([[x, , w]]) => x + w));
      this.desktopH = Math.max(...screens.map(([[, y, , h]]) => y + h));
      this.update(null);
    }
  }

  get area() { return this.screens?.[this.index][1]; }
  // 和单屏外壳一致，底部有任务栏时把脚底放在任务栏上沿。
  floor(index = this.index) {
    const [[, y, , h], [, top, , height]] = this.screens[index];
    return !this.moving && top + height < y + h - .01 ? height : height - 6;
  }

  update(landing) {
    this.offsetX = this.area[0] + (landing?.x ?? 0);
    this.offsetY = this.area[1] + (landing?.y ?? 0);
  }

  // 移动的 WebView 使用屏幕坐标，固定的 WebView 使用窗口坐标。
  point(e) {
    return this.moving && e.isTrusted ? { x: e.screenX, y: e.screenY } : { x: e.clientX, y: e.clientY };
  }

  // 画布在工作区中的原点。外壳的命中框只加工作区偏移，不受 WebView 平移影响。
  get left() { return this.viewX - this.offsetX; }
  get top() { return this.viewY - this.offsetY; }
  local(x, y) { return { x: x - this.offsetX, y: y - this.offsetY }; }

  follow(body, showArea, width, height) {
    this.update(body.landing);
    if (!this.moving) return;
    const [x, y] = this.area;
    if (!body.pull && showArea) {
      this.viewX = Math.min(x, this.desktopW - width);
      this.viewY = Math.min(y, this.desktopH - height);
      return;
    }
    const { F, H } = body, sit = body.mode === 'sit';
    const headX = sit ? F.x : H.x, headY = sit ? F.y - body.dim.sitH : H.y;
    this.viewX = followAxis(this.viewX, F.x + this.offsetX, headX + this.offsetX, width, this.desktopW);
    this.viewY = followAxis(this.viewY, F.y + this.offsetY, headY + this.offsetY, height, this.desktopH);
  }

  screenAt(px, py) {
    return this.screens.findIndex(([[x, y, w, h]]) => px >= x && px < x + w && py >= y && py < y + h);
  }

  drag(body, { x, y }) {
    // 手还在上屏时，脚已经可以悬在下屏。
    let index = body.mode === 'held' ? this.screenAt(x, y + body.dim.nat) : -1;
    if (index < 0) index = this.screenAt(x, y);
    if (index < 0) return;
    const [left, top] = this.area;
    body.dragBounds(-left, this.desktopW - left, this.screens[index][1][1] + this.floor(index) - top);
  }

  // 拖动期间保持原点不变。松手时同时平移桌宠和鼠标，屏幕间的空白不作为落点。
  drop(body, mouse, { x, y }) {
    const [oldX, oldY] = this.area;
    const index = this.screenAt(x ?? mouse.x + oldX, y ?? mouse.y + oldY);
    const changed = index >= 0 && index !== this.index;
    if (changed) this.index = index;
    const [left, top, width] = this.area;
    const dx = oldX - left, dy = oldY - top;
    mouse.x += dx; mouse.y += dy;
    body.dropAt(dx, dy, width, this.floor());
    this.update(body.landing);
    return changed ? index : null;
  }
}
