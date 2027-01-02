// 桌面零食雨接接乐：上方鼠标点投 / 连发 / 自动天降零食雨 + 黄金星光零食 + 恶作剧红辣椒 + 宠物下接与双宠抢接 AI
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const INK = '#2b2155', S = 128, COL = 2;
const CELLS = ['cloud', 'gold', 'pepper', 'dot'];
const RAIN_G = 540;

const ink = (g, p, fill, w = 12) => {
  g.lineJoin = g.lineCap = 'round';
  g.lineWidth = w; g.strokeStyle = INK; g.stroke(p);
  g.fillStyle = fill; g.fill(p);
};

// 2x2 手绘贴图集（与 fx.js / ballCanvas 同一套深紫粗描边手绘风）：云朵投食器、黄金星光零食、恶作剧辣椒、瞄准圆点
export function rainCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = S * COL;
  const g = c.getContext('2d');
  const drawCell = (idx, fn) => {
    g.save();
    g.translate((idx % COL + .5) * S, (Math.floor(idx / COL) + .5) * S);
    fn(g);
    g.restore();
  };

  // 0: 可爱投食云朵
  drawCell(0, ctx => {
    const p = new Path2D();
    p.moveTo(-40, 22);
    p.bezierCurveTo(-58, 22, -58, -8, -36, -12);
    p.bezierCurveTo(-36, -38, -2, -44, 10, -24);
    p.bezierCurveTo(28, -36, 52, -20, 46, -2);
    p.bezierCurveTo(60, 2, 56, 22, 38, 22);
    p.closePath();
    ink(ctx, p, '#fff9fe', 11);
    // 软萌淡紫阴影 + 小腮红 + 弯弯笑眼
    ctx.fillStyle = 'rgba(196,178,255,.32)';
    ctx.beginPath(); ctx.ellipse(0, 14, 34, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,142,188,.55)';
    ctx.beginPath(); ctx.ellipse(-20, 4, 7, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(20, 4, 7, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-11, -3, 5, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(11, -3, 5, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 2, 4.5, .15 * Math.PI, .85 * Math.PI); ctx.stroke();
  });

  // 1: 黄金星光零食（璀璨光晕 + 奶油金大星星曲奇）
  drawCell(1, ctx => {
    const rad = ctx.createRadialGradient(0, 0, 8, 0, 0, 58);
    rad.addColorStop(0, 'rgba(255,244,170,.95)');
    rad.addColorStop(.55, 'rgba(255,204,64,.48)');
    rad.addColorStop(1, 'rgba(255,190,40,0)');
    ctx.fillStyle = rad; ctx.beginPath(); ctx.arc(0, 0, 58, 0, Math.PI * 2); ctx.fill();
    const star = new Path2D();
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 22 : 42;
      star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    star.closePath();
    ink(ctx, star, '#ffd94a', 11);
    ctx.fillStyle = '#fff9d6';
    ctx.beginPath(); ctx.ellipse(-10, -12, 9, 5.5, -.6, 0, Math.PI * 2); ctx.fill();
  });

  // 2: 恶作剧红辣椒（给宠物紧急躲避或吃辣炸毛的搞笑彩蛋）
  drawCell(2, ctx => {
    const body = new Path2D('M-6 -26 C20 -26 42 -2 34 26 C26 48 -8 52 -32 34 C-44 24 -40 12 -24 14 C-6 16 6 2 0 -16 C-2 -22 -10 -26 -6 -26 Z');
    ink(ctx, body, '#ff4757', 11);
    const stem = new Path2D('M-8 -26 C-12 -40 -2 -48 8 -46 C4 -38 2 -32 4 -24 Z');
    ink(ctx, stem, '#4cd137', 9);
    ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.beginPath(); ctx.ellipse(14, 6, 6, 13, .35, 0, Math.PI * 2); ctx.fill();
  });

  // 3: 柔和垂直落点小圆珠
  drawCell(3, ctx => {
    const rad = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
    rad.addColorStop(0, 'rgba(255,255,255,.98)');
    rad.addColorStop(.55, 'rgba(182,166,255,.92)');
    rad.addColorStop(.8, 'rgba(116,102,226,.55)');
    rad.addColorStop(1, 'rgba(116,102,226,0)');
    ctx.fillStyle = rad; ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.fill();
  });

  return c;
}

function cellQuad(name, x, y, r, rot = 0, sq = 1) {
  const i = CELLS.indexOf(name), e = 1 / S;
  const u0 = (i % COL + e) / COL, v0 = (Math.floor(i / COL) + e) / COL, d = (1 - 2 * e) / COL;
  const c = Math.cos(rot), s = Math.sin(rot), sy = r * sq, sx = r / Math.sqrt(sq);
  const P = (a, b) => [x + a * sx * c - b * sy * s, y + a * sx * s + b * sy * c, u0 + (a + 1) / 2 * d, v0 + (b + 1) / 2 * d];
  return [[P(-1, -1), P(1, -1)], [P(-1, 1), P(1, 1)]];
}

function toyQuad(cfg, x, y, scale, rot = 0, sq = 1) {
  const c = Math.cos(rot), n = Math.sin(rot);
  const v0 = cfg.ring, v1 = cfg.foot, cy = (v0 + v1) * .5, sy = sq, sx = 1 / Math.sqrt(sq);
  const P = (u, v) => {
    const X = (u * cfg.w - cfg.cx) * scale * sx, Y = (v - cy) * scale * sy;
    return [x + X * c - Y * n, y + X * n + Y * c, u, v / cfg.h];
  };
  return [[P(0, v0), P(1, v0)], [P(0, v1), P(1, v1)]];
}

export class SnackRain {
  constructor(size = 1) {
    this.size = size;
    this.on = false;
    this.autoRain = false;
    this.items = [];
    this.nextId = 1;
    this.score = 0;
    this.streak = 0;
    this.caught = 0;
    this.missed = 0;
    this.mainScore = 0;
    this.buddyScore = 0;
    this.autoT = .6;
    this.holdT = 0;
    this.holding = false;
    this.still = 0;
    this.cloudX = -999;
    this.cloudY = 92;
    this.prevMx = -999;
    this.mouseVx = 0;
    this.t = 0;
    this._skyRects = null;
    this._activeSkyH = 0;
  }

  setSize(size) { this.size = size; }

  skyHeight(H) { return Math.min(280, Math.max(175, Math.round(H * .34))); }

  activeSkyHeight(H) { return this._activeSkyH > 0 ? this._activeSkyH : this.skyHeight(H); }

  // 估算现有命中框在 Windows HitLayout.Clip 下占用的像素面积（含 2px 偶数对齐与 DPI 取整余量）
  static usedArea(existingRects, W, H) {
    let area = 0;
    for (const r of existingRects || []) {
      const l = Math.max(0, Math.floor(r[0]) - 2), t = Math.max(0, Math.floor(r[1]) - 2);
      const ri = Math.min(W, Math.ceil(r[0] + r[2]) + 2), b = Math.min(H, Math.ceil(r[1] + r[3]) + 2);
      if (ri > l && b > t) area += (ri - l) * (b - t);
    }
    return area;
  }

  hudRect(W, H, hudEl) {
    const b = hudEl?.getBoundingClientRect?.();
    if (b && b.width > 12 && b.height > 12) {
      const x = Math.max(0, Math.floor(b.left - 4));
      const y = Math.max(0, Math.floor(b.top - 4));
      return [x, y, Math.min(W - x, Math.ceil(b.width + 8)), Math.min(H - y, Math.ceil(b.height + 8))];
    }
    const w = Math.min(W, 440);
    return [Math.max(0, Math.floor((W - w) / 2)), 8, w, Math.min(H - 8, 52)];
  }

  // 在 Windows 半屏总命中面积上限（HitLayout.Clip）内，为宠物框预留面积后安全切出天空投食区与 HUD 按钮区
  hitRects(W, H, existingRects = [], hudEl = null) {
    const desired = this.skyHeight(H);
    const used = SnackRain.usedArea(existingRects, W, H);
    const budget = Math.floor(W * H * .46) - used;
    const maxFullH = W > 0 ? Math.floor(Math.max(0, budget) / W / 2) * 2 : 0;
    const hud = this.hudRect(W, H, hudEl);
    const hudBottom = hud[1] + hud[3];
    if (maxFullH >= Math.max(68, hudBottom + 10)) {
      const h = Math.min(desired, maxFullH);
      this._activeSkyH = h;
      this._skyRects = [[0, 0, W, h]];
      return { rects: this._skyRects, splitHud: false };
    }
    // 极小工作区或大比例双宠：先保证 HUD 按钮框不穿透，剩余预算再给居中投食带
    const out = [hud];
    const hudArea = SnackRain.usedArea([hud], W, H);
    const rem = budget - hudArea;
    const dropY = Math.min(H - 20, hudBottom + 2);
    const dropH = Math.min(Math.max(36, desired - dropY), Math.max(0, H - dropY - 20));
    const dropW = dropH > 0 ? Math.min(W, Math.floor(Math.max(0, rem) / dropH / 2) * 2) : 0;
    if (dropW >= 160 && dropH >= 36) {
      const dx = Math.max(0, Math.floor((W - dropW) / 2 / 2) * 2);
      out.push([dx, dropY, dropW, dropH]);
      this._activeSkyH = dropY + dropH;
    } else {
      this._activeSkyH = hudBottom;
    }
    this._skyRects = out;
    return { rects: out, splitHud: true };
  }

  skyRect(W, H, existingRects = [], hudEl = null) {
    return this.hitRects(W, H, existingRects, hudEl).rects[0];
  }

  inSky(x, y, W, H) {
    if (!this.on) return false;
    if (this._skyRects?.length) {
      return this._skyRects.some(r => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]);
    }
    return x >= 0 && x <= W && y >= 0 && y <= this.skyHeight(H);
  }

  start(W, mx, my) {
    this.on = true;
    this.autoRain = false;
    this.items = [];
    this.score = 0;
    this.streak = 0;
    this.caught = 0;
    this.missed = 0;
    this.mainScore = 0;
    this.buddyScore = 0;
    this.autoT = .7;
    this.holdT = 0;
    this.holding = false;
    this.still = 0;
    this._skyRects = null;
    this._activeSkyH = 0;
    this.cloudX = mx > 0 && mx < W ? mx : W * .5;
    this.cloudY = clamp(my > 40 && my < 240 ? my : 96, 66, 220);
    this.prevMx = this.cloudX;
    this.mouseVx = 0;
  }

  stop() {
    this.on = false;
    this.autoRain = false;
    this.holding = false;
    this.items = [];
    this._skyRects = null;
    this._activeSkyH = 0;
  }

  toggleAuto() {
    this.autoRain = !this.autoRain;
    this.autoT = .25;
    this.still = 0;
    return this.autoRain;
  }

  movePointer(x, y, dt, W, H) {
    if (!this.on) return;
    if (this.prevMx > -500 && dt > .001) {
      const rawVx = (x - this.prevMx) / Math.max(dt, .012);
      this.mouseVx += (clamp(rawVx, -1100, 1100) - this.mouseVx) * .35;
    }
    this.prevMx = x;
    if (Math.hypot(x - this.cloudX, y - this.cloudY) > 1.5) this.still = 0;
    this.cloudX = clamp(x, 42, W - 42);
    this.cloudY = clamp(y, 58, Math.max(66, this.activeSkyHeight(H) - 18));
  }

  drop(x, y, { kind = null, vx = null, W = 1280 } = {}) {
    if (!this.on || this.items.length >= 22) return null;
    this.still = 0;
    const k = kind || (Math.random() < .18 ? 'gold' : 'snack');
    const r = (k === 'gold' ? 25 : k === 'pepper' ? 23 : 22) * this.size;
    const initVx = vx !== null ? vx : clamp(this.mouseVx * .26 + (Math.random() - .5) * 45, -340, 340);
    const item = {
      id: this.nextId++,
      kind: k, // 'snack' | 'gold' | 'pepper'
      x: clamp(x, r + 24, W - r - 24),
      y: Math.max(44, y),
      vx: initVx,
      vy: k === 'gold' ? 115 : k === 'pepper' ? 95 : 65,
      g: k === 'gold' ? RAIN_G * 1.18 : k === 'pepper' ? RAIN_G * 1.05 : RAIN_G,
      maxVy: k === 'gold' ? 560 : 470,
      rot: (Math.random() - .5) * .4,
      vr: clamp(initVx * .012 + (Math.random() < .5 ? -2.4 : 2.4), -8, 8),
      r,
      sq: 1.24,
      age: 0,
      sparkT: 0,
      alive: true,
    };
    this.items.push(item);
    return item;
  }

  // 返回事件列表：{ type: 'spark' | 'miss' | 'pepper_land', item }
  step(dt, W, H, floor) {
    const ev = [];
    if (!this.on) return ev;
    this.t += dt;
    this.mouseVx *= Math.exp(-9 * dt);
    if (!this.autoRain && !this.holding && this.items.length === 0) this.still += dt;
    else this.still = 0;

    if (this.holding) {
      this.holdT -= dt;
      if (this.holdT <= 0) {
        this.holdT = .26;
        const dropped = this.drop(this.cloudX, this.cloudY + 18 * this.size, { W });
        if (dropped) ev.push({ type: 'drop', item: dropped });
      }
    }

    if (this.autoRain) {
      this.autoT -= dt;
      if (this.autoT <= 0) {
        this.autoT = Math.max(.72, 1.22 - Math.min(.42, this.streak * .025)) + Math.random() * .32;
        const rx = 90 + Math.random() * Math.max(120, W - 180);
        const r = Math.random();
        const kind = r < .12 ? 'pepper' : r < .30 ? 'gold' : 'snack';
        const dropped = this.drop(rx, 54, { kind, vx: (Math.random() - .5) * 90, W });
        if (dropped) ev.push({ type: 'drop', item: dropped });
      }
    }

    const lowY = floor - 14 * this.size;
    for (const it of this.items) {
      if (!it.alive) continue;
      it.age += dt;
      it.sq += (1 - it.sq) * (1 - Math.exp(-12 * dt));
      it.vy = Math.min(it.maxVy, it.vy + it.g * dt);
      it.vx *= Math.exp(-.55 * dt);
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      it.rot += it.vr * dt;
      const minX = it.r + 18, maxX = W - it.r - 18;
      if (it.x < minX) { it.x = minX; it.vx = Math.abs(it.vx) * .65; it.vr = -it.vr; }
      else if (it.x > maxX) { it.x = maxX; it.vx = -Math.abs(it.vx) * .65; it.vr = -it.vr; }
      if (it.kind === 'gold' && (it.sparkT -= dt) <= 0) {
        it.sparkT = .09;
        ev.push({ type: 'spark', item: it });
      }
      if (it.y >= lowY) {
        it.alive = false;
        if (it.kind === 'pepper') {
          ev.push({ type: 'pepper_land', item: it });
        } else {
          this.missed++;
          const hadStreak = this.streak;
          this.streak = 0;
          ev.push({ type: 'miss', item: it, hadStreak });
        }
      }
    }
    this.items = this.items.filter(it => it.alive);
    return ev;
  }

  // 记录接住结果并计算得分与连击
  catchItem(item, who) {
    if (!item.alive) return null;
    item.alive = false;
    if (item.kind === 'pepper') {
      this.streak = 0;
      const isBuddy = who === 'buddy';
      const cur = isBuddy ? this.buddyScore : this.mainScore;
      const penalty = Math.min(cur, 15);
      if (isBuddy) this.buddyScore -= penalty;
      else this.mainScore -= penalty;
      this.score = this.mainScore + this.buddyScore;
      return { kind: 'pepper', pts: -penalty, score: this.score, streak: 0, who, x: item.x, y: item.y };
    }
    this.caught++;
    this.streak++;
    const base = item.kind === 'gold' ? 30 : 10;
    const bonus = Math.min(20, Math.floor((this.streak - 1) / 3) * 5);
    const pts = base + bonus;
    this.score += pts;
    if (who === 'buddy') this.buddyScore += pts;
    else this.mainScore += pts;
    return { kind: item.kind, pts, score: this.score, streak: this.streak, who, x: item.x, y: item.y };
  }

  // 生成渲染队列：返回 { snacks: [quad], atlas: [[quad, alpha]], shadows: [quad], boxes: [quad] }
  drawData(toyCfg, toyScale, W, H, floor, showCloud) {
    const snacks = [], atlas = [], shadows = [], boxes = [];
    if (!this.on) return { snacks, atlas, shadows, boxes };

    // 上方投食云 + 垂直落点虚线（光标在上方投食区时高亮）
    if (showCloud && this.cloudX > 0 && this.cloudX < W) {
      const bob = Math.sin(this.t * 4.2) * 3.5;
      const cx = this.cloudX, cy = this.cloudY + bob;
      const cr = 34 * this.size;
      const cq = cellQuad('cloud', cx, cy - 8 * this.size, cr, Math.sin(this.t * 2.5) * .05, 1);
      atlas.push([cq, .94]); boxes.push(cq);
      // 垂直落点虚线圆珠（从云底到地面）
      const startY = cy + 28 * this.size, span = Math.max(40, floor - startY - 12);
      const count = Math.min(12, Math.max(4, Math.floor(span / 58)));
      for (let i = 0; i < count; i++) {
        const k = (i + ((this.t * 1.4) % 1)) / count;
        const dy = startY + k * span;
        const dq = cellQuad('dot', cx, dy, (5.5 - k * 1.8) * this.size, 0, 1);
        atlas.push([dq, .62 * (1 - k * .55)]); boxes.push(dq);
      }
    }

    const sScale = toyScale * .62;
    for (const it of this.items) {
      if (!it.alive) continue;
      // 地面投影（越接近地面越清晰）
      const lift = Math.max(0, floor - it.y - it.r);
      const sw = it.r * 2.0 * (1 - Math.min(.72, lift / 700)), sh = sw * .22;
      const sq = [[[it.x - sw / 2, floor - 1 - sh / 2, 0, 0], [it.x + sw / 2, floor - 1 - sh / 2, 1, 0]], [[it.x - sw / 2, floor - 1 + sh / 2, 0, 1], [it.x + sw / 2, floor - 1 + sh / 2, 1, 1]]];
      shadows.push(sq); boxes.push(sq);

      if (it.kind === 'snack') {
        const q = toyQuad(toyCfg, it.x, it.y, sScale, it.rot, it.sq);
        snacks.push(q); boxes.push(q);
      } else {
        const q = cellQuad(it.kind, it.x, it.y, it.r * 1.25, it.rot, it.sq);
        atlas.push([q, 1]); boxes.push(q);
      }
    }
    return { snacks, atlas, shadows, boxes };
  }
}

// 预估下落物到达接取高度的剩余秒数与预计落点 X
function predictLanding(it, catchY, W) {
  const dy = Math.max(0, catchY - it.y);
  const avgVy = Math.max(140, Math.min(it.maxVy, it.vy + it.g * .35));
  const t = dy / avgVy;
  const px = clamp(it.x + it.vx * Math.min(t, .75) * .85, 55, W - 55);
  return { t, px };
}

// 宠物接零食雨 AI：锁最急/最香目标冲刺、急刹扬尘、起跳空接、主动闪避红辣椒，支持双宠分目标协调
export function chaseRain(dt, body, fx, size, rain, st, { who = 'main', W, speed = 1, claimedId = null, onCatch, onSkid, onDodge } = {}) {
  if (!rain.on || body.mode !== 'sit' || body.pull) return null;
  st.hopCd = Math.max(0, (st.hopCd ?? 0) - dt);
  st.dustCd = Math.max(0, (st.dustCd ?? 0) - dt);
  st.skidCd = Math.max(0, (st.skidCd ?? 0) - dt);
  st.dodgeCd = Math.max(0, (st.dodgeCd ?? 0) - dt);

  const mouthY = body.F.y - body.dim.sitH * .58;
  const catchR = (body.planted ? 64 : 80) * size;

  // 1. 优先判定是否已经碰到任何下落物（包含误触红辣椒）
  for (const it of rain.items) {
    if (!it.alive) continue;
    const hitR = it.kind === 'pepper' ? 44 * size : catchR + it.r * .45;
    if (Math.hypot(it.x - body.F.x, it.y - mouthY) < hitR) {
      const res = rain.catchItem(it, who);
      if (res) {
        onCatch?.(res);
        return null;
      }
    }
  }

  // 2. 发现头顶逼近的红辣椒 → 紧急侧身躲避！
  let danger = null;
  for (const it of rain.items) {
    if (!it.alive || it.kind !== 'pepper') continue;
    const { t, px } = predictLanding(it, mouthY, W);
    if (t < .95 && Math.abs(px - body.F.x) < 76 * size) {
      danger = { it, px }; break;
    }
  }
  if (danger && body.planted) {
    const dir = body.F.x <= danger.px ? -1 : 1;
    const safeDir = (body.F.x < 120 ? 1 : body.F.x > W - 120 ? -1 : dir);
    const dodgeV = safeDir * 720 * speed;
    body.F.vx += (dodgeV - body.F.vx) * (1 - Math.exp(-12 * dt));
    if (st.dodgeCd <= 0) {
      st.dodgeCd = 1.2;
      fx.mark('bang', 46, -4, .7, 17);
      fx.dust(body.F.x, body.floor, 4);
      onDodge?.();
    }
    return null;
  }

  // 3. 从所有美味零食中挑选最佳目标（黄金加分优先，双宠时尽量错开目标）
  const foods = rain.items.filter(it => it.alive && it.kind !== 'pepper');
  if (!foods.length) {
    // 没零食下落时轻轻跟着上方云朵待命，随时准备冲刺！
    if (body.planted && rain.cloudX > 0 && rain.cloudX < W) {
      const waitX = who === 'buddy'
        ? clamp(rain.cloudX + (body.F.x < rain.cloudX ? -120 : 120) * size, 80, W - 80)
        : clamp(rain.cloudX, 80, W - 80);
      const dx = waitX - body.F.x;
      const wantV = Math.abs(dx) < 34 * size ? 0 : clamp(dx * 2.8, -380, 380);
      body.F.vx += (wantV - body.F.vx) * (1 - Math.exp(-6 * dt));
    }
    return null;
  }

  let best = null, bestScore = 1e9;
  for (const it of foods) {
    const { t, px } = predictLanding(it, mouthY, W);
    const dist = Math.abs(px - body.F.x);
    const travelT = dist / (860 * speed);
    // 优先追“来得及且最快落地”的；黄金零食享受 -0.35s 优先级加权；若另一只已锁定且还有别的美食则主动错开
    const unreachPenalty = travelT > t + .28 ? 3.5 : 0;
    const goldBonus = it.kind === 'gold' ? -.36 : 0;
    const dupPenalty = (claimedId && it.id === claimedId && foods.length > 1) ? 1.8 : 0;
    const cost = t + travelT * .45 + unreachPenalty + goldBonus + dupPenalty;
    if (cost < bestScore) { bestScore = cost; best = { it, t, px }; }
  }
  if (!best) return null;

  const { it, px } = best;
  const dx = px - body.F.x, adx = Math.abs(dx), up = body.floor - it.y;
  const maxV = 960 * speed;

  if (!body.planted) {
    body.F.vx += clamp((it.x - body.F.x) * 2.8, -420, 420) * dt;
    return it.id;
  }

  // 4. 纵身起跳空接：当零食即将落到头顶上方合适高度时跳起一口叼住！
  if (adx < 105 * size && up > body.dim.sitH * .76 && up < body.dim.sitH * 2.35 && it.vy > 60 && st.hopCd <= 0) {
    const h = clamp(up, body.dim.sitH * .85, 225);
    body.F.vy = -clamp(Math.sqrt(2 * 2600 * h), 520, 820);
    body.F.vx = clamp((it.x - body.F.x) * 3.4, -440, 440);
    body.F.y -= 1; body.qv += 3.4;
    body.events.push('hop');
    fx.dust(body.F.x, body.floor, 4);
    st.hopCd = .42;
    return it.id;
  }

  // 5. 全力冲刺 + 急刹滑铲扬尘
  const dir = Math.sign(dx);
  if (dir && Math.sign(body.F.vx) === -dir && Math.abs(body.F.vx) > 240 && st.skidCd <= 0) {
    fx.dust(body.F.x, body.floor, 5);
    body.qv -= 2.2;
    st.skidCd = .25;
    onSkid?.();
  }
  const wantV = adx < 16 * size ? 0 : clamp(dx * (6.2 * speed), -maxV, maxV);
  const accel = (dir && Math.sign(body.F.vx) === -dir) ? 14 : 9.5;
  body.F.vx += (wantV - body.F.vx) * (1 - Math.exp(-accel * dt));
  if (Math.abs(body.F.vx) > 290 && st.dustCd <= 0) {
    fx.dust(body.F.x - Math.sign(body.F.vx) * 20 * size, body.floor, 2);
    body.qv += (Math.random() < .5 ? 1.2 : -1.0);
    st.dustCd = .16 + Math.random() * .06;
  }
  return it.id;
}
