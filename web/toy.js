// 逗猫棒（单摆）与抛零食小游戏（抛物线弹跳 + 可抓甩）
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

// 抛出去的零食：复用 toy_fish 贴图的玩偶主体（裁掉绳子），支持落地弹跳、撞墙回弹、鼠标抓起来再甩
export class Snack {
  constructor(cfg, s) {
    this.cfg = cfg; this.s = s * .76;
    this.r = Math.max(22, (cfg.foot - cfg.ring) * this.s * .45);
    this.on = false; this.held = false;
    this.x = this.y = this.vx = this.vy = this.rot = this.vr = 0;
    this.sq = 1; this.sqv = 0; this.bounces = 0; this.age = 0; this.sparkT = 0;
    this.trail = [];
  }
  launch(x, y, vx, vy) {
    this.on = true; this.held = false; this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.rot = 0; this.vr = clamp(vx * .011, -11, 11) || 5;
    this.sq = 1.2; this.sqv = 0; this.bounces = 0; this.age = 0; this.sparkT = 0; this.trail = [];
  }
  clear() { this.on = this.held = false; this.trail = []; }
  hitBox() { const r = this.r * 1.25; return [this.x - r, this.y - r, r * 2, r * 2]; }
  hit(x, y) { return this.on && Math.hypot(x - this.x, y - this.y) <= this.r * 1.3; }
  grab(x, y, now) {
    this.held = true; this.x = x; this.y = y; this.vx = this.vy = 0; this.vr = 0; this.sq = 1.12; this.age = 0;
    this.trail = [[x, y, now]];
  }
  drag(x, y, now) {
    if (!this.held) return;
    this.x = x; this.y = y; this.age = 0;
    this.trail.push([x, y, now]);
    while (this.trail.length > 6 && now - this.trail[0][2] > .11) this.trail.shift();
  }
  release(now) {
    if (!this.held) return;
    this.held = false; this.bounces = 0; this.age = 0;
    const first = this.trail[0], last = this.trail[this.trail.length - 1];
    const dt = first && last ? Math.max(.025, last[2] - first[2]) : .05;
    if (first && last && now - last[2] < .14) {
      this.vx = clamp((last[0] - first[0]) / dt, -1500, 1500);
      this.vy = clamp((last[1] - first[1]) / dt, -1400, 900);
    } else { this.vx = 0; this.vy = -220; }
    this.vr = clamp(this.vx * .012, -13, 13);
    this.trail = [];
  }
  // 返回事件数组（'bounce' | 'spark' | 'expire'）
  step(dt, W, floor) {
    const ev = [];
    if (!this.on) return ev;
    this.sqv += (-(this.sq - 1) * 260 - this.sqv * 14) * dt;
    this.sq = clamp(this.sq + this.sqv * dt, .68, 1.35);
    if (this.held) return ev;
    this.age += dt;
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
