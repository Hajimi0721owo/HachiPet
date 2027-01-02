// 逗猫棒（单摆）与抛零食小游戏（拖拽选角度/力度瞄准 + 虚线抛物线预览 + 弹跳物理）
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SNACK_G = 1650;

export class Toy {
  constructor(cfg, s) { this.cfg = cfg; this.s = s; this.len = (cfg.body - cfg.ring) * s + 46; this.on = false; this.a = 0; this.va = 0; this.x = this.y = 0; this.px = this.py = 0; this.vx = 0; this.still = 0; }
  show(x, y) { this.on = true; this.x = this.px = x; this.y = this.py = y; this.a = .5; this.va = 0; }
  // 光标在 (x,y)；布偶身子中心在 bob
  step(dt, x, y) {
    const ax = ((x - this.x) / dt - this.vx) / Math.max(dt, .004); this.vx = (x - this.x) / dt;
    this.still = Math.hypot(x - this.x, y - this.y) > 1.5 ? 0 : this.still + dt;
    this.x = x; this.y = y;
    this.va += (-2600 / this.len * Math.sin(this.a) - Math.max(-9000, Math.min(9000, ax)) / this.len * Math.cos(this.a) - this.va * 2.2) * dt;
    this.a = Math.max(-1.3, Math.min(1.3, this.a + this.va * dt));
  }
  get bob() { return [this.x + Math.sin(this.a) * this.len, this.y + Math.cos(this.a) * this.len]; }
  rows() {                                       // 整张图绕光标转；绳子上端多余的部分裁掉
    const { cfg, s, a } = this, c = Math.cos(a), n = Math.sin(a), [bx, by] = this.bob;
    const top = Math.max(0, cfg.body - this.len / s), P = (u, v) => { const X = (u * cfg.w - cfg.cx) * s, Y = (v - cfg.body) * s; return [bx + X * c + Y * n, by - X * n + Y * c, u, v / cfg.h]; };
    return [[P(0, top), P(1, top)], [P(0, cfg.h), P(1, cfg.h)]];
  }
}

// 抛出去的零食：先悬停待瞄准（ready）→ 像弹弓一样按住往后拉蓄力（aiming）→ 松手朝反方向发射（flying）
export class Snack {
  constructor(cfg, s) {
    this.cfg = cfg; this.s = s * .78;
    this.r = Math.max(24, (cfg.foot - cfg.ring) * this.s * .45);
    this.mode = 'off'; // 'off' | 'ready' | 'aiming' | 'flying'
    this.x = this.y = this.ax = this.ay = this.mx = this.my = this.ox = this.oy = 0;
    this.vx = this.vy = this.rot = this.vr = 0;
    this.sq = 1; this.sqv = 0; this.bounces = 0; this.age = 0; this.bobT = 0; this.sparkT = 0;
  }
  get on() { return this.mode !== 'off'; }
  get ready() { return this.mode === 'ready'; }
  get aiming() { return this.mode === 'aiming'; }
  get flying() { return this.mode === 'flying'; }

  // 悬停在指定位置等待玩家向后拉弓瞄准
  spawn(x, y) {
    this.mode = 'ready'; this.x = this.ax = this.mx = x; this.y = this.ay = this.my = y;
    this.vx = this.vy = this.rot = this.vr = 0;
    this.sq = 1.24; this.sqv = 0; this.bounces = 0; this.age = 0; this.bobT = 0; this.sparkT = 0;
  }
  clear() { this.mode = 'off'; }
  hitBox() { const r = this.r * (this.flying ? 1.3 : 1.65); return [this.x - r, this.y - r, r * 2, r * 2]; }
  hit(x, y) { return this.on && Math.hypot(x - this.x, y - this.y) <= this.r * (this.flying ? 1.35 : 1.7); }

  startAim(x, y) {
    this.mode = 'aiming';
    this.ax = this.x; this.ay = this.y;
    this.ox = x - this.x; this.oy = y - this.y;
    this.mx = this.ax; this.my = this.ay;
    this.vx = this.vy = this.vr = 0; this.sq = 1.04; this.sqv = 0; this.age = 0;
  }
  moveAim(x, y, W, floor) {
    if (!this.aiming) return;
    this.mx = x - this.ox; this.my = y - this.oy; this.age = 0;
    const px = this.mx - this.ax, py = this.my - this.ay, d = Math.hypot(px, py);
    // 愤怒的小鸟弹弓手感：零食跟着鼠标往后拉，蓄力越深压缩越明显
    const pull = Math.min(58, d * .36);
    let nx = d > 1 ? this.ax + (px / d) * pull : this.ax;
    let ny = d > 1 ? this.ay + (py / d) * pull : this.ay;
    if (W) nx = clamp(nx, this.r + 12, W - this.r - 12);
    if (floor) ny = clamp(ny, this.r + 12, floor - this.r * .9);
    this.x = nx; this.y = ny;
    this.sq = 1 - Math.min(.16, (d / 220) * .16);
    this.rot = d > 8 ? clamp(-px * .003, -.55, .55) : 0;
  }
  // 计算当前后拉对应的反向发射初速度、仰角（度）与力度（0..100）
  aimVector(defaultDir = -1) {
    const dx = this.ax - this.mx, dy = this.ay - this.my, d = Math.hypot(dx, dy);
    if (d < 14) {
      return { vx: defaultDir * 440, vy: -580, deg: 53, power: 40, dist: d };
    }
    const maxD = 220, p = clamp(d / maxD, .08, 1);
    const speed = 260 + p * 1240;
    const vx = (dx / d) * speed, vy = (dy / d) * speed;
    const deg = Math.round(Math.atan2(-vy, Math.abs(vx)) * 180 / Math.PI);
    return { vx, vy, deg, power: Math.round(p * 100), dist: d };
  }
  fire(defaultDir = -1) {
    if (!this.aiming) return false;
    const { vx, vy } = this.aimVector(defaultDir);
    this.mode = 'flying';
    this.x = this.ax; this.y = this.ay;
    this.vx = vx; this.vy = vy;
    this.vr = clamp(vx * .011, -13, 13) || 5;
    this.sq = 1.28; this.sqv = 0; this.bounces = 0; this.age = 0; this.sparkT = 0;
    return true;
  }

  // 实时弹弓拉绳 + 反向虚线抛物线预览点：返回 [[quad, alpha], ...] 和落点/末端坐标
  previewDots(W, floor) {
    if (!this.aiming) return { dots: [], tip: null };
    const { vx, vy, dist } = this.aimVector();
    if (dist < 14) return { dots: [], tip: null };
    const dots = [], minX = this.r + 12, maxX = W - this.r - 12, lowY = floor - this.r * .9;
    const pushDot = (cx, cy, r, a) => dots.push([[[[cx - r, cy - r, 0, 0], [cx + r, cy - r, 1, 0]], [[cx - r, cy + r, 0, 1], [cx + r, cy + r, 1, 1]]], a]);
    // 后拉皮筋虚点与发射锚点
    if (Math.hypot(this.x - this.ax, this.y - this.ay) > 10) {
      for (const t of [.3, .56, .8]) pushDot(this.x + (this.ax - this.x) * t, this.y + (this.ay - this.y) * t, 3.8, .48);
      pushDot(this.ax, this.ay, 5.5, .62);
    }
    let x = this.ax, y = this.ay, cvx = vx, cvy = vy;
    const stepDt = .016, emitEvery = 4, totalSteps = 72;
    let tip = null;
    for (let i = 1; i <= totalSteps; i++) {
      cvy += SNACK_G * stepDt;
      x += cvx * stepDt; y += cvy * stepDt;
      if (x < minX) { x = minX; cvx = Math.abs(cvx) * .72; }
      else if (x > maxX) { x = maxX; cvx = -Math.abs(cvx) * .72; }
      if (y < this.r + 8) { y = this.r + 8; cvy = Math.abs(cvy) * .45; }
      if (y >= lowY) {
        pushDot(x, lowY, 10.5, .98);
        tip = [x, lowY]; break;
      }
      if (i % emitEvery === 0) {
        const k = i / totalSteps, r = 8.5 * (1 - k * .52), a = .94 * (1 - k * .66);
        pushDot(x, y, r, a);
        tip = [x, y];
      }
    }
    return { dots, tip };
  }

  // 返回事件数组（'bounce' | 'spark' | 'expire'）
  step(dt, W, floor) {
    const ev = [];
    if (!this.on) return ev;
    if (this.aiming) { this.age += dt; return ev; }
    this.sqv += (-(this.sq - 1) * 260 - this.sqv * 14) * dt;
    this.sq = clamp(this.sq + this.sqv * dt, .68, 1.35);
    this.age += dt;
    if (this.ready) {
      this.bobT += dt;
      this.y = this.ay + Math.sin(this.bobT * 3.8) * 6;
      this.rot = Math.sin(this.bobT * 2.2) * .12;
      if (this.age > 28) { this.clear(); ev.push('expire'); }
      return ev;
    }
    if (this.age > 18) { this.clear(); ev.push('expire'); return ev; }
    this.vy += SNACK_G * dt;
    this.x += this.vx * dt; this.y += this.vy * dt; this.rot += this.vr * dt;
    const minX = this.r + 12, maxX = W - this.r - 12, lowY = floor - this.r * .9;
    if (this.x < minX) { this.x = minX; this.vx = Math.abs(this.vx) * .72; this.vr = -this.vr * .7; this.sq = .82; ev.push('bounce'); }
    else if (this.x > maxX) { this.x = maxX; this.vx = -Math.abs(this.vx) * .72; this.vr = -this.vr * .7; this.sq = .82; ev.push('bounce'); }
    if (this.y < this.r + 8) { this.y = this.r + 8; this.vy = Math.abs(this.vy) * .45; }
    if (this.y >= lowY) {
      this.y = lowY;
      if (this.vy > 140) {
        this.vy = -this.vy * .54; this.vx *= .78; this.vr = this.vx * .018;
        this.bounces++; this.sq = .74; ev.push('bounce');
      } else {
        this.vy = 0; this.vx *= Math.exp(-5.5 * dt); this.vr = this.vx * .02;
        if (Math.abs(this.vx) < 8) { this.vx = 0; this.vr = 0; }
      }
    } else if (this.bounces === 0 && (this.sparkT -= dt) < 0) {
      this.sparkT = .085; ev.push('spark');
    }
    return ev;
  }
  rows() {
    const { cfg, s, rot, sq } = this, c = Math.cos(rot), n = Math.sin(rot);
    const v0 = cfg.ring, v1 = cfg.foot, cy = (v0 + v1) * .5, sy = sq, sx = 1 / Math.sqrt(sq);
    const P = (u, v) => {
      const X = (u * cfg.w - cfg.cx) * s * sx, Y = (v - cy) * s * sy;
      return [this.x + X * c - Y * n, this.y + X * n + Y * c, u, v / cfg.h];
    };
    return [[P(0, v0), P(1, v0)], [P(0, v1), P(1, v1)]];
  }
  shadowRows(floor) {
    const lift = Math.max(0, floor - this.y - this.r), W = this.r * 2.1 * (1 - Math.min(.65, lift / 520)), H = W * .24;
    const x = this.x, y = floor - 1;
    return [[[x - W / 2, y - H / 2, 0, 0], [x + W / 2, y - H / 2, 1, 0]], [[x - W / 2, y + H / 2, 0, 1], [x + W / 2, y + H / 2, 1, 1]]];
  }
}

// 红外激光红点贴图：亮白核心 + 霓虹红光晕，亮暗壁纸上都清楚
export function laserCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(.24, 'rgba(255,220,226,.98)');
  r.addColorStop(.46, 'rgba(255,34,66,.92)');
  r.addColorStop(.72, 'rgba(255,16,64,.36)');
  r.addColorStop(1, 'rgba(255,0,48,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return c;
}

// 红外激光笔：带荧光拖尾的红点，桌宠会冲刺、急刹漂移、高空扑跳追着跑
export class Laser {
  constructor() {
    this.on = false; this.x = this.y = 0; this.t = 0; this.still = 0;
    this.trail = [];
  }
  show(x, y) {
    this.on = true; this.x = x; this.y = y; this.t = 0; this.still = 0;
    this.trail = [{ x, y, age: 0 }];
  }
  off() { this.on = false; this.trail = []; }
  move(x, y) {
    if (!this.on) return;
    const d = Math.hypot(x - this.x, y - this.y);
    if (d > 1.5) this.still = 0;
    // 快速甩动光标时在两点之间补插几个光点，拖尾更顺滑不断层
    if (d > 10) {
      const steps = Math.min(8, Math.ceil(d / 14));
      for (let i = 1; i <= steps; i++) {
        const k = i / steps;
        this.trail.push({ x: this.x + (x - this.x) * k, y: this.y + (y - this.y) * k, age: (1 - k) * .018 });
      }
      if (this.trail.length > 26) this.trail.splice(0, this.trail.length - 26);
    } else if (d > 1.5) {
      this.trail.push({ x, y, age: 0 });
      if (this.trail.length > 26) this.trail.shift();
    }
    this.x = x; this.y = y;
  }
  step(dt, x, y) {
    if (!this.on) return;
    this.t += dt;
    if (Math.hypot(x - this.x, y - this.y) > 1.5) this.move(x, y);
    else this.still += dt;
    for (const p of this.trail) p.age += dt;
    this.trail = this.trail.filter(p => p.age < .17);
  }
  rows(size = 1) {
    if (!this.on) return [];
    const out = [], q = (x, y, r, a) => [[[[x - r, y - r, 0, 0], [x + r, y - r, 1, 0]], [[x - r, y + r, 0, 1], [x + r, y + r, 1, 1]]], a];
    for (const p of this.trail) {
      const k = 1 - p.age / .17;
      if (k <= .04) continue;
      out.push(q(p.x, p.y, (4.5 + 8.5 * k) * size, .58 * k * k));
    }
    const pulse = 1 + Math.sin(this.t * 24) * .11;
    out.push(q(this.x, this.y, 16 * size * pulse, .98));
    out.push(q(this.x, this.y, 8 * size, 1));
    return out;
  }
}

// 让桌宠疯追激光红点：全速冲刺、急刹扬尘漂移、高空扑跳、贴地猛扑按红点
export function chaseLaser(dt, body, fx, size, laser, st, { speed = 1, partnerX, onSkid, onPounce, onPawHit, onEmptyPaw } = {}) {
  if (!laser.on || body.mode !== 'sit' || body.pull) return false;
  st.pounceCd = Math.max(0, (st.pounceCd ?? 0) - dt);
  st.dustCd = Math.max(0, (st.dustCd ?? 0) - dt);
  st.skidCd = Math.max(0, (st.skidCd ?? 0) - dt);
  st.pawT = st.pawT ?? 0;
  st.emptyCd = Math.max(0, (st.emptyCd ?? 0) - dt);

  // 双宠同追红点时稍微错开站位，停下时会一左一右把红点夹在中间，不重叠
  let aimX = laser.x;
  if (partnerX !== undefined && Math.abs(partnerX - laser.x) < 95 * size) {
    const flank = body.F.x <= partnerX ? -1 : 1;
    aimX = clamp(laser.x + flank * 58 * size, 65, body.w - 65);
  }
  const dx = aimX - body.F.x, up = body.floor - laser.y, adx = Math.abs(dx);
  const maxV = 940 * speed;

  if (!body.planted) {
    body.F.vx += clamp(dx * 2.4, -380, 380) * dt;
    return true;
  }

  // 1. 高空扑跳：红点悬在头顶上方时蹿起来扑抓
  if (adx < 135 * size && up > body.dim.sitH * .72 && up < body.dim.sitH * 3.1 && st.pounceCd <= 0) {
    const h = clamp(up, body.dim.sitH * .8, 250);
    body.F.vy = -clamp(Math.sqrt(2 * 2600 * h), 540, 860);
    body.F.vx = clamp(dx * 3.6, -460, 460);
    body.F.y -= 1; body.qv += 3.6;
    body.events.push('hop');
    fx.dust(body.F.x, body.floor, 5);
    st.pounceCd = .46 + Math.random() * .16;
    st.pawT = 0;
    onPounce?.();
    return true;
  }

  // 2. 贴地猛扑按红点：停在脚下太久还会一脸疑惑发现手心是空的
  if (adx < 46 * size && up <= body.dim.sitH * .78) {
    if (Math.abs(body.F.vx) > 220 && st.pounceCd <= 0) {
      body.F.vy = -270; body.F.vx *= .35; body.F.y -= 1; body.qv -= 3.5;
      fx.pow(laser.x, laser.y, 7, 'spark', 105);
      fx.dust(body.F.x, body.floor, 4);
      st.pounceCd = .55; st.pawT = 0;
      onPawHit?.();
      return true;
    }
    body.F.vx *= Math.exp(-10 * dt);
    st.pawT += dt;
    if (st.pawT > .75 && st.emptyCd <= 0) {
      st.pawT = 0; st.emptyCd = 4.5;
      body.poke();
      fx.mark('ask', 46, -2, 1.3, 17);
      onEmptyPaw?.();
    }
    return true;
  }

  st.pawT = 0;
  // 3. 满屏冲刺 + 急刹滑行漂移
  const dir = Math.sign(dx);
  if (dir && Math.sign(body.F.vx) === -dir && Math.abs(body.F.vx) > 230 && st.skidCd <= 0) {
    fx.dust(body.F.x, body.floor, 5);
    body.qv -= 2.2;
    st.skidCd = .26;
    onSkid?.();
  }
  const wantV = adx < 18 * size ? 0 : clamp(dx * (5.6 * speed), -maxV, maxV);
  const accel = (dir && Math.sign(body.F.vx) === -dir) ? 13.5 : 8.5;
  body.F.vx += (wantV - body.F.vx) * (1 - Math.exp(-accel * dt));
  if (Math.abs(body.F.vx) > 280 && st.dustCd <= 0) {
    fx.dust(body.F.x - Math.sign(body.F.vx) * 20 * size, body.floor, 2);
    body.qv += (Math.random() < .5 ? 1.3 : -1.1);
    st.dustCd = .16 + Math.random() * .07;
  }
  return true;
}

// 桌面毛线球贴图：深紫粗描边 + 粉紫毛线缠绕纹 + 高光，旋转时一眼能看出滚动方向
export function ballCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), R = 54, cx = 64, cy = 64;
  g.save();
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
  const bg = g.createRadialGradient(cx - 18, cy - 20, 8, cx, cy, R + 8);
  bg.addColorStop(0, '#ffd6ec'); bg.addColorStop(.55, '#ff8ec3'); bg.addColorStop(1, '#c864b8');
  g.fillStyle = bg; g.fillRect(0, 0, 128, 128);
  // 几组交错的毛线股（旋转时辨识度很高）
  const strand = (pts, color, w) => {
    g.beginPath(); g.moveTo(pts[0], pts[1]); g.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
    g.lineCap = 'round'; g.lineWidth = w + 5; g.strokeStyle = 'rgba(43,33,85,.55)'; g.stroke();
    g.lineWidth = w; g.strokeStyle = color; g.stroke();
  };
  strand([4, 34, 62, 16, 124, 48], '#fff0f7', 11);
  strand([2, 62, 64, 44, 126, 78], '#c9b3ff', 10);
  strand([8, 92, 68, 76, 122, 108], '#ffe3a8', 10);
  strand([26, 4, 54, 64, 36, 124], '#ffacd4', 9);
  strand([68, 4, 96, 62, 74, 124], '#b7dcff', 9);
  // 高光
  g.fillStyle = 'rgba(255,255,255,.68)';
  g.beginPath(); g.ellipse(44, 38, 14, 8, -.65, 0, Math.PI * 2); g.fill();
  g.restore();
  // 深紫粗描边，和角色立绘统一
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2);
  g.lineWidth = 7; g.strokeStyle = '#2b2155'; g.stroke();
  return c;
}

const BALL_G = 1850;
// 桌面物理毛线球：重力弹跳 + 墙壁反弹 + 滚动旋转 + 鼠标抓甩/轻点抽射 + 双宠来回传球
export class Ball {
  constructor(size = 1) {
    this.r = 26 * size;
    this.on = false; this.grabbed = false;
    this.x = this.y = this.vx = this.vy = this.rot = this.vr = 0;
    this.sq = 1; this.sqv = 0;
    this.rally = 0; this.airHits = 0; this.lastTouch = null;
    this.cdMain = 0; this.cdBuddy = 0; this.sparkT = 0; this.still = 0;
    this.samples = []; this.grabX = 0; this.grabY = 0; this.ox = 0; this.oy = 0;
  }
  setSize(size) { this.r = 26 * size; }
  spawn(x, y, dir = -1) {
    this.on = true; this.grabbed = false;
    this.x = x; this.y = y;
    this.vx = dir * 240; this.vy = -340;
    this.rot = 0; this.vr = dir * 7;
    this.sq = 1.24; this.sqv = 0;
    this.rally = 0; this.airHits = 0; this.lastTouch = 'user';
    this.cdMain = .25; this.cdBuddy = .25; this.sparkT = 0; this.still = 0;
  }
  off() { this.on = false; this.grabbed = false; this.rally = 0; this.airHits = 0; }
  hitBox() { const r = this.r * 1.45; return [this.x - r, this.y - r, r * 2, r * 2]; }
  hit(x, y) { return this.on && Math.hypot(x - this.x, y - this.y) <= this.r * 1.5; }

  grab(x, y, now) {
    this.grabbed = true; this.still = 0;
    this.grabX = x; this.grabY = y;
    this.ox = x - this.x; this.oy = y - this.y;
    this.vx = this.vy = this.vr = 0; this.sq = 1.15; this.sqv = 0;
    this.samples = [{ x: this.x, y: this.y, t: now }];
  }
  drag(x, y, now, W, floor) {
    if (!this.grabbed) return;
    this.still = 0;
    this.x = clamp(x - this.ox, this.r + 8, W - this.r - 8);
    this.y = clamp(y - this.oy, this.r + 8, floor - this.r);
    this.samples.push({ x: this.x, y: this.y, t: now });
    const cut = now - 95;
    while (this.samples.length > 2 && this.samples[0].t < cut) this.samples.shift();
  }
  release(x, y, now) {
    if (!this.grabbed) return false;
    this.grabbed = false; this.still = 0;
    this.lastTouch = 'user'; this.cdMain = .18; this.cdBuddy = .18;
    const moved = Math.hypot(x - this.grabX, y - this.grabY);
    if (moved < 9) {
      this.samples = [];
      // 轻点一下 = 帮她们把球踢高传出去！
      const dir = Math.random() < .5 ? -1 : 1;
      this.vx = dir * (260 + Math.random() * 180);
      this.vy = -(640 + Math.random() * 160);
      this.vr = dir * 9; this.sq = 1.28;
      return 'tap';
    }
    // 松手前按当前时刻淘汰过期采样并补录静止点，防止拖快后停手再松仍然猛甩出去
    this.samples.push({ x: this.x, y: this.y, t: now });
    const cut = now - 95;
    while (this.samples.length > 1 && this.samples[0].t < cut) this.samples.shift();
    const a = this.samples[0], b = this.samples[this.samples.length - 1];
    this.samples = [];
    const dt = Math.max(.016, (b.t - a.t) / 1000);
    this.vx = clamp((b.x - a.x) / dt, -1550, 1550);
    this.vy = clamp((b.y - a.y) / dt, -1450, 1100);
    this.vr = clamp(this.vx / Math.max(18, this.r), -18, 18);
    this.sq = 1.25;
    return 'throw';
  }

  // 桌宠踢球 / 头球传球：双宠模式下强制跨半场高弧传球，单宠模式下高抛颠球
  kickBy(who, petX, targetX, W, isAir) {
    const prev = this.lastTouch;
    const isPass = !!prev && prev !== who && prev !== 'user';
    this.lastTouch = who;
    this.still = 0;
    if (who === 'main') { this.cdMain = .42; this.cdBuddy = .12; }
    else { this.cdBuddy = .42; this.cdMain = .12; }
    this.rally = (prev === 'user' || !prev) ? 1 : this.rally + 1;
    this.airHits = isAir ? this.airHits + 1 : 0;

    // 双宠时固定跨过中线传向对方半场（左 <-> 右），拉出漂亮的跨屏大弧线
    let goalX;
    if (targetX !== undefined) {
      const sendLeft = who === 'main';
      goalX = sendLeft
        ? clamp(Math.min(targetX, W * .34) + (Math.random() - .5) * 140, 120, W * .41)
        : clamp(Math.max(targetX, W * .66) + (Math.random() - .5) * 140, W * .59, W - 120);
    } else {
      goalX = clamp(petX + (petX > W / 2 ? -1 : 1) * (240 + Math.random() * 260), 110, W - 110);
    }
    const dist = Math.abs(goalX - this.x);
    const flightT = clamp(.72 + dist / 1400 + Math.random() * .16, .76, 1.18);
    const vy = -clamp(.5 * BALL_G * flightT + (isAir ? 60 : 95), 680, 1080);
    const vx = clamp((goalX - this.x) / flightT, -860, 860);
    this.vx = Math.abs(vx) < 150 ? (who === 'main' ? -260 : 260) : vx;
    this.vy = vy;
    this.vr = clamp(this.vx * .018, -16, 16);
    this.sq = 1.32; this.sqv = 0;
    return { rally: this.rally, airHits: this.airHits, isPass, isAir };
  }

  step(dt, W, floor) {
    const ev = [];
    if (!this.on) return ev;
    this.cdMain = Math.max(0, this.cdMain - dt);
    this.cdBuddy = Math.max(0, this.cdBuddy - dt);
    this.sqv += (-(this.sq - 1) * 290 - this.sqv * 14) * dt;
    this.sq = clamp(this.sq + this.sqv * dt, .72, 1.38);
    if (this.grabbed) return ev;

    this.vy += BALL_G * dt;
    this.x += this.vx * dt; this.y += this.vy * dt; this.rot += this.vr * dt;
    const minX = this.r + 8, maxX = W - this.r - 8, lowY = floor - this.r;
    if (this.x < minX) { this.x = minX; this.vx = Math.abs(this.vx) * .82; this.vr = -this.vr * .75; this.sq = .8; ev.push('wall'); }
    else if (this.x > maxX) { this.x = maxX; this.vx = -Math.abs(this.vx) * .82; this.vr = -this.vr * .75; this.sq = .8; ev.push('wall'); }
    if (this.y < this.r + 8) { this.y = this.r + 8; this.vy = Math.abs(this.vy) * .58; this.sq = .84; ev.push('wall'); }
    if (this.y >= lowY) {
      this.y = lowY;
      this.airHits = 0;
      if (this.vy > 135) {
        this.vy = -this.vy * .74; this.vx *= .92; this.vr = this.vx / Math.max(16, this.r);
        this.sq = .75; ev.push('bounce');
      } else {
        this.vy = 0; this.vx *= Math.exp(-1.8 * dt); this.vr = this.vx / Math.max(16, this.r);
        if (Math.abs(this.vx) < 10) { this.vx = 0; this.vr = 0; this.still += dt; }
      }
    } else if (Math.hypot(this.vx, this.vy) > 460 && (this.sparkT -= dt) < 0) {
      this.sparkT = .075; ev.push('spark');
    }
    return ev;
  }

  rows() {
    const { x, y, r, rot, sq } = this, c = Math.cos(rot), n = Math.sin(rot);
    const sy = sq, sx = 1 / Math.sqrt(sq);
    const P = (u, v) => {
      const X = (u * 2 - 1) * r * sx, Y = (v * 2 - 1) * r * sy;
      return [x + X * c - Y * n, y + X * n + Y * c, u, v];
    };
    return [[P(0, 0), P(1, 0)], [P(0, 1), P(1, 1)]];
  }
  shadowRows(floor) {
    const lift = Math.max(0, floor - this.y - this.r), W = this.r * 2.15 * (1 - Math.min(.62, lift / 540)), H = W * .22;
    const x = this.x, y = floor - 1;
    return [[[x - W / 2, y - H / 2, 0, 0], [x + W / 2, y - H / 2, 1, 0]], [[x - W / 2, y + H / 2, 0, 1], [x + W / 2, y + H / 2, 1, 1]]];
  }
}

// 桌宠追球/顶球/双宠左右半场传球 AI
export function chaseBall(dt, body, fx, size, ball, st, { who, partnerX, W, speed = 1, onKick } = {}) {
  if (!ball.on || ball.grabbed || body.mode !== 'sit' || body.pull) return false;
  st.hopCd = Math.max(0, (st.hopCd ?? 0) - dt);
  st.dustCd = Math.max(0, (st.dustCd ?? 0) - dt);

  const cd = who === 'main' ? ball.cdMain : ball.cdBuddy;
  const dx = ball.x - body.F.x, adx = Math.abs(dx), up = body.floor - ball.y;
  const dual = partnerX !== undefined;
  const mid = W * .5;
  // 双宠时固定分工：主宠守右半场，搭档守左半场，中间留足缓冲区绝不叠在一起
  const minCourt = dual ? (who === 'main' ? mid + 70 * size : 80) : 70;
  const maxCourt = dual ? (who === 'main' ? W - 80 : mid - 70 * size) : W - 70;
  const readyX = who === 'main' ? W * .76 : W * .24;

  // 撞球 / 凌空顶球判定（双宠时只在轮到自己或球已进自己半场时触球；垂直方向覆盖脚底到头顶，贴墙滚球也能踢到）
  const myTurn = !dual || (who === 'main' ? ball.x >= mid - 25 : ball.x <= mid + 25) ||
    (ball.lastTouch !== who && (who === 'main' ? ball.vx > 60 : ball.vx < -60));
  const contactY = clamp(ball.y, body.F.y - body.dim.sitH * .82, body.F.y - ball.r);
  if (cd <= 0 && myTurn && Math.hypot(ball.x - body.F.x, ball.y - contactY) < ball.r + 44 * size) {
    const isAir = !body.planted || up > body.dim.sitH * .65;
    const res = ball.kickBy(who, body.F.x, partnerX, W, isAir);
    if (body.planted) body.qv -= 3.2;
    fx.pow(ball.x, ball.y, res.isPass ? 10 : 7, res.isPass ? 'star' : 'spark', res.isPass ? 150 : 115);
    fx.dust(body.F.x, body.floor, 4);
    onKick?.(res);
    return true;
  }

  if (!body.planted) {
    body.F.vx += clamp(dx * 2.2, -320, 320) * dt;
    return true;
  }

  // 双宠时：刚传完球或球还在对面半场 → 优雅回撤到自己半场待机位准备接球
  const ballOnOtherSide = dual && (who === 'main' ? ball.x < mid - 30 && ball.vx <= 80 : ball.x > mid + 30 && ball.vx >= -80);
  const justPassed = dual && ball.lastTouch === who && (who === 'main' ? ball.vx < -40 : ball.vx > 40);
  if (ballOnOtherSide || justPassed) {
    const rdx = readyX - body.F.x;
    const wantV = Math.abs(rdx) < 28 ? 0 : clamp(rdx * 3.2, -460, 460);
    body.F.vx += (wantV - body.F.vx) * (1 - Math.exp(-6.5 * dt));
    return true;
  }

  // 球从头顶落下来时起跳头球！
  if (cd <= 0 && myTurn && adx < 120 * size && up > body.dim.sitH * .7 && up < body.dim.sitH * 2.6 && ball.vy > -120 && st.hopCd <= 0) {
    const h = clamp(up, body.dim.sitH * .85, 220);
    body.F.vy = -clamp(Math.sqrt(2 * 2600 * h), 540, 820);
    body.F.vx = clamp(dx * 3.4, -400, 400);
    body.F.y -= 1; body.qv += 3.2;
    body.events.push('hop');
    st.hopCd = .44;
    return true;
  }

  // 预判落点在自己半场内迎球（若球停死在中线附近或贴在左右墙边，允许越过常规边距去救球）
  const stuckMid = dual && Math.abs(ball.vx) < 25 && Math.abs(ball.x - mid) < 90 * size &&
    Math.abs(ball.x - body.F.x) <= Math.abs(ball.x - partnerX);
  const stuckEdge = myTurn && Math.abs(ball.vx) < 60 && (ball.x < minCourt + 28 * size || ball.x > maxCourt - 28 * size);
  const rawLead = ball.x + ball.vx * .26;
  const lead = stuckMid ? clamp(ball.x, 70, W - 70) : stuckEdge ? clamp(ball.x, 42, W - 42) : clamp(rawLead, minCourt, maxCourt);
  const ldx = lead - body.F.x;
  const maxV = 680 * speed;
  const dead = (stuckEdge || stuckMid) ? 10 * size : 22 * size;
  const wantV = Math.abs(ldx) < dead ? 0 : clamp(ldx * 4.5 * speed, -maxV, maxV);
  body.F.vx += (wantV - body.F.vx) * (1 - Math.exp(-7.5 * dt));
  if (Math.abs(body.F.vx) > 250 && st.dustCd <= 0) {
    fx.dust(body.F.x - Math.sign(body.F.vx) * 18 * size, body.floor, 2);
    st.dustCd = .2;
  }
  return true;
}
