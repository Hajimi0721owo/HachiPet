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
export function chaseLaser(dt, body, fx, size, laser, st, { speed = 1, onSkid, onPounce, onPawHit, onEmptyPaw } = {}) {
  if (!laser.on || body.mode !== 'sit' || body.pull) return false;
  st.pounceCd = Math.max(0, (st.pounceCd ?? 0) - dt);
  st.dustCd = Math.max(0, (st.dustCd ?? 0) - dt);
  st.skidCd = Math.max(0, (st.skidCd ?? 0) - dt);
  st.pawT = st.pawT ?? 0;
  st.emptyCd = Math.max(0, (st.emptyCd ?? 0) - dt);

  const dx = laser.x - body.F.x, up = body.floor - laser.y, adx = Math.abs(dx);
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
