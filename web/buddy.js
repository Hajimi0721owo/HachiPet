// 双宠同屏搭档：独立物理、立绘、表情、小动作、语音与主宠互动（抢零食 / 追玩具 / 串门贴贴）
import { Body } from './body.js';
import { Doll, dollMesh } from './doll.js';
import { Fx } from './fx.js';
import { noodleMesh, sitRows, shadowRows, zRows } from './draw.js';
import { loadPics, dropSkin, voiceLine } from './skins.js';
import { SKITS, Skit } from './skits.js';
import { openDance } from './dance.js';
import { sound } from './sound.js';
import { ui } from './ui.js';
import { chaseLaser, chaseBall } from './toy.js';
import { chaseRain } from './rain.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const inside = (x, y, r) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3];
const pick = l => l[Math.random() * l.length | 0];

const buddyUi = { bubble: (big, small, secs) => ui.bubble2(big, small, secs) };

export class Buddy {
  constructor(gl, cfg, size, W, H, mainX, silent = false) {
    this.gl = gl; this.cfg = cfg; this.size = size; this.W = W; this.H = H;
    this.doll = new Doll(); this.fx = new Fx(); this.fx.k = size;
    this.time = 0; this.happy = 1.6; this.blink = 2 + Math.random() * 3;
    this.hug = 0; this.asleep = false; this.press = null;
    this.skit = null; this.loading = false; this.lastAct = '';
    this.eatAt = 0; this.eatPending = false;
    this.snackHopT = 0; this.toyHopT = 0; this.laserSt = {}; this.ballSt = {}; this.rainSt = {};
    this.spicyT = 0; this.spicyHopCd = 0; this.spicyFxCd = 0;
    this.laserPounceT = 0; this.laserConfuseT = 0; this.laserOnNow = false; this.laserX = 0;
    this.ballKickT = 0; this.ballCheerT = 0; this.ballKickDir = 1; this.ballOnNow = false; this.ballX = 0;
    this.rideLook = null; this.rideRock = null; this.rideNoShadow = false;
    this.wanderT = 7 + Math.random() * 7; this.socialT = 14 + Math.random() * 10;
    this.touchT = 6; this.loveT = 0; this.hops = 0; this.dead = false;
    this.buildBody(size, W, H, mainX);
    sound.preload(cfg.meta?.voiceDir, cfg.meta?.voiceExtra);
    if (!silent) {
      // 登场小跳 + 气泡问候
      this.body.F.vy = -340; this.body.F.y = this.body.floor - 16; this.body.qv = 2.6;
      this.fx.hearts(3); this.fx.dust(this.body.F.x, this.body.floor, 6);
      const [vBig, vSmall] = voiceLine(cfg.meta, 'visit_a');
      ui.bubble2(vBig, vSmall, 3.2);
      this.say('visit_a', { fallback: 'wake_a', gap: 2, force: true });
    }
  }

  get self() { return this.cfg.meta?.self || '本喵'; }
  get name() { return this.cfg.meta?.name || this.cfg.skin; }
  get dragging() { return !!this.press; }
  get calm() {
    const b = this.body;
    return b.mode === 'sit' && !b.pull && b.planted && !b.wobbly && Math.abs(b.qv) < .05 &&
      !this.skit && !this.eatPending && !this.fx.lively && this.happy <= 0 && this.hug <= 0 && this.spicyT <= 0 && this.laserPounceT <= 0 && this.laserConfuseT <= 0 && this.ballKickT <= 0 && this.ballCheerT <= 0;
  }

  buildBody(size, W, H, mainX) {
    const old = this.body, n = this.cfg.noodle, s = this.cfg.sit;
    this.size = size; this.W = W; this.H = H;
    this.sS = 150 * size / (s.foot - s.top);
    this.sN = this.sS * this.cfg.headRatio;
    this.body = new Body({
      nat: (n.foot - n.pit) * this.sN,
      sitH: (s.foot - s.top) * this.sS,
      half: n.bodyW * this.sN / 2,
      head: (this.cfg.doll ? n.pit - n.top : n.pit) * this.sN,
      side: this.cfg.doll ? this.cfg.side * this.sS + 6 : n.headW * this.sN * .62,
      crown: this.cfg.doll ? 0 : (this.cfg.hang.pit - this.cfg.hang.top) * this.sN,
      doll: !!this.cfg.doll,
    });
    this.fx.k = size;
    if (old) {
      this.body.F.x = clamp(old.F.x / (old.w || W) * W, 80, W - 80);
    } else {
      const side = mainX > W / 2 ? -1 : 1;
      this.body.F.x = clamp(mainX + side * 190 * size, 95, W - 95);
    }
    this.body.setWorld(W, H - 6);
    this.press = null; this.eatAt = 0; this.eatPending = false;
  }

  homeBeside(mainX) {
    if (this.body.mode !== 'sit') return;
    this.endSkit();
    this.body.halt();
    const side = mainX > this.W / 2 ? -1 : 1;
    this.body.F.x = clamp(mainX + side * 155 * this.size, 90, this.W - 90);
    this.body.F.y = this.H - 6;
  }

  say(names, opts = {}) {
    if (this.dead || this.cfg.meta?.voice === false) return false;
    return sound.sayFrom(this.cfg.meta?.voiceDir || 'voice', this.cfg.meta?.voiceExtra || [], names, { ...opts, owner: this });
  }

  ratio() { return this.body.size / this.body.dim.nat; }
  paw() { return (this.cfg.reach.pit - this.cfg.reach.top) * this.sN; }
  poseCfg(l = this.look()) { return this.cfg.poses?.[l] ?? (this.skit?.on ? this.skit.cfg : l === 'sit_sleep' ? this.cfg.sleep : this.cfg.sit); }
  headTop() {
    const c = this.poseCfg();
    return this.body.mode === 'sit' ? this.body.F.y - (c.foot - c.top) * this.sS * this.body.q : this.body.H.y - this.body.dim.head;
  }
  spot(n, [u, v]) {
    const c = this.cfg.poses?.[n] ?? (this.skit?.on ? this.skit.cfg : this.cfg.sit);
    return [this.body.F.x + (u - c.cx) * this.sS, this.body.F.y - (c.foot - v) * this.sS * this.body.q];
  }
  headBox() {
    const hw = this.cfg.noodle.headW * this.sN, h = this.body.dim.head;
    return [this.body.H.x - hw / 2, this.body.H.y - h, hw, h * 1.2];
  }
  rects() {
    const b = this.body, c = this.cfg;
    if (this.skit?.on && this.skit.hits) return this.skit.hits(b, this.sS);
    if (this.rideLook && b.mode === 'sit' && c.tex[this.rideLook]) return this.rideLook;
    if (b.mode === 'sit') {
      const sc = this.asleep ? c.sleep : c.sit, h = (sc.foot - sc.top) * this.sS * b.q, w = sc.bodyW * this.sS;
      return [[b.F.x - w / 2 + b.shear * h * .4, b.F.y - h, w, h]];
    }
    const bw = c.noodle.bodyW * this.sN, out = [this.headBox()];
    for (let i = 0; i < 6; i++) {
      const t = (i + .5) / 6, x = b.H.x + (b.F.x - b.H.x) * t, y = b.H.y + (b.F.y - b.H.y) * t, h = b.len / 6;
      out.push([x - bw / 2, y - h / 2 - 2, bw, h + 4]);
    }
    return out;
  }
  hit(x, y) { return this.rects().some(r => inside(x, y, r)); }
  centerDist(x, y) {
    const b = this.body, cx = b.mode === 'sit' ? b.F.x : (b.H.x + b.F.x) * .5, cy = b.mode === 'sit' ? b.F.y - b.dim.sitH * .5 : (b.H.y + b.F.y) * .5;
    return Math.hypot(x - cx, y - cy);
  }

  endSkit() {
    if (!this.skit) return;
    if (this.skit.close) { this.skit.close(); this.fx.clear(); }
    else for (const n in this.skit.tex) this.gl.g.deleteTexture(this.skit.tex[n]);
    this.skit = null;
  }
  async act(name, silent = false) {
    const b = this.body, c = this.cfg.skits?.[name];
    if (!c || b.mode !== 'sit' || this.press || b.pull || !b.planted || this.skit || this.loading || this.dead) return false;
    this.lastAct = name; b.halt(); this.loading = true;
    if (c.pack) {
      const d = await openDance(this.gl, this.cfg.skin, name, c, false).catch(() => null); this.loading = false;
      if (!d || this.dead || b.mode !== 'sit' || this.press) { d?.close(); return false; }
      this.skit = d; d.need = Math.max(c.cx, c.w - c.cx) * this.sS + 4; return true;
    }
    const pics = [...new Set(SKITS[name].keys.map(k => k[1]))];
    const tex = await loadPics(this.gl, this.cfg.skin, pics).catch(() => null); this.loading = false;
    if (!tex || this.dead || b.mode !== 'sit' || this.press) {
      if (tex) for (const n in tex) this.gl.g.deleteTexture(tex[n]);
      return false;
    }
    this.skit = new Skit(name, c); this.skit.tex = tex; this.skit.need = this.skit.cfg.bodyW * this.sS / 2 + 10;
    this.skit.silent = silent;
    return true;
  }

  cue(n, i) {
    if (n === 'beat') {
      const d = i % 2 ? 1 : -1, k = this.size;
      this.fx.add('note', this.body.F.x + d * (66 + Math.random() * 22) * k, this.skit.top(this.body, this.sS) + (34 + Math.random() * 22) * k, { vx: d * 9, vy: -36, sway: 5, r: i % 4 ? 10 : 14, rot: d * .16, life: 1.15 });
      return;
    }
    if (!this.cfg.doll && !this.cfg.spots) return;
    const spots = this.cfg.spots;
    if (n === 'pop' && spots?.nose) { const [x, y] = this.spot('doze', spots.nose); this.fx.pow(x + 12, y + 8, 6, 'drop', 90); sound.pop(); }
    else if (n === 'bang') this.fx.mark('bang', 48, -2, .85, 21);
    else if (n === 'angry') this.fx.mark('angry', 48, 22, 1.1, 16);
    else if (n === 'note') this.fx.note();
    else if (n === 'tap' && spots?.hat) this.fx.pow(...this.spot('magic_a', spots.hat), 5, 'spark', 80);
    else if (n === 'puff' && spots?.hat) { const [x, y] = this.spot('magic_a', spots.hat); this.fx.dust(x, y, 6); this.fx.pow(x, y, 10); sound.pop(); }
    else if (n === 'trail') this.fx.pow(this.body.F.x, this.body.F.y - this.body.dim.sitH * .7, 5, 'spark', 150);
    else if (n === 'pow') this.fx.pow(this.body.F.x, this.body.F.y - this.body.dim.sitH * .8, 10, 'spark', 190);
    else if (n === 'soap' && spots?.wand) this.fx.soap(...this.spot('blow', spots.wand));
  }

  onDown(x, y) {
    this.eatPending = false; this.asleep = false; this.endSkit();
    this.touchT = 6;
    this.press = { x, y, moved: false };
    this.body.grab(x, y);
  }
  onMove(x, y, tSec) {
    if (!this.press) {
      if (this.cfg.doll && this.hit(x, y) && this.body.mode === 'sit' && !this.skit && !this.asleep && this.doll.rub(x, tSec)) {
        this.fx.hearts(4); this.body.poke(); this.touchT = 6;
        this.say('shy_a', { gap: 4, force: true });
        return true;
      }
      return false;
    }
    if (!this.press.moved && Math.hypot(x - this.press.x, y - this.press.y) > 5) this.press.moved = true;
    this.body.drag(x, y);
    return true;
  }
  onUp(isMouseUp, mainX) {
    if (!this.press) return false;
    const moved = this.press.moved;
    this.press = null; this.body.release();
    // 亲手把搭档放到主宠旁边：2 秒后就能触发一次贴贴互动对话
    if (moved && mainX !== undefined && Math.abs(this.body.F.x - mainX) < 165 * this.size) {
      this.socialT = Math.min(this.socialT, 2.0);
    }
    if (!moved && this.body.mode === 'sit') {
      this.happy = 1.6; this.body.poke(); this.touchT = 6;
      let spoke = false;
      if (this.cfg.doll) {
        if (this.doll.poke(performance.now() / 1000)) {
          this.happy = 0; this.fx.clear(); this.fx.mark('angry', 48, 20, 1.5, 16);
          ui.bubble2('哼！', '别戳啦', 2.4);
          spoke = this.say('pout_a', { gap: 4, force: true });
        } else if (this.doll.faceT <= 0) this.fx.hearts(2);
      }
      if (isMouseUp) { sound.hop(); if (!spoke) this.say('poke_a', { gap: 10 }); }
    }
    return true;
  }

  onLostSnack() {
    this.happy = 0; this.eatPending = false; this.touchT = 8;
    if (this.body.mode === 'sit' && this.body.planted) this.body.poke();
    this.fx.mark('angry', 48, 18, 1.5, 16);
    if (this.cfg.doll) this.doll.feel('pout', 2.0);
    const [big, small] = voiceLine(this.cfg.meta, 'lose_a');
    ui.bubble2(big, small, 2.8);
    this.say('lose_a', { fallback: ['pout_a', 'poke_a'], gap: 2, queue: true });
  }
  onWonSnack(air, cx, cy, scoreText) {
    this.happy = 2.2; this.touchT = 12; sound.pop();
    const [wBig, wSmall] = voiceLine(this.cfg.meta, 'win_a');
    if (air) {
      this.fx.confetti(this.body.F.x, this.headTop(), 22);
      this.fx.pow(cx, cy, 10, 'star', 165);
      ui.bubble2(`${wBig} ✨`, `${wSmall} · ${scoreText}`, 3.0);
    } else {
      this.fx.hearts(4);
      this.fx.pow(cx, cy, 8, 'spark', 125);
      ui.bubble2(wBig, `${wSmall} · ${scoreText}`, 2.8);
    }
    this.say('win_a', { fallback: 'hug_a', gap: 2, force: true });
    if (this.cfg.skits?.eat) { this.eatPending = true; this.eatAt = .45; }
    else { this.hug = 3.8; }
  }

  onLaserOff() {
    this.laserSt = {}; this.laserPounceT = 0; this.laserConfuseT = 2.0; this.laserOnNow = false;
    this.happy = 0; this.touchT = 8;
    if (this.body.mode === 'sit') { this.body.halt(); this.body.poke(); }
    this.fx.mark('ask', 46, -2, 1.8, 18);
    if (this.cfg.doll && !this.cfg.tex.laser_b) this.doll.feel('startle', 1.4);
    const [big, small] = voiceLine(this.cfg.meta, 'laser_a');
    ui.bubble2(big, small, 3.0);
    this.say('laser_a', { fallback: ['poke_a', 'wake_a'], gap: 2, queue: true });
  }

  onBallOff(celebrate = false) {
    this.ballSt = {}; this.ballKickT = 0; this.ballCheerT = celebrate ? 1.25 : 0; this.ballOnNow = false;
  }

  stepBody(dt) { this.body.step(dt); }

  stepEat(dt, snack) {
    if (this.eatAt > 0) this.eatAt = Math.max(0, this.eatAt - dt);
    if (this.eatPending && this.eatAt <= 0 && !snack.on && this.body.mode === 'sit' && this.body.planted && !this.press && !this.skit) {
      this.eatPending = false; this.touchT = 12; this.act('eat', false);
    }
  }

  // 在零食物理步进之后追逐并检测是否接住，返回 { dist, air, cx, cy } 或 null
  chaseSnack(dt, snack) {
    if (!snack.flying || this.body.mode !== 'sit' || this.press || this.body.pull || this.skit) return null;
    this.snackHopT -= dt;
    const b = this.body, dx = snack.x - b.F.x, up = b.floor - snack.y;
    if (b.planted && Math.abs(dx) < 128 * this.size && up > b.dim.sitH * .68 && up < b.dim.sitH * 2.35 && snack.vy > -180 && this.snackHopT < .08) {
      b.F.vy = -Math.min(720, Math.max(540, Math.sqrt(2 * 2600 * Math.min(185, up))));
      b.F.vx = clamp(dx * 3.1, -320, 320); b.F.y -= 1; b.qv += 3;
      b.events.push('hop'); this.snackHopT = .32 + Math.random() * .07;
    } else if (b.planted && Math.abs(dx) > 48 * this.size && this.snackHopT <= 0) {
      b.hopTo(snack.x, 160); this.snackHopT = .25 + Math.random() * .07;
    }
    const mouthY = b.F.y - b.dim.sitH * .56, catchR = (b.planted ? 62 : 78) * this.size;
    const dist = Math.hypot(snack.x - b.F.x, snack.y - mouthY);
    if (snack.age > .2 && dist < catchR) {
      const air = snack.bounces === 0 && (!b.planted || up > b.dim.sitH * .55);
      return { dist, air, cx: snack.x, cy: snack.y };
    }
    return null;
  }

  stepToy(dt, toy) {
    const b = this.body;
    if (!toy.on) { if (b.mode === 'reach') b.letGo(); return; }
    if (this.press || this.skit || this.hug > 0) return;
    const [bx, by] = toy.bob, dx = bx - b.F.x, up = b.floor - by;
    if (b.mode === 'reach') {
      if (Math.hypot(bx - b.H.x, by - (b.H.y - this.paw())) < 36 * this.size) {
        this.hug = 2.6; this.happy = 2; this.touchT = 8; b.letGo();
        this.fx.hearts(4);
        ui.bubble2(this.cfg.meta?.catchMsg || '抓到啦！', `${this.self}手速更快！`, 2.2);
        this.say('hug_a', { gap: 4 });
        return;
      }
      if (Math.abs(dx) > 220 * this.size || up < b.dim.sitH * .4) b.letGo();
      else b.reach(bx, by + this.paw());
      return;
    }
    if (b.mode !== 'sit' || b.pull || !b.planted) return;
    this.toyHopT -= dt;
    if (Math.abs(dx) < 115 * this.size && up > b.dim.sitH * .75 && up < b.dim.nat + 280) {
      b.reach(bx, by + this.paw());
    } else if (Math.abs(dx) > 58 * this.size && Math.abs(dx) < 360 * this.size && this.toyHopT <= 0) {
      b.hopTo(bx, 115); this.toyHopT = .42;
    }
  }

  sim(dt, { toy, laser, ball, snack, rain, rideActive, rainMainTarget, mainBody, mainCfg, mainBusy, onCuddle, onBallKick, onRainCatch }) {
    const b = this.body;
    this.time += dt; this.happy -= dt; this.hug = Math.max(0, this.hug - dt);
    this.blink -= dt; if (this.blink < -.17) this.blink = 2.4 + Math.random() * 3.6;
    this.touchT = this.press || toy.on || laser?.on || ball?.on || rain?.on || rideActive || snack.on ? Math.max(this.touchT, 4) : this.touchT - dt;
    if (b.sliding) this.happy = Math.max(this.happy, .25);
    if (b.mode === 'held' && !this.cfg.doll && this.ratio() > 2.05) this.say('panic_a', { gap: 12, own: 40 });

    const speakSkit = name => { if (!this.skit?.silent && this.touchT > 0) this.say(name, { gap: 2, force: name !== 'eat_a', queue: name === 'eat_a' }); };
    if (this.skit && (b.mode !== 'sit' || b.pull?.slip || toy.on || laser?.on || ball?.on || rain?.on || rideActive || snack.flying || this.skit.step(dt, b, buddyUi, (n, i) => this.cue(n, i), this.self, speakSkit))) {
      this.endSkit();
    }

    this.stepToy(dt, toy);
    this.laserOnNow = !!laser?.on;
    if (laser?.on) this.laserX = laser.x;
    this.ballOnNow = !!ball?.on;
    if (ball?.on) this.ballX = ball.x;
    if (laser?.on && !this.press && !this.skit) {
      this.happy = Math.max(this.happy, .25);
      chaseLaser(dt, b, this.fx, this.size, laser, this.laserSt, {
        speed: 1.07, partnerX: mainBody.F.x,
        onSkid: () => sound.blip(640, 360, .055, .05, 'triangle'),
        onPounce: () => { this.laserPounceT = .62; this.laserConfuseT = 0; this.fx.pow(b.F.x, b.F.y - b.dim.sitH * .85, 5, 'star', 105); },
        onPawHit: () => { this.laserPounceT = .55; this.laserConfuseT = 0; sound.pop(); },
        onEmptyPaw: () => {
          this.laserPounceT = 0; this.laserConfuseT = 2.1;
          const [big, small] = voiceLine(this.cfg.meta, 'laser_paw_a');
          ui.bubble2(big, small, 2.8);
          this.say('laser_paw_a', { fallback: 'laser_a', gap: 4, queue: true });
        },
      });
    } else if (ball?.on && !this.press && !this.skit) {
      this.happy = Math.max(this.happy, .25);
      chaseBall(dt, b, this.fx, this.size, ball, this.ballSt, {
        who: 'buddy', partnerX: mainBody.F.x, W: this.W, speed: 1.04,
        onKick: res => onBallKick?.(res, this),
      });
    } else if (rain?.on && !this.press && !this.skit && this.spicyT <= .95) {
      this.happy = Math.max(this.happy, .25);
      chaseRain(dt, b, this.fx, this.size, rain, this.rainSt, {
        who: 'buddy', W: this.W, speed: 1.06, claimedId: rainMainTarget,
        onCatch: res => onRainCatch?.(res, this),
        onSkid: () => sound.blip(640, 360, .055, .05, 'triangle'),
        onDodge: () => sound.blip(600, 820, .06, .07),
      });
    }
    if (this.spicyT > 0) {
      this.spicyT = Math.max(0, this.spicyT - dt);
      if (b.mode === 'sit' && !this.press && !b.pull) {
        this.spicyHopCd -= dt; this.spicyFxCd -= dt;
        if (this.spicyT > .3 && b.planted && this.spicyHopCd <= 0) {
          b.F.vy = -(280 + Math.random() * 75); b.F.vx = (Math.random() - .5) * 140;
          b.F.y -= 1; b.qv += 2.6; b.events.push('hop');
          this.spicyHopCd = .38 + Math.random() * .08;
        }
        if (this.spicyT > .18 && this.spicyFxCd <= 0) {
          this.fx.spicyBurst(b.F.x, b.F.y - b.dim.sitH * .56, this.headTop());
          this.spicyFxCd = .16;
        }
      } else if (this.press) this.spicyT = 0;
    }
    if (this.laserPounceT > 0) this.laserPounceT = Math.max(0, this.laserPounceT - dt);
    if (this.laserConfuseT > 0) {
      this.laserConfuseT = Math.max(0, this.laserConfuseT - dt);
      if (this.press || (laser?.on && Math.abs(b.F.vx) > 160)) this.laserConfuseT = 0;
    }
    if (this.ballKickT > 0) this.ballKickT = Math.max(0, this.ballKickT - dt);
    if (this.ballCheerT > 0) {
      this.ballCheerT = Math.max(0, this.ballCheerT - dt);
      if (this.press || (ball?.on && !b.planted)) this.ballCheerT = 0;
      else if (ball?.on && this.ballCheerT < .9 && Math.abs(b.F.vx) > 155 && ball.x <= this.W * .54) this.ballCheerT = 0;
    }

    // 自主溜达、避让重叠与和主宠贴贴互动
    if (!this.press && !this.skit && !toy.on && !laser?.on && !ball?.on && !rain?.on && !rideActive && !snack.on && b.mode === 'sit' && b.planted && !b.sliding && this.hug <= 0) {
      const dist = Math.abs(b.F.x - mainBody.F.x);
      // 太重叠时轻轻挪开一步，互不遮挡
      if (!mainBusy && mainBody.mode === 'sit' && mainBody.planted && !mainBody.sliding && dist < 58 * this.size) {
        const dir = b.F.x <= mainBody.F.x ? -1 : 1;
        const target = clamp(mainBody.F.x + dir * 115 * this.size, 85, this.W - 85);
        b.hopTo(target, 120);
      }
      this.wanderT -= dt;
      if (this.wanderT <= 0) {
        this.wanderT = 11 + Math.random() * 14;
        const r = Math.random();
        if (r < .45) {
          // 凑到主宠旁边串门
          const dir = mainBody.F.x > this.W / 2 ? -1 : 1;
          const target = clamp(mainBody.F.x + dir * (105 + Math.random() * 35) * this.size, 90, this.W - 90);
          if (Math.abs(target - b.F.x) > 36) b.hopTo(target, 130);
        } else if (r < .8) {
          // 自己到处溜达
          const target = clamp(b.F.x + (Math.random() < .5 ? -1 : 1) * (90 + Math.random() * 160), 90, this.W - 90);
          b.hopTo(target, 125);
        } else {
          // 偶尔自娱自乐来个安静小动作
          const idleSkits = ['stretch', 'doze', 'spin', 'magic', 'blow'].filter(k => this.cfg.skits?.[k] && k !== this.lastAct);
          if (idleSkits.length) this.act(pick(idleSkits), true);
        }
      }
      this.socialT -= dt;
      if (this.socialT <= 0 && !mainBusy && mainBody.mode === 'sit' && mainBody.planted && dist < 165 * this.size) {
        this.socialT = 26 + Math.random() * 20;
        this.happy = 2.4; b.poke(); this.fx.hearts(3);
        const mLines = voiceLine(mainCfg.meta, 'cuddle_a');
        const bLines = voiceLine(this.cfg.meta, 'cuddle_a');
        ui.bubble2(bLines[0], bLines[1], 3.4);
        onCuddle?.(mLines);
        this.say('cuddle_a', { fallback: 'hug_a', gap: 4, queue: true });
      }
    }

    // 特效与人偶表情
    if (this.cfg.doll) {
      if (this.doll.step(dt, b) === 'dizzy') {
        this.fx.dizzy = 3.6; ui.bubble2('转、转圈圈……', '', 2.6);
        this.say('dizzy_a', { gap: 4, force: true });
      }
      if (this.hug > 1.8 && (this.loveT -= dt) < 0) { this.loveT = .75; this.fx.hearts(1); }
      if (this.fx.on) this.fx.step(dt, b.mode === 'sit' ? b.F.x : b.H.x, this.headTop());
    } else if (this.fx.on) {
      this.fx.step(dt, b.mode === 'sit' ? b.F.x : b.H.x, this.headTop());
    }

    const loud = this.touchT > 0;
    for (const e of b.events.splice(0)) {
      if (e === 'sit') this.happy = Math.max(this.happy, .5);
      if (this.cfg.doll) {
        if (e === 'land') this.fx.dust(b.F.x, b.floor);
        else if (e === 'hop' && !loud && ++this.hops % 2) this.fx.note();
      }
      if (!loud) continue;
      if (e === 'sit') sound.boing();
      else if (e === 'pop') { sound.pop(); this.say(['pop_a', 'pop_b'], { gap: 12, own: 40 }); }
      else if (e === 'stand') sound.pop();
      else if (e === 'hop' || e === 'bump') sound.hop();
    }
  }

  look() {
    const b = this.body, c = this.cfg;
    if (this.skit?.on) return this.skit.look;
    if (this.spicyT > 0 && b.mode === 'sit') {
      if (c.tex.spicy_a && c.tex.spicy_b) return Math.floor(this.time / .13) % 2 ? 'spicy_b' : 'spicy_a';
      if (c.tex.startle) return 'startle';
    }
    if (this.rideLook && b.mode === 'sit' && c.tex[this.rideLook]) return this.rideLook;
    if (b.mode === 'sit') {
      if (this.laserConfuseT > 0 && c.tex.laser_b) return 'laser_b';
      if ((this.laserPounceT > 0 || (this.laserOnNow && !this.press)) && c.tex.laser_a) return 'laser_a';
      if (this.ballKickT > 0 && c.tex.ball_a) return 'ball_a';
      if (this.ballOnNow && !this.press && !b.planted && c.tex.ball_a) return 'ball_a';
      if (this.ballCheerT > 0 && c.tex.ball_b) return 'ball_b';
      if (this.ballOnNow && !this.press && (Math.abs(b.F.vx) > 110 || this.ballX <= this.W * .54) && c.tex.ball_a) return 'ball_a';
      if (this.ballOnNow && !this.press && this.ballX > this.W * .54 && c.tex.ball_b) return 'ball_b';
    }
    if (c.doll) return this.doll.look(b, { hug: this.hug, asleep: this.asleep, mood: null }, { happy: this.happy, blink: this.blink, time: this.time });
    if (b.mode === 'sit') return this.hug > 0 ? 'sit_hug' : this.asleep ? 'sit_sleep' : b.pull || this.happy > 0 ? 'sit_happy' : this.blink < 0 && c.tex.sit_blink ? 'sit_blink' : 'sit';
    if (b.mode === 'reach') return 'noodle_reach';
    if (b.mode === 'free') return 'noodle_free';
    return this.ratio() > 2 ? 'noodle_panic' : 'noodle_held';
  }

  drawData() {
    const b = this.body, c = this.cfg, l = this.look();
    const pc = c.poses?.[l] ?? (this.skit?.on ? this.skit.cfg : l === 'sit_sleep' ? c.sleep : c.sit);
    const sit = b.mode === 'sit', wide = sit ? pc.bodyW * this.sS * 1.05 : c.noodle.bodyW * this.sN * 2;
    const laserLean = this.laserConfuseT > 0 ? Math.sin(this.time * 8.5) * .085
      : this.laserOnNow && !this.press ? clamp((this.laserX - b.F.x) / 420 + b.F.vx / 4800, -.14, .14) : 0;
    const ballLean = this.ballKickT > 0 ? this.ballKickDir * .14 * (this.ballKickT / .46)
      : l === 'ball_b' ? Math.sin(this.time * 11) * .078
      : this.ballOnNow && !this.press ? clamp((this.ballX - b.F.x) / 480 + b.F.vx / 5200, -.13, .13) : 0;
    const rock = this.rideRock !== null ? this.rideRock : this.spicyT > 0 ? Math.sin(this.time * 52) * .095 : laserLean || ballLean || (c.doll ? this.doll.rock : 0);
    const seat = sit ? sitRows(b, this.skit?.layers ? c.sit : pc, this.sS, this.time, rock) : null;
    const dance = sit && this.skit?.on && this.skit.layers?.(b, this.sS, seat, c.tex.sit);
    const mesh = dance ? dance.map(d => d[0]) : sit ? [seat] : c.doll ? [dollMesh(b, l === 'reach' ? c.reach : c.noodle, this.sN)] : noodleMesh(b, l === 'noodle_reach' ? c.reach : c.noodle, this.sN, c.fur);
    const sh = this.rideNoShadow ? [] : shadowRows(b, wide, dance ? this.skit.lift(this.sS) : 0);
    const zs = l === 'sit_sleep' ? zRows(b.F.x + c.sit.bodyW * this.sS * .3, b.F.y - (c.sleep.foot - c.sleep.top) * this.sS + 2, this.time) : [];
    const fs = this.skit?.on ? this.skit.bubbles(b, pc.bodyW * this.sS, (pc.foot - pc.top) * this.sS) : [];
    const ps = this.fx.on ? this.fx.rows() : [];
    if (this.skit?.snot && this.skit.on && c.spots?.nose) ps.push(Fx.snot(...this.spot(l, c.spots.nose), this.skit.snot * this.size));
    const tex = dance ? null : (this.skit?.on ? this.skit.tex : c.tex)[l];
    const tallNeed = sit
      ? Math.min(this.H, Math.ceil(c.sit.h * this.sS * (this.fx.lively || (c.doll && (this.skit || !b.planted)) ? 3.4 : this.skit ? 2.4 : c.doll ? 2 : 1.6)))
      : this.H;
    return {
      sh, mesh, dance, tex, fs, ps, zs, tallNeed,
      boxes: [...(sh.length ? [sh] : []), ...mesh, ...zs.map(z => z[0]), ...fs.map(f => f[0]), ...ps.map(p => p[0])],
    };
  }

  stepUi(dt) {
    const top = this.body.mode === 'sit' ? (this.skit?.on && this.skit.top ? this.skit.top(this.body, this.sS) : this.headTop()) : this.body.H.y - this.body.dim.head;
    ui.step2(dt, this.body.mode === 'sit' ? this.body.F.x : this.body.H.x, top, this.W);
  }

  destroy() {
    this.dead = true;
    sound.cancelOwner(this);
    this.endSkit();
    dropSkin(this.gl, this.cfg);
    ui.hush2();
  }
}
