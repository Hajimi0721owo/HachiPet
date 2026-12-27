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
  constructor(screens) {
    this.screens = screens;
    this.area = screens?.[0][1];
    this.viewX = this.viewY = 0;
    this.offsetX = this.offsetY = 0;
    if (screens) {
      this.desktopW = Math.max(...screens.map(([[x, , w]]) => x + w));
      this.desktopH = Math.max(...screens.map(([[, y, , h]]) => y + h));
    }
  }

  // 画布在工作区中的原点。外壳的命中框只加工作区偏移，不受 WebView 平移影响。
  get left() { return this.viewX - this.offsetX; }
  get top() { return this.viewY - this.offsetY; }
  local(x, y) { return { x: x - this.offsetX, y: y - this.offsetY }; }

  follow(body, showArea, width, height) {
    const [x, y] = this.area;
    this.offsetX = x + (body.landing?.x ?? 0);
    this.offsetY = y + (body.landing?.y ?? 0);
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
    // 拎着靠近下边缘时，提前给悬在下一块屏幕上的脚留出空间。
    const below = body.mode === 'held' ? this.screenAt(x, y + body.dim.nat) : -1;
    const target = this.screens[below] ?? this.screens[this.screenAt(x, y)];
    if (!target) return;
    const [left, top] = this.area, [, floorY, , height] = target[1];
    body.dragBounds(-left, this.desktopW - left, floorY + height - top - 6);
  }

  // 松手时才切换工作区。失焦时沿用最后一次光标位置，屏幕间的空白不作为落点。
  drop(body, mouse, { x, y }) {
    const [oldX, oldY] = this.area;
    const index = this.screenAt(x ?? mouse.x + oldX, y ?? mouse.y + oldY);
    const next = this.screens[index]?.[1] ?? this.area;
    const changed = next !== this.area;
    this.area = next;
    const [left, top, width, height] = next;
    const dx = oldX - left, dy = oldY - top;
    mouse.x += dx; mouse.y += dy;
    body.dropAt(dx, dy, width, height - 6);
    return changed ? index : null;
  }
}
