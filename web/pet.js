import { GL } from './gl.js';
import { Body } from './body.js';
import { Brain, METER, GROWS, clock } from './brain.js';
import { Toy, Snack, Laser, laserCanvas, chaseLaser, Ball, ballCanvas, chaseBall } from './toy.js';
import { SnackRain, rainCanvas, chaseRain } from './rain.js';
import { Ride, isCatSkin, isDragonSkin } from './ride.js';
import { sound, createSpeakingBrain } from './sound.js';
import { ui } from './ui.js';
import { noodleMesh, sitRows, shadowRows, shadowCanvas, zCanvas, zRows } from './draw.js';
import { SKINS, loadSkin, dropSkin, loadPics, voiceLine } from './skins.js';
import { SKITS, Skit, foamCanvas } from './skits.js';
import { LONG_ACTS } from './acts.js';
import { openDance } from './dance.js';
import { Doll, dollMesh } from './doll.js';
import { Fx, fxCanvas } from './fx.js';
import { Buddy } from './buddy.js';

const host = window.webkit?.messageHandlers?.pet ?? window.chrome?.webview;     // macOS / Windows 外壳，见 BRIDGE.md
const post = m => host?.postMessage(m);
if (!host) document.body.classList.add('preview');
const canvas = document.getElementById('c'), gl = new GL(canvas), shadow = gl.texture(shadowCanvas()), zed = gl.texture(zCanvas()), foam = gl.texture(foamCanvas()), glyphs = gl.texture(fxCanvas()), laserTex = gl.texture(laserCanvas()), ballTex = gl.texture(ballCanvas()), rainTex = gl.texture(rainCanvas());

const store = { raw: k => { try { return localStorage.getItem(k); } catch { return null; } }, get: k => +store.raw(k) || 0, set: (k, v) => { try { localStorage.setItem(k, typeof v === 'string' ? v : +v); } catch { } } };
let cfg = await loadSkin(gl, store.raw('skin')).catch(() => loadSkin(gl, SKINS[0]));
let size = store.get('size') || 1, best = store.get('best'), snackBest = store.get('snackBest'), bubbleBest = store.get('bubbleBest'), ballBest = store.get('ballBest'), rainBest = store.get('rainBest'), sS, sN, body, toy, snack, W, H;
let time = 0, happy = 0, blink = 3, tagT = 0, rec = 0, press = null, mouse = { x: -999, y: -999 }, see = false, touchT = 0, near = false;
let grabSnack = false, snackHopT = 0, snackStreak = 0, snackEatAt = 0, snackEatPending = false;
let spicyT = 0, spicyHopCd = 0, spicyFxCd = 0;
let laserPounceT = 0, laserConfuseT = 0;
let ballKickT = 0, ballCheerT = 0, ballKickDir = 1;
const laser = new Laser(), ball = new Ball(size), rain = new SnackRain(size), ride = new Ride(); let laserSt = {}, ballSt = {}, rainSt = {}, rainMainTarget = null, grabBall = false, ridePress = null, rideStarting = false;
const rainHudEl = document.getElementById('rainHud'), rainStatEl = document.getElementById('rainStat'), rainAutoBtn = document.getElementById('rainAutoBtn'), rainPepperBtn = document.getElementById('rainPepperBtn'), rainCloseBtn = document.getElementById('rainCloseBtn'), rainPopsEl = document.getElementById('rainPops');
let buddy = null, buddySwap = 0, grabBuddy = false, snackWinsMain = 0, snackWinsBuddy = 0;
let bubbleActive = false, bubbleScore = 0, bubbleTagT = 0, bubbleCelebrated = false;
const doll = new Doll(), fx = new Fx(); let hoverT = 0, loveT = 0, hops = 0;
const brain = createSpeakingBrain(Brain, ui.bubble, ui.removeReports);
function applyPersona(c) {
  const m = c.meta ?? {};
  brain.setPersona({ self: m.self || '本喵', catchMsg: m.catchMsg || '抓到大肥鱼了！' });
  sound.voice = m.voice !== false;
  sound.setVoiceDir(m.voiceDir || 'voice', m.voiceExtra || []);
}
applyPersona(cfg);
sound.on = store.raw('muted') === '0';
brain.grow = GROWS.includes(store.raw('grow')) ? store.raw('grow') : store.get('alone') ? 'none' : 'little';     // alone 是 0.2 的"不跟着变长"

function build() {
  const old = body, on = toy?.on; W = innerWidth; H = innerHeight; const n = cfg.noodle, s = cfg.sit;
  sS = 150 * size / (s.foot - s.top); sN = sS * cfg.headRatio;                   // 两套图的头一样大
  body = new Body({ nat: (n.foot - n.pit) * sN, sitH: (s.foot - s.top) * sS, half: n.bodyW * sN / 2, head: (cfg.doll ? n.pit - n.top : n.pit) * sN, side: cfg.doll ? cfg.side * sS + 6 : n.headW * sN * .62, crown: cfg.doll ? 0 : (cfg.hang.pit - cfg.hang.top) * sN, doll: !!cfg.doll });
  brain.doll = !!cfg.doll; brain.mood = null; fx.clear(); fx.k = size;
  if (old && Math.abs(old.F.x - old.wall()) > 24) body.F.x = old.F.x; else if (old) { body.w = W; body.F.x = body.wall(old.F.x / old.w * W); } body.setWorld(W, H - 6);   // 换分辨率后，靠墙的还靠墙
  toy = new Toy(cfg.toy, 118 * size / (cfg.toy.foot - cfg.toy.ring)); if (on) toy.show(mouse.x, mouse.y);
  const hadSnack = !!snack?.on;
  snack = new Snack(cfg.toy, 118 * size / (cfg.toy.foot - cfg.toy.ring)); grabSnack = false; snackEatAt = 0; snackEatPending = false;
  ball.setSize(size);
  if (grabBall || ball.grabbed) { ball.grabbed = false; ball.samples = []; }
  grabBall = false;
  document.body.classList.remove('grabbing');
  if (hadSnack) state();
  rain.setSize(size);
  if (buddy) { buddy.buildBody(size, W, H, body.F.x); grabBuddy = false; }
}
addEventListener('resize', build); build();
const paw = () => (cfg.reach.pit - cfg.reach.top) * sN;
const state = () => post({ type: 'state', muted: !sound.on, follow: brain.grow !== 'none', grow: brain.grow, toy: toy.on, laser: laser.on, ball: ball.on, rain: rain.on, ride: ride.on, snack: !!snack?.on, asleep: brain.asleep, skin: cfg.skin, buddy: buddy?.cfg.skin || '', size, acts: acts(), long: !cfg.doll });       // long：这套皮肤会不会变长

// ---- 命中区：告诉外壳哪里能点，其余地方鼠标直接穿过去 ----
const headBox = () => { const hw = cfg.noodle.headW * sN, h = body.dim.head, up = body.grow?.track.hanging(body.grow.L); return [body.H.x - hw / 2, up ? body.H.y - h * .2 : body.H.y - h, hw, h * 1.2]; };
function mainRects() {
  let out;
  if (skit?.on && skit.hits) out = skit.hits(body, sS);                         // 跳舞：命中框跟着身形走
  else if (body.mode === 'sit') { const c = brain.asleep ? cfg.sleep : cfg.sit, h = (c.foot - c.top) * sS * body.q, w = c.bodyW * sS; out = [[body.F.x - w / 2 + body.shear * h * .4, body.F.y - h, w, h]]; }      // 滑起来身子歪，框也跟着偏
  else if (body.act) { const h = body.dim.head, [x, y, tx, ty] = body.act.at(body.act.L), cx = x - tx * h * .5, cy = y - ty * h * .5; out = [[cx - h * .6, cy - h * .6, h * 1.2, h * 1.2]]; }      // 自己玩的时候也只有头能抓
  else if (body.grow) out = [headBox()];                                        // 干活时只有头能抓，身子不挡鼠标
  else {
    const bw = cfg.noodle.bodyW * sN; out = [headBox()];
    for (let i = 0; i < 6; i++) { const t = (i + .5) / 6, x = body.H.x + (body.F.x - body.H.x) * t, y = body.H.y + (body.F.y - body.H.y) * t, h = body.len / 6; out.push([x - bw / 2, y - h / 2 - 2, bw, h + 4]); }
  }
  return out;
}
function ridePair(catIsMain = ride.catIsMain) {
  if (!buddy) return null;
  return catIsMain
    ? {
        catBody: body, dragonBody: buddy.body, catCfg: cfg, dragonCfg: buddy.cfg, catFx: fx, dragonFx: buddy.fx,
        catS: sS, dragonS: buddy.sS, catHeadTop: headTop, dragonHeadTop: () => buddy.headTop(),
        catBubble: (a, b, s) => ui.bubble(a, b, s), dragonBubble: (a, b, s) => ui.bubble2(a, b, s),
      }
    : {
        catBody: buddy.body, dragonBody: body, catCfg: buddy.cfg, dragonCfg: cfg, catFx: buddy.fx, dragonFx: fx,
        catS: buddy.sS, dragonS: sS, catHeadTop: () => buddy.headTop(), dragonHeadTop: headTop,
        catBubble: (a, b, s) => ui.bubble2(a, b, s), dragonBubble: (a, b, s) => ui.bubble(a, b, s),
      };
}
function rideCombo() {
  if (!buddy || !ride.active) return null;
  const p = ridePair();
  return p ? ride.comboFor(p.catCfg.skin, p.dragonCfg.skin) : null;
}
function rideComboOn() {
  return !!rideCombo();
}
function rideComboRect() {
  const p = ridePair(), combo = rideCombo();
  if (!p || !combo) return null;
  const pc = combo.cfg.poses[ride.comboPose()];
  const h = (pc.foot - pc.top) * p.dragonS * p.dragonBody.q, w = pc.bodyW * p.dragonS;
  const leftFrac = ride.flip ? .62 : .38;
  return [p.dragonBody.F.x - w * leftFrac, p.dragonBody.F.y - ride.hopLift(size) - h, w, h];
}
function stopRideImmediate() {
  if (!ride.on) return;
  ride.stopImmediate();
  ridePress = null;
  if (buddy) { buddy.rideLook = null; buddy.rideRock = null; buddy.rideNoShadow = false; }
}
function rects() {
  if (rideComboOn()) {
    const cr = rideComboRect();
    return cr ? [cr] : mainRects();
  }
  const out = mainRects();
  if (buddy) out.push(...buddy.rects());
  if (snack?.on) out.push(snack.hitBox());
  if (ball.on) out.push(ball.hitBox());
  if (rain.on) {
    const { rects: rr, splitHud } = rain.hitRects(W, H, out, rainHudEl);
    if (splitHud && rr.length) out.splice(1, 0, rr[0]), out.push(...rr.slice(1));
    else out.push(...rr);
  }
  return out;
}
const inside = (x, y, r) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3];
const hitMain = (x, y) => mainRects().some(r => inside(x, y, r));
const hit = (x, y) => rects().some(r => inside(x, y, r));
let last = '', lastWant = null;
function report() {
  const r = rects().map(a => a.map(v => Math.round(v / 2) * 2)), k = JSON.stringify(r); if (k !== last) { last = k; post({ type: 'hit', rects: r }); }
  const w = toy.on || laser.on || rain.on || grabSnack || grabBall ? 16 : fx.soapy || buddy?.fx.soapy ? 33 : body.mode === 'grow' ? 100 : 0; if (w !== lastWant) { lastWant = w; post({ type: 'want', pointer: w > 0, every: w }); }
  // 干活时光标碰到长身子：变透明，不挡你看东西
  let s = false; if (body.grow && !press && !hit(mouse.x, mouse.y)) { const T = body.grow.track, R = body.dim.half + 26; for (let l = 0; l < body.grow.L && !s; l += 30) { const p = T.at(l, body.grow.t); s = Math.hypot(p[0] - mouse.x, p[1] - mouse.y) < R; } }
  if (s !== see) { see = s; document.body.classList.toggle('see', s); }
}

// ---- 鼠标 ----
addEventListener('mousedown', e => {
  if (e.button) return;
  if (e.target?.closest?.('#rainHud')) return;
  if (rain.on && rain.inSky(e.clientX, e.clientY, W, H)) {
    sound.init(); touchT = 14;
    rain.movePointer(e.clientX, e.clientY, .016, W, H);
    const it = rain.drop(e.clientX, e.clientY + 14 * size, { W });
    if (it) {
      sound.blip(it.kind === 'gold' ? 760 : 520, it.kind === 'gold' ? 1120 : 380, .065, .08);
      fx.pow(it.x, it.y, it.kind === 'gold' ? 6 : 4, it.kind === 'gold' ? 'star' : 'spark', 75);
    }
    rain.holding = true; rain.holdT = .28;
    wake(); return;
  }
  if (snack?.hit(e.clientX, e.clientY)) {
    sound.init(); touchT = 12; grabSnack = true;
    snack.startAim(e.clientX, e.clientY);
    document.body.classList.add('grabbing'); wake(); return;
  }
  if (ball.hit(e.clientX, e.clientY)) {
    sound.init(); touchT = 12; grabBall = true;
    ball.grab(e.clientX, e.clientY, performance.now());
    document.body.classList.add('grabbing'); wake(); return;
  }
  if (ride.on && hit(e.clientX, e.clientY)) {
    sound.init(); touchT = 16;
    ridePress = { x: e.clientX, y: e.clientY, moved: false };
    document.body.classList.add('grabbing'); wake(); return;
  }
  const onMain = hitMain(e.clientX, e.clientY), onBuddy = !!buddy?.hit(e.clientX, e.clientY);
  if (!onMain && !onBuddy) return;
  const mainCx = body.mode === 'sit' ? body.F.x : (body.H.x + body.F.x) * .5;
  const mainCy = body.mode === 'sit' ? body.F.y - body.dim.sitH * .5 : (body.H.y + body.F.y) * .5;
  const mainDist = Math.hypot(e.clientX - mainCx, e.clientY - mainCy);
  if (onBuddy && (!onMain || buddy.centerDist(e.clientX, e.clientY) < mainDist)) {
    sound.init(); touchT = 6; grabBuddy = true;
    buddy.onDown(e.clientX, e.clientY);
    document.body.classList.add('grabbing'); wake(); return;
  }
  snackEatPending = false;
  sound.init(); touchT = 4; press = { x: e.clientX, y: e.clientY, moved: false, slept: brain.asleep, tall: !!body.grow && !body.grow.back }; brain.wake(true);
  if (!press.tall) body.grab(e.clientX, e.clientY);                             // 长着的时候：点一下是收起来，按住拖才是拎
  document.body.classList.add('grabbing'); wake();
});
addEventListener('mousemove', e => {
  mouse = { x: e.clientX, y: e.clientY };
  if (grabSnack) { snack.moveAim(mouse.x, mouse.y, W, body.floor); wake(); return; }
  if (grabBall) { ball.drag(mouse.x, mouse.y, performance.now(), W, body.floor); wake(); return; }
  if (ridePress) {
    if (!ridePress.moved && Math.hypot(mouse.x - ridePress.x, mouse.y - ridePress.y) > 22) {
      ridePress.moved = true; ridePress = null;
      document.body.classList.remove('grabbing');
      setRide(false);
    }
    wake(); return;
  }
  if (laser.on) { laser.move(mouse.x, mouse.y); wake(); }
  if (rain.on) {
    rain.movePointer(mouse.x, mouse.y, .016, W, H);
    document.body.classList.toggle('rain-sky', rain.inSky(mouse.x, mouse.y, W, H) && !e.target?.closest?.('#rainHud'));
    wake();
  }
  if (grabBuddy && buddy) { buddy.onMove(mouse.x, mouse.y, e.timeStamp / 1000); wake(); return; }
  const on = hit(mouse.x, mouse.y); document.body.classList.toggle('hover', on); if (on) hoverT = 1.5; if (toy.on || laser.on || fx.soapy || buddy?.fx.soapy) wake();
  if (cfg.doll && hitMain(mouse.x, mouse.y) && !press && body.mode === 'sit' && !skit && !brain.asleep && !toy.on && doll.rub(mouse.x, e.timeStamp / 1000)) { fx.hearts(4); body.poke(); sound.say('shy_a', { gap: 4, force: true }); wake(); }      // 摸头
  if (buddy && !press && !toy.on && buddy.onMove(mouse.x, mouse.y, e.timeStamp / 1000)) wake();
  if (!press) return;
  if (!press.moved && Math.hypot(mouse.x - press.x, mouse.y - press.y) > 5) {
    press.moved = true; brain.home = false;                                     // 你亲手挪的：放哪儿就待哪儿
    if (press.tall) body.grab(press.x, press.y);
  }
  body.drag(mouse.x, mouse.y); wake();
});
// 人形被戳：冒两颗爱心；睡着被戳会吓醒；戳烦了扭头不理你
function poked(slept) {
  if (slept) { happy = 0; doll.feel('startle', 1.6); body.qv = 9; fx.mark('bang', 48, -2, .85, 21); return false; }
  else if (doll.poke(performance.now() / 1000)) { happy = 0; fx.clear(); fx.mark('angry', 48, 20, 1.5, 16); ui.bubble('哼！', '别戳啦', 2.4); return sound.say('pout_a', { gap: 4, force: true }); } else if (doll.faceT <= 0) fx.hearts(2);
  return false;
}
function tryDropMount(draggedIsMain, dropX, dropY) {
  if (!buddy || ride.on || toy.on || laser.on || ball.on || rain.on) return false;
  const draggedSkin = draggedIsMain ? cfg.skin : buddy.cfg.skin;
  const otherSkin = draggedIsMain ? buddy.cfg.skin : cfg.skin;
  if (!isCatSkin(draggedSkin) || !isDragonSkin(otherSkin)) return false;
  const dragonB = draggedIsMain ? buddy.body : body;
  const catB = draggedIsMain ? body : buddy.body;
  const cx = catB.mode === 'sit' ? catB.F.x : catB.H.x;
  const dx = Math.min(Math.abs(dropX - dragonB.F.x), Math.abs(cx - dragonB.F.x));
  if (dx < 110 * size && dropY < dragonB.floor - dragonB.dim.sitH * .35) {
    setRide(true, true);
    return true;
  }
  return false;
}
const up = e => {
  if (rain.holding) rain.holding = false;
  if (ridePress) {
    const moved = ridePress.moved;
    ridePress = null;
    document.body.classList.remove('grabbing');
    if (!moved && e.type === 'mouseup' && ride.active) {
      ride.replaySkit(); sound.hop(); wake();
    }
    return;
  }
  if (grabSnack) {
    grabSnack = false;
    document.body.classList.remove('grabbing');
    if (e.type === 'blur') { snack.clear(); wake(); return; }
    const defaultDir = body.F.x > W / 2 ? -1 : 1;
    snack.fire(defaultDir);
    snackHopT = .1; touchT = 14; happy = 1.2;
    fx.pow(snack.x, snack.y, 6, 'spark', 95); sound.pop();
    wake(); return;
  }
  if (grabBall) {
    grabBall = false;
    document.body.classList.remove('grabbing');
    if (e.type === 'blur') { ball.grabbed = false; wake(); return; }
    const kind = ball.release(e.clientX ?? mouse.x, e.clientY ?? mouse.y, performance.now());
    if (kind === 'tap') { fx.pow(ball.x, ball.y, 7, 'spark', 115); sound.pop(); }
    else sound.hop();
    touchT = 12; wake(); return;
  }
  if (grabBuddy && buddy) {
    const wasMoved = !!buddy.press?.moved;
    grabBuddy = false;
    document.body.classList.remove('grabbing');
    buddy.onUp(e.type === 'mouseup', body.F.x);
    if (wasMoved && e.type === 'mouseup') tryDropMount(false, e.clientX ?? mouse.x, e.clientY ?? mouse.y);
    wake(); return;
  }
  if (!press) return;
  const wasMoved = press.moved;
  if (!press.moved && body.mode === 'sit') {
    happy = 1.6; body.poke();
    const spoke = cfg.doll ? poked(press.slept) : false;
    if (e.type === 'mouseup') { sound.hop(); if (!press.slept && !spoke) sound.poked(); }
  }
  // 按下时在工作才允许下拖收起。用松手时的总位移判断，上拎和横移仍是普通拖拽。
  if (press.tall) {
    const down = e.type === 'mouseup' && e.clientY - press.y > Math.max(5, Math.abs(e.clientX - press.x));
    if (!press.moved || down) brain.tuck();
  }
  press = null; body.release(); document.body.classList.remove('grabbing');
  if (wasMoved && e.type === 'mouseup') tryDropMount(true, e.clientX ?? mouse.x, e.clientY ?? mouse.y);
  wake();
};
addEventListener('mouseup', up);
addEventListener('blur', e => { sound.cancelInteraction(); up(e); });
addEventListener('contextmenu', e => {
  e.preventDefault();
  if (rain.on && !e.target?.closest?.('#rainHud') && rain.inSky(e.clientX, e.clientY, W, H)) {
    sound.init(); touchT = 14;
    const it = rain.drop(e.clientX, e.clientY + 14 * size, { kind: 'pepper', W });
    if (it) { sound.blip(420, 260, .08, .09, 'sawtooth'); fx.pow(it.x, it.y, 4, 'bang', 65); }
    wake(); return;
  }
  if (snack?.on && (grabSnack || snack.hit(e.clientX, e.clientY))) {
    grabSnack = false; snack.clear(); document.body.classList.remove('grabbing'); ui.hush(); state(); wake(); return;
  }
  if (ball.on && (grabBall || ball.hit(e.clientX, e.clientY))) {
    setBall(false); return;
  }
  if (hit(e.clientX, e.clientY)) { state(); post({ type: 'menu' }); }
});
function cancelInteractive() {
  if (ride.on) { setRide(false); return true; }
  if (rain.on) { setRain(false); return true; }
  if (laser.on) { setLaser(false); return true; }
  if (ball.on) { setBall(false); return true; }
  if (snack?.on) { grabSnack = false; snack.clear(); document.body.classList.remove('grabbing'); ui.hush(); state(); wake(); return true; }
  return false;
}
addEventListener('keydown', e => {
  if (e.key === 'Escape') cancelInteractive();
});

// ---- 小动作 ----
let skit = null, loading = false, snackEatLoading = false, lastAct = '', soon = null;
const acts = () => [...(cfg.doll ? [] : Object.keys(LONG_ACTS)), ...Object.keys(cfg.skits ?? {})];      // 这套皮肤会哪些
function endSkit() { if (!skit) return; if (skit.close) { skit.close(); fx.clear(); } else for (const n in skit.tex) gl.g.deleteTexture(skit.tex[n]); skit = null; brain.busy = false; }
// 演一个：to 只对滚圈圈、弹簧步有用；full 只对跳舞有用（跳完整一段）。图用到了才加载，演完就丢，平时不占内存
async function act(name, to, full, fromSnack = false) {
  if (body.mode !== 'sit' || press || body.pull || !body.planted || skit || soon || loading || toy.on || laser.on || ball.on || rain.on || (!fromSnack && snack.on) || !acts().includes(name)) return false;
  brain.wake(); lastAct = name; body.halt();
  if (LONG_ACTS[name]) {                                                        // 贴着屏幕边就先往里蹦一下，翻过去时脚才不会甩出屏幕
    const right = to === undefined ? body.F.x < W / 2 : to > body.F.x, gap = right ? body.F.x : W - body.F.x, need = LONG_ACTS[name].room * body.dim.nat;
    soon = { name, to: to ?? (right ? W : 0) }; brain.busy = true; if (gap < need) body.hopTo(body.F.x + (right ? 1 : -1) * (need - gap), 200); wake(); return true;
  }
  const now = cfg, c = cfg.skits[name]; loading = brain.busy = true;
  if (fromSnack) snackEatLoading = true;
  if (c.pack) {
    const d = await openDance(gl, now.skin, name, c, full).catch(() => null); loading = false; if (fromSnack) snackEatLoading = false;
    if (!d || now !== cfg || body.mode !== 'sit' || press || toy.on || laser.on || ball.on || rain.on) { d?.close(); brain.busy = false; return false; }
    skit = d; d.need = Math.max(c.cx, c.w - c.cx) * sS + 4; brain.home = Math.abs(body.F.x - body.wall()) < 24; wake(); return true;
  }
  const pics = [...new Set(SKITS[name].keys.map(k => k[1]))];
  const tex = await loadPics(gl, now.skin, pics).catch(() => null); loading = false; if (fromSnack) snackEatLoading = false;
  if (!tex || now !== cfg || body.mode !== 'sit' || press || toy.on || laser.on || ball.on || rain.on) { if (tex) for (const n in tex) gl.g.deleteTexture(tex[n]); brain.busy = false; return false; }
  skit = new Skit(name, cfg.skits[name]); skit.tex = tex; skit.need = skit.cfg.bodyW * sS / 2 + 10; skit.fromSnack = fromSnack; brain.home = Math.abs(body.F.x - body.wall()) < 24;      // 本来在墙边的，演完回墙边；你放在中间的就留在中间
   wake(); return true;
}
function pick(kind) { const l = acts().filter(n => n !== lastAct && (kind === 'any' || !LONG_ACTS[n])); if (!l.length) lastAct = ''; return l[Math.random() * l.length | 0]; }      // 只会一个的（糖猫跳舞）：隔一次跳一次

// ---- 抛零食接住 & 戳泡泡连击 ----
const SCALE = [523, 587, 659, 784, 880, 1046, 1175, 1319, 1568, 1760];
function tossSnack() {
  sound.init(); endSkit();
  if (soon) { soon = null; brain.busy = false; }
  if (toy.on || laser.on || ball.on || rain.on || ride.on) { stopRideImmediate(); toy.on = false; laser.off(); laserPounceT = 0; laserConfuseT = 0; ball.off(); ballKickT = 0; ballCheerT = 0; buddy?.onBallOff(); grabBall = false; if (rain.on) closeRainSilent(); state(); }
  if (body.act) body.sitDown();
  brain.wake(); brain.rest = 0; brain.hug = 0;
  const side = body.F.x > W / 2 ? -1 : 1;
  const x0 = Math.min(W - 220, Math.max(220, body.F.x + side * 150 * size));
  const y0 = Math.min(body.floor - 185, Math.max(150, body.floor - body.dim.sitH * 1.65));
  snack.spawn(x0, y0);
  grabSnack = false; snackHopT = .12; snackEatAt = 0; snackEatPending = false; touchT = 14; happy = 1.2;
  fx.pow(x0, y0, 6, 'spark', 85); sound.pop();
  ui.bubble('按住零食往后拉！', buddy ? '松手后两只会抢着接哦 · 右键取消' : '像弹弓一样瞄准，松手发射 · 右键取消', 3.4);
  state(); wake();
}
function stepSnack(dt) {
  if (snackEatAt > 0) snackEatAt = Math.max(0, snackEatAt - dt);
  if (snackEatPending && snackEatAt <= 0 && !snack.on && body.mode === 'sit' && body.planted && !press && !skit && !toy.on) {
    snackEatPending = false; touchT = 12; act('eat', undefined, false, true);
  }
  buddy?.stepEat(dt, snack);
  if (!snack.on) return;
  for (const ev of snack.step(dt, W, body.floor)) {
    if (ev === 'bounce') sound.hop();
    else if (ev === 'spark') fx.add('spark', snack.x, snack.y, { vx: (Math.random() - .5) * 40, vy: -26, r: 6, life: .42 });
    else if (ev === 'expire') { fx.dust(snack.x, body.floor, 5); snackStreak = 0; state(); }
  }
  if (!snack.flying) return;
  const buddyHit = buddy ? buddy.chaseSnack(dt, snack) : null;
  let mainHit = null;
  if (body.mode === 'sit' && !press && !body.pull && !skit && !soon) {
    snackHopT -= dt;
    const dx = snack.x - body.F.x, up = body.floor - snack.y;
    if (body.planted && Math.abs(dx) < 125 * size && up > body.dim.sitH * .68 && up < body.dim.sitH * 2.3 && snack.vy > -180 && snackHopT < .08) {
      body.F.vy = -Math.min(720, Math.max(540, Math.sqrt(2 * 2600 * Math.min(185, up))));
      body.F.vx = Math.max(-320, Math.min(320, dx * 3.1)); body.F.y -= 1; body.qv += 3;
      body.events.push('hop'); snackHopT = .34;
    } else if (body.planted && Math.abs(dx) > 48 * size && snackHopT <= 0) {
      body.hopTo(snack.x, 155); snackHopT = .28;
    }
    const mouthY = body.F.y - body.dim.sitH * .56, catchR = (body.planted ? 62 : 78) * size;
    const dist = Math.hypot(snack.x - body.F.x, snack.y - mouthY);
    if (snack.age > .2 && dist < catchR) {
      const air = snack.bounces === 0 && (!body.planted || up > body.dim.sitH * .55);
      mainHit = { dist, air, cx: snack.x, cy: snack.y };
    }
  }
  if (!mainHit && !buddyHit) return;
  const mainName = cfg.meta?.name || cfg.skin, mainSelf = cfg.meta?.self || '本喵';
  const buddyWon = buddyHit && (!mainHit || buddyHit.dist < mainHit.dist);
  if (buddyWon) {
    snack.clear(); state(); snackWinsBuddy++;
    const score = `抢食 ${mainName} ${snackWinsMain} : ${snackWinsBuddy} ${buddy.name}`;
    buddy.onWonSnack(buddyHit.air, buddyHit.cx, buddyHit.cy, score);
    // 主宠被搭档抢先：气鼓鼓反应
    happy = 0; snackEatPending = false;
    if (body.mode === 'sit' && body.planted) body.poke();
    fx.mark('angry', 48, 18, 1.5, 16);
    if (cfg.doll) doll.feel('pout', 2.0);
    const [lBig, lSmall] = voiceLine(cfg.meta, 'lose_a');
    ui.bubble(lBig, lSmall, 2.8);
    if (cfg.meta?.voice !== false) sound.sayFrom(cfg.meta?.voiceDir, cfg.meta?.voiceExtra, 'lose_a', { fallback: ['pout_a', 'poke_a'], gap: 2, queue: true });
    return;
  }
  const { air, cx, cy } = mainHit;
  snack.clear(); state(); snackStreak++;
  if (buddy) snackWinsMain++;
  const isNew = snackStreak > snackBest;
  if (isNew) { snackBest = snackStreak; store.set('snackBest', snackBest); }
  happy = 2; touchT = 12; sound.pop();
  const [wBig, wSmall] = voiceLine(cfg.meta, 'win_a');
  const sub = buddy
    ? `${wSmall} · 抢食 ${mainName} ${snackWinsMain} : ${snackWinsBuddy} ${buddy.name}`
    : `连接 ${snackStreak} 次${isNew && snackStreak > 1 ? ' · 新纪录！' : ''}`;
  if (air) {
    fx.confetti(body.F.x, headTop(), 22); fx.pow(cx, cy, 10, 'star', 165);
    ui.bubble(buddy ? `${wBig} ✨` : '空接成功！✨', sub, 2.8);
  } else {
    fx.hearts(4); fx.pow(cx, cy, 8, 'spark', 125);
    ui.bubble(buddy ? wBig : '接住啦！', sub, 2.6);
  }
  if (buddy) {
    if (cfg.meta?.voice !== false) sound.sayFrom(cfg.meta?.voiceDir, cfg.meta?.voiceExtra, 'win_a', { fallback: 'hug_a', gap: 2, force: true });
    buddy.onLostSnack();
  }
  if (cfg.skits?.eat) { snackEatPending = true; snackEatAt = .45; }
  else { brain.hug = 4; if (!buddy) sound.say('hug_a', { force: true }); }
}
function stepBubbleGame(dt) {
  const blowing = skit?.name === 'blow' || buddy?.skit?.name === 'blow';
  if (blowing && !bubbleActive) { bubbleActive = true; bubbleScore = 0; bubbleCelebrated = false; }
  if (fx.soapy || buddy?.fx.soapy) {
    const popped = (fx.soapy ? fx.touch(mouse.x, mouse.y) : 0) + (buddy?.fx.soapy ? buddy.fx.touch(mouse.x, mouse.y) : 0);
    if (popped > 0) {
      bubbleScore += popped; bubbleTagT = 2.4;
      const f = SCALE[(bubbleScore - 1) % SCALE.length];
      sound.blip(f, f * 1.45, .075, .09);
      if (bubbleScore % 5 === 0) fx.pow(mouse.x, mouse.y, 6, 'star', 110);
      if (bubbleScore >= 10 && bubbleScore - popped < 10) { fx.hearts(3); body.poke(); }
      if (bubbleScore >= 20 && !bubbleCelebrated) { bubbleCelebrated = true; fx.confetti(body.F.x, headTop(), 22); }
    }
  }
  if (bubbleTagT > 0) bubbleTagT -= dt;
  if (bubbleActive && !blowing && !fx.soapy && !buddy?.fx.soapy) {
    bubbleActive = false;
    if (bubbleScore > 0) {
      const isNew = bubbleScore > bubbleBest;
      if (isNew) { bubbleBest = bubbleScore; store.set('bubbleBest', bubbleBest); }
      if (isNew || bubbleScore >= 15) fx.confetti(body.F.x, headTop(), 26);
      ui.bubble(isNew ? `戳破 ${bubbleScore} 个！新纪录！` : `戳破 ${bubbleScore} 个泡泡！`, `最高纪录 ${bubbleBest} 个`, 2.8);
    }
  }
}

function setLaser(v) {
  if (v) {
    sound.init(); endSkit();
    if (soon) { soon = null; brain.busy = false; }
    stopRideImmediate();
    toy.on = false; ball.off(); ballKickT = 0; ballCheerT = 0; buddy?.onBallOff(); grabBall = false; snack.clear(); grabSnack = false; snackEatAt = 0; snackEatPending = false; if (rain.on) closeRainSilent();
    if (body.act) body.sitDown();
    brain.wake(); brain.rest = 0; brain.hug = 0; brain.home = false;
    laserSt = {}; laserPounceT = 0; laserConfuseT = 0;
    laser.show(mouse.x < 0 ? W / 2 : mouse.x, mouse.y < 0 ? H * .65 : mouse.y);
    touchT = 14; happy = 1;
    sound.blip(980, 1480, .06, .08);
    ui.bubble('红点出现了！', '移动鼠标逗她追 · 按 Esc 或右键收起', 2.6);
    state(); wake();
  } else {
    if (!laser.on) return;
    laser.off(); laserSt = {}; laserPounceT = 0; laserConfuseT = 2.0;
    happy = 0; touchT = 10; brain.home = false;
    if (body.mode === 'sit') { body.halt(); body.poke(); }
    fx.mark('ask', 46, -2, 1.8, 18);
    if (cfg.doll && !cfg.tex.laser_b) doll.feel('startle', 1.4);
    sound.blip(520, 320, .09, .08);
    const [big, small] = voiceLine(cfg.meta, 'laser_a');
    ui.bubble(big, small, 3.0);
    if (cfg.meta?.voice !== false) sound.sayFrom(cfg.meta?.voiceDir, cfg.meta?.voiceExtra, 'laser_a', { fallback: ['poke_a', 'wake_a'], gap: 2, force: true });
    buddy?.onLaserOff();
    state(); wake();
  }
}
function setBall(v) {
  if (v) {
    sound.init(); endSkit();
    if (soon) { soon = null; brain.busy = false; }
    stopRideImmediate();
    toy.on = false; laser.off(); laserPounceT = 0; laserConfuseT = 0; snack.clear(); grabSnack = false; snackEatAt = 0; snackEatPending = false; if (rain.on) closeRainSilent();
    if (body.act) body.sitDown();
    brain.wake(); brain.rest = 0; brain.hug = 0; brain.home = false;
    ballSt = {}; grabBall = false; ballKickT = 0; ballCheerT = 0; buddy?.onBallOff();
    const side = body.F.x > W / 2 ? -1 : 1;
    const x0 = buddy ? W * .5 : Math.min(W - 140, Math.max(140, body.F.x + side * 170 * size));
    const y0 = Math.max(120, body.floor - body.dim.sitH * 1.9);
    ball.spawn(x0, y0, buddy ? 1 : side);
    touchT = 14; happy = 1.2;
    fx.pow(x0, y0, 8, 'star', 120); sound.pop();
    ui.bubble('毛线球来啦！', buddy ? '两只会互相传球 · 可拖球甩抛或右键收起' : '点球抽射或按住甩抛 · 按 Esc / 右键收起', 3.0);
    state(); wake();
  } else {
    if (!ball.on) return;
    const hadRally = ball.rally >= 3;
    grabBall = false; ball.off(); ballSt = {};
    ballKickT = 0; ballCheerT = hadRally ? 1.25 : 0;
    buddy?.onBallOff(hadRally);
    document.body.classList.remove('grabbing');
    fx.dust(body.F.x, body.floor, 5);
    state(); wake();
  }
}
function handleBallKick(res, kicker) {
  const f = SCALE[(res.rally - 1) % SCALE.length];
  sound.blip(f * .75, f * 1.15, .09, .12, 'triangle');
  if (res.rally > ballBest) { ballBest = res.rally; store.set('ballBest', ballBest); }
  const isMilestone = res.rally === 1 || res.rally % 5 === 0;
  const kDir = Math.sign(ball.vx) || (kicker ? 1 : -1);
  if (kicker) {
    kicker.ballKickT = .46; kicker.ballKickDir = kDir;
    kicker.ballCheerT = res.rally % 5 === 0 ? 1.85 : (res.isPass || res.isAir || res.rally >= 2 ? 1.15 : 0);
  } else {
    ballKickT = .46; ballKickDir = kDir;
    ballCheerT = res.rally % 5 === 0 ? 1.85 : (res.isPass || res.isAir || res.rally >= 2 ? 1.15 : 0);
  }
  if (!isMilestone) return;
  const meta = kicker ? kicker.cfg.meta : cfg.meta;
  const [big, small] = voiceLine(meta, 'ball_a');
  const note = res.rally >= 5 ? `${small} · ${buddy ? '传球' : '颠球'} ${res.rally} 连击！` : small;
  if (res.rally >= 5) {
    if (kicker) kicker.fx.confetti(kicker.body.F.x, kicker.headTop(), 22);
    else fx.confetti(body.F.x, headTop(), 22);
  }
  if (kicker) {
    ui.bubble2(big, note, 2.8);
    kicker.say('ball_a', { fallback: 'hug_a', gap: 9 });
  } else {
    ui.bubble(big, note, 2.8);
    if (meta?.voice !== false) sound.sayFrom(meta?.voiceDir, meta?.voiceExtra, 'ball_a', { fallback: 'hug_a', gap: 9 });
  }
}

function updateRainHud() {
  if (!rain.on || !rainStatEl) return;
  const bestShow = Math.max(rainBest, rain.score);
  if (buddy) {
    const mName = cfg.meta?.name || cfg.skin;
    rainStatEl.innerHTML = `☁️ 零食雨 · ${mName} <b>${rain.mainScore}</b> : <b>${rain.buddyScore}</b> ${buddy.name} · 连击 <b>x${rain.streak}</b>`;
  } else {
    rainStatEl.innerHTML = `☁️ 零食雨 · 得分 <b>${rain.score}</b> · 连击 <b>x${rain.streak}</b>${bestShow ? ` · 最高 ${bestShow}` : ''}`;
  }
  if (rainAutoBtn) {
    rainAutoBtn.textContent = rain.autoRain ? '自动雨: 开' : '自动雨: 关';
    rainAutoBtn.classList.toggle('active', rain.autoRain);
  }
}
function spawnRainPop(x, y, text, cls = '') {
  if (!rainPopsEl) return;
  const el = document.createElement('div');
  el.className = `rpop${cls ? ' ' + cls : ''}`;
  el.textContent = text;
  el.style.left = `${Math.round(x)}px`;
  el.style.top = `${Math.round(y)}px`;
  rainPopsEl.appendChild(el);
  setTimeout(() => el.remove(), 860);
}
function closeRainSilent() {
  rain.stop(); rainSt = {}; rainMainTarget = null;
  document.body.classList.remove('rain', 'rain-sky');
  if (rainPopsEl) rainPopsEl.replaceChildren();
}
function setRain(v) {
  if (v) {
    sound.init(); endSkit();
    if (soon) { soon = null; brain.busy = false; }
    stopRideImmediate();
    toy.on = false; laser.off(); laserPounceT = 0; laserConfuseT = 0; ball.off(); ballKickT = 0; ballCheerT = 0; buddy?.onBallOff(); grabBall = false; snack.clear(); grabSnack = false; snackEatAt = 0; snackEatPending = false;
    if (body.act) body.sitDown();
    brain.wake(); brain.rest = 0; brain.hug = 0; brain.home = false;
    rainSt = {}; rainMainTarget = null;
    rain.start(W, mouse.x, mouse.y);
    document.body.classList.add('rain');
    updateRainHud();
    touchT = 14; happy = 1.2;
    sound.blip(587, 880, .09, .11, 'triangle');
    // 立刻从宠物上方先落下一颗开场欢迎零食，画面马上动起来！
    const x0 = Math.min(W - 90, Math.max(90, body.F.x + (Math.random() - .5) * 140));
    rain.drop(x0, 74, { kind: 'snack', vx: 0, W });
    ui.bubble('零食雨接接乐！☁️', buddy ? '上方左键投食，两只会抢着接 · 右键投辣椒 · Esc 收起' : '在上方左键点投或按住连发 · 右键投辣椒 · Esc 收起', 3.6);
    state(); wake();
  } else {
    if (!rain.on) return;
    const totalScore = rain.score, totalCaught = rain.caught;
    const mScore = rain.mainScore, bScore = rain.buddyScore;
    closeRainSilent();
    if (totalCaught > 0) {
      const isNew = totalScore > rainBest;
      if (isNew) { rainBest = totalScore; store.set('rainBest', rainBest); }
      if (isNew || totalScore >= 100) fx.confetti(body.F.x, headTop(), 24);
      const sub = buddy
        ? `${cfg.meta?.name || cfg.skin} ${mScore} 分 vs ${buddy.name} ${bScore} 分`
        : `共接住 ${totalCaught} 个 · 最高纪录 ${rainBest} 分`;
      ui.bubble(isNew ? `零食雨新纪录 ${totalScore} 分！✨` : `零食雨战绩 ${totalScore} 分！`, sub, 3.2);
    }
    state(); wake();
  }
}
function handleRainCatch(res, catcher) {
  const isBuddy = !!catcher;
  const b = isBuddy ? catcher.body : body;
  const f = isBuddy ? catcher.fx : fx;
  const d = isBuddy ? catcher.doll : doll;
  const c = isBuddy ? catcher.cfg : cfg;
  const topY = isBuddy ? catcher.headTop() : headTop();
  if (res.kind === 'pepper') {
    sound.blip(460, 170, .18, .15, 'sawtooth');
    spawnRainPop(res.x, res.y - 22, res.pts < 0 ? `🌶️ ${res.pts} 好辣！` : '🌶️ 好辣！', 'pepper');
    if (b.planted) { b.F.vy = -380; b.F.y -= 1; }
    b.poke(); f.mark('angry', 48, 12, 1.8, 18); f.spicyBurst(b.F.x, b.F.y - b.dim.sitH * .56, topY);
    if (c.doll) d.feel('startle', 2.0);
    const [pBig, pSmall] = voiceLine(c.meta, 'pepper_a');
    if (isBuddy) {
      catcher.happy = 0; catcher.spicyT = 2.0; catcher.spicyHopCd = .42; catcher.spicyFxCd = .15;
      ui.bubble2(pBig, pSmall, 2.8);
      catcher.say('pepper_a', { fallback: ['pout_a', 'poke_a'], gap: 3, force: true });
    } else {
      happy = 0; spicyT = 2.0; spicyHopCd = .42; spicyFxCd = .15;
      ui.bubble(pBig, pSmall, 2.8);
      if (c.meta?.voice !== false) sound.sayFrom(c.meta?.voiceDir, c.meta?.voiceExtra, 'pepper_a', { fallback: ['pout_a', 'poke_a'], gap: 3, force: true });
    }
    updateRainHud();
    return;
  }
  const pitch = SCALE[(res.streak - 1) % SCALE.length];
  if (res.kind === 'gold') {
    sound.blip(pitch, pitch * 1.5, .1, .14, 'triangle');
    f.confetti(res.x, res.y - 16, 18); f.pow(res.x, res.y, 10, 'star', 165);
    spawnRainPop(res.x, res.y - 24, `+${res.pts} ✨`, 'gold');
  } else {
    sound.blip(pitch * .85, pitch * 1.25, .08, .11, 'triangle');
    f.pow(res.x, res.y, 7, 'spark', 120);
    spawnRainPop(res.x, res.y - 20, `+${res.pts}`, '');
  }
  if (isBuddy) { catcher.happy = Math.max(catcher.happy, 1.5); catcher.touchT = 14; }
  else { happy = Math.max(happy, 1.5); touchT = 14; }
  if (res.score > rainBest) { rainBest = res.score; store.set('rainBest', rainBest); }
  updateRainHud();

  // 连击每满 5 次撒彩纸 + 语音欢呼
  if (res.streak > 0 && res.streak % 5 === 0) {
    f.confetti(b.F.x, topY, 24);
    const [wBig, wSmall] = voiceLine(c.meta, 'win_a');
    if (isBuddy) {
      ui.bubble2(`${wBig} x${res.streak}！`, wSmall, 2.5);
      catcher.say('win_a', { fallback: ['eat_a', 'hug_a'], gap: 5 });
    } else {
      ui.bubble(`${wBig} x${res.streak}！`, wSmall, 2.5);
      if (c.meta?.voice !== false) sound.sayFrom(c.meta?.voiceDir, c.meta?.voiceExtra, 'win_a', { fallback: ['eat_a', 'hug_a'], gap: 5 });
    }
  }
}
rainAutoBtn?.addEventListener('click', e => {
  e.stopPropagation(); sound.init();
  const on = rain.toggleAuto();
  sound.blip(on ? 520 : 420, on ? 780 : 300, .07, .09);
  updateRainHud(); wake();
});
rainPepperBtn?.addEventListener('click', e => {
  e.stopPropagation(); sound.init();
  const tx = Math.min(W - 90, Math.max(90, body.F.x + (Math.random() - .5) * 90));
  const it = rain.drop(tx, 74, { kind: 'pepper', vx: 0, W });
  if (it) { sound.blip(420, 260, .08, .09, 'sawtooth'); fx.pow(it.x, it.y, 4, 'bang', 65); }
  wake();
});
rainCloseBtn?.addEventListener('click', e => { e.stopPropagation(); setRain(false); });

async function setRide(v, skipJump = false) {
  if (!v) {
    if (!ride.on) return;
    ridePress = null;
    ui.hush(); ui.hush2();
    const p = ridePair();
    if (p) { ride.dismount(p.dragonBody, size, W); sound.hop(); }
    else stopRideImmediate();
    state(); wake(); return;
  }
  if (rideStarting) return;
  if (ride.active && buddy) { ride.replaySkit(); sound.hop(); wake(); return; }
  sound.init(); endSkit();
  if (soon) { soon = null; brain.busy = false; }
  toy.on = false; laser.off(); laserPounceT = 0; laserConfuseT = 0;
  ball.off(); ballKickT = 0; ballCheerT = 0; buddy?.onBallOff(); grabBall = false;
  if (rain.on) closeRainSilent();
  snack.clear(); grabSnack = false; snackEatAt = 0; snackEatPending = false;
  if (body.act) body.sitDown();
  brain.wake(); brain.rest = 0; brain.hug = 0; brain.home = false;

  rideStarting = true;
  try {
    if (isCatSkin(cfg.skin)) {
      if (!buddy || !isDragonSkin(buddy.cfg.skin)) await setBuddy(cfg.skin === 'human' ? 'gpt_doll' : 'gpt', true);
    } else if (isDragonSkin(cfg.skin)) {
      if (!buddy || !isCatSkin(buddy.cfg.skin)) await setBuddy(cfg.skin === 'gpt' ? 'anime' : 'human', true);
    } else {
      const wantDragon = buddy && isDragonSkin(buddy.cfg.skin) ? buddy.cfg.skin : 'gpt';
      const wantCat = wantDragon === 'gpt' ? 'anime' : 'human';
      await skin(wantCat);
      if (!buddy || !isDragonSkin(buddy.cfg.skin)) await setBuddy(wantDragon, true);
    }
    if (!buddy) return;
    const catIsMain = isCatSkin(cfg.skin);
    if (catIsMain ? !isDragonSkin(buddy.cfg.skin) : !(isDragonSkin(cfg.skin) && isCatSkin(buddy.cfg.skin))) return;
    const pPre = ridePair(catIsMain);
    await ride.ensureCombo(gl, pPre.catCfg.skin, pPre.dragonCfg.skin);
  } finally {
    rideStarting = false;
  }
  if (!buddy) return;
  const catIsMain = isCatSkin(cfg.skin);
  if (catIsMain ? !isDragonSkin(buddy.cfg.skin) : !(isDragonSkin(cfg.skin) && isCatSkin(buddy.cfg.skin))) return;
  if (body.mode !== 'sit') body.sitDown();
  if (buddy.body.mode !== 'sit') buddy.body.sitDown();
  body.halt(); buddy.body.halt(); buddy.endSkit();
  const p = ridePair(catIsMain);
  ride.start({ catIsMain, catBody: p.catBody, dragonBody: p.dragonBody, dragonHeadTop: p.dragonHeadTop(), size, W, skipJump });
  touchT = 20; happy = 1.2;
  sound.hop();
  p.catFx.pow(p.catBody.F.x, p.catBody.F.y - 42 * size, 7, 'star', 115);
  state(); wake();
}

// ---- 一帧 ----
const ratio = () => body.size / body.dim.nat;
function sim(dt) {
  const playing = laser.on || ball.on || rain.on || ride.on || snack.on || snackEatPending || snackEatLoading || !!skit?.fromSnack;
  brain.step(dt, body, toy, paw(), playing); if (brain.cheer) { happy = brain.cheer; brain.cheer = 0; if (cfg.doll) { doll.cheer = 2.3; fx.confetti(body.F.x, headTop()); } }
  const speakSkit = name => {
    if (touchT <= 0) return;
    if (name === 'eat_a' && buddy && cfg.meta?.voice !== false) sound.sayFrom(cfg.meta?.voiceDir, cfg.meta?.voiceExtra, name, { gap: 2, queue: true });
    else sound.say(name, { gap: 2, force: true });
  };
  if (skit && (body.mode !== 'sit' || body.pull?.slip || toy.on || laser.on || ball.on || rain.on || (brain.secs !== null && !skit.fromSnack) || skit.step(dt, body, ui, cue, cfg.meta?.self || '本喵', speakSkit))) endSkit();       // 被拎起来、被推着走、来活了：不演了
  if (soon && (body.mode !== 'sit' || press || body.planted)) { if (!press && body.play(soon.name, soon.to)) brain.home = true; soon = null; brain.busy = false; }
  if (brain.wants) { const n = pick(brain.wants); brain.wants = null; if (n && !playing) act(n); }
  if (toy.on) { toy.step(dt, mouse.x, mouse.y); if (toy.still > 180) window.PET.toy(false); }     // 拿出来忘了收：三分钟没动就自己收起，免得一直满帧跑
  if (laser.on) {
    laser.step(dt, mouse.x, mouse.y);
    if (laser.still > 180) setLaser(false);
    else if (!press && !skit && !soon) {
      happy = Math.max(happy, .25);
      chaseLaser(dt, body, fx, size, laser, laserSt, {
        speed: 1, partnerX: buddy?.body.F.x,
        onSkid: () => sound.blip(700, 380, .06, .06, 'triangle'),
        onPounce: () => { laserPounceT = .62; laserConfuseT = 0; fx.pow(body.F.x, body.F.y - body.dim.sitH * .85, 5, 'star', 105); },
        onPawHit: () => { laserPounceT = .55; laserConfuseT = 0; sound.pop(); },
        onEmptyPaw: () => {
          laserPounceT = 0; laserConfuseT = 2.1;
          const [big, small] = voiceLine(cfg.meta, 'laser_paw_a');
          ui.bubble(big, small, 2.8);
          if (cfg.meta?.voice !== false) sound.sayFrom(cfg.meta?.voiceDir, cfg.meta?.voiceExtra, 'laser_paw_a', { fallback: 'laser_a', gap: 4 });
        },
      });
    }
  }
  if (laserPounceT > 0) laserPounceT = Math.max(0, laserPounceT - dt);
  if (laserConfuseT > 0) {
    laserConfuseT = Math.max(0, laserConfuseT - dt);
    if (press || (laser.on && Math.abs(body.F.vx) > 160)) laserConfuseT = 0;
  }
  if (ball.on) {
    for (const ev of ball.step(dt, W, body.floor)) {
      if (ev === 'bounce' || ev === 'wall') sound.hop();
      else if (ev === 'spark') fx.add('spark', ball.x, ball.y, { vx: (Math.random() - .5) * 40, vy: -24, r: 5.5, life: .36 });
    }
    if (ball.still > 180) setBall(false);
    else if (!press && !skit && !soon) {
      happy = Math.max(happy, .25);
      chaseBall(dt, body, fx, size, ball, ballSt, {
        who: 'main', partnerX: buddy?.body.F.x, W, speed: 1,
        onKick: res => handleBallKick(res, null),
      });
    }
  }
  if (ballKickT > 0) ballKickT = Math.max(0, ballKickT - dt);
  if (ballCheerT > 0) {
    ballCheerT = Math.max(0, ballCheerT - dt);
    if (press || (ball.on && !body.planted)) ballCheerT = 0;
    else if (ball.on && ballCheerT < .9 && Math.abs(body.F.vx) > 155 && (!buddy || ball.x >= W * .46)) ballCheerT = 0;
  }
  if (rain.on) {
    for (const ev of rain.step(dt, W, H, body.floor)) {
      if (ev.type === 'spark') fx.add('spark', ev.item.x, ev.item.y, { vx: (Math.random() - .5) * 35, vy: -22, r: 5.5, life: .36 });
      else if (ev.type === 'pepper_land') fx.dust(ev.item.x, body.floor, 4);
      else if (ev.type === 'miss') {
        fx.dust(ev.item.x, body.floor, 5);
        sound.blip(270, 175, .09, .08);
        updateRainHud();
        if (ev.hadStreak >= 3) ui.bubble('哎呀漏掉了！', `刚才差一点就 ${ev.hadStreak + 1} 连击了`, 2.0);
      } else if (ev.type === 'drop' && rain.holding) {
        sound.blip(ev.item.kind === 'gold' ? 760 : 520, ev.item.kind === 'gold' ? 1120 : 380, .055, .065);
      }
    }
    if (rain.still > 180) setRain(false);
    else if (!press && !skit && !soon && spicyT <= .95) {
      happy = Math.max(happy, .25);
      rainMainTarget = chaseRain(dt, body, fx, size, rain, rainSt, {
        who: 'main', W, speed: 1,
        onCatch: res => handleRainCatch(res, null),
        onSkid: () => sound.blip(700, 380, .06, .06, 'triangle'),
        onDodge: () => sound.blip(600, 820, .06, .07),
      });
    } else rainMainTarget = null;
  } else rainMainTarget = null;
  if (spicyT > 0) {
    spicyT = Math.max(0, spicyT - dt);
    if (body.mode === 'sit' && !press && !body.pull) {
      spicyHopCd -= dt; spicyFxCd -= dt;
      if (spicyT > .3 && body.planted && spicyHopCd <= 0) {
        body.F.vy = -(280 + Math.random() * 75); body.F.vx = (Math.random() - .5) * 140;
        body.F.y -= 1; body.qv += 2.6; body.events.push('hop');
        spicyHopCd = .38 + Math.random() * .08;
      }
      if (spicyT > .18 && spicyFxCd <= 0) {
        fx.spicyBurst(body.F.x, body.F.y - body.dim.sitH * .56, headTop());
        spicyFxCd = .16;
      }
    } else if (press) spicyT = 0;
  }
  stepSnack(dt);
  const n = Math.max(1, Math.round(dt * 240));
  for (let i = 0; i < n; i++) {
    if (!ride.on || !ride.catIsMain) body.step(dt / n);
    if (buddy && (!ride.on || ride.catIsMain)) buddy.stepBody(dt / n);
  }
  if (ride.on && buddy) {
    const p = ridePair();
    const evs = ride.step(dt, { catBody: p.catBody, dragonBody: p.dragonBody, dragonHeadTop: p.dragonHeadTop(), size, W, dragonPressed: false, useCombo: rideComboOn() });
    for (const ev of evs) {
      if (ev.type === 'mounted') {
        sound.pop();
        p.catFx.pow(ev.x, ev.y, 9, 'star', 125);
        p.dragonFx.hearts(3);
      } else if (ev.type === 'step') {
        p.dragonFx.dust(ev.x, ev.y, 2);
      } else if (ev.type === 'dismounted') {
        sound.boing();
        p.catFx.dust(ev.x, ev.y, 6);
        buddy.rideLook = null; buddy.rideRock = null; buddy.rideNoShadow = false;
        state();
      } else if (ev.type === 'beat') {
        const b = ev.beat;
        touchT = 18;
        if (b.who === 'cat') {
          p.catBubble(b.big, b.small, Math.max(2.6, b.dur - .25));
          sound.sayFrom('voice', p.catCfg.meta?.voiceExtra, b.key, { force: true, gap: 1 });
          if (b.fx === 'note') p.catFx.note();
          else if (b.fx === 'confetti') {
            const topY = rideComboOn() ? (rideComboRect()?.[1] ?? p.catHeadTop()) : p.catHeadTop();
            p.catFx.confetti(p.dragonBody.F.x, topY, 22);
            p.dragonBody.poke();
          }
        } else {
          p.dragonBubble(b.big, b.small, Math.max(2.6, b.dur - .25));
          sound.sayFrom('voice/gpt', p.dragonCfg.meta?.voiceExtra, b.key, { force: true, gap: 1 });
          if (b.fx === 'dots') p.dragonFx.mark('dots', 48, 8, 1.4, 15);
          else if (b.fx === 'ask') { p.dragonFx.mark('ask', 48, -2, 1.8, 18); p.dragonBody.poke(); }
          else if (b.fx === 'angry') { p.dragonFx.mark('angry', 48, 18, 1.8, 16); p.dragonBody.poke(); }
        }
      }
    }
    if (ride.on) {
      buddy.rideLook = ride.catIsMain ? ride.dragonLook(buddy.cfg.tex) : ride.catLook(buddy.cfg.tex);
      buddy.rideRock = ride.catIsMain ? null : Math.max(-.12, Math.min(.12, -ride.catVx / 950)) + Math.sin(time * 5.2) * .045;
      buddy.rideNoShadow = !ride.catIsMain;
    }
  } else if (ride.on && !buddy) {
    stopRideImmediate(); state();
  } else if (buddy) {
    buddy.rideLook = null; buddy.rideRock = null; buddy.rideNoShadow = false;
  }
  time += dt; stepBubbleGame(dt);
  if (buddy) {
    const mainBusy = !!press || !!skit || !!soon || ride.on || brain.asleep || brain.secs !== null || brain.busy || brain.mood === 'work';
    buddy.sim(dt, {
      toy, laser, ball, snack, rain, rideActive: ride.on, rainMainTarget, mainBody: body, mainCfg: cfg, mainBusy,
      onCuddle([big, small]) {
        happy = Math.max(happy, 2.4); body.poke(); fx.hearts(3);
        if (!ui.busy) ui.bubble(big, small, 3.2);
        if (cfg.meta?.voice !== false) sound.sayFrom(cfg.meta?.voiceDir, cfg.meta?.voiceExtra, 'cuddle_a', { fallback: 'hug_a', gap: 4, force: true });
      },
      onBallKick: (res, b) => handleBallKick(res, b),
      onRainCatch: (res, b) => handleRainCatch(res, b),
    });
  }
  if (cfg.doll) feelings(dt); else if (fx.on) fx.step(dt, body.mode === 'sit' ? body.F.x : body.H.x, headTop());
  hoverT -= dt; if (body.sliding) happy = Math.max(happy, .25); touchT = press || toy.on || laser.on || ball.on || rain.on || grabSnack || grabBall || snack.on || brain.demoT >= 0 ? Math.max(touchT, 4) : touchT - dt; happy -= dt; blink -= dt; tagT -= dt; rec -= dt;
  if (blink < -.17) blink = 2.4 + Math.random() * 3.6;
  const loud = touchT > 0;                                                      // 你在逗她才有音效；她自己起身、坐下、溜达都不出声
  for (const e of body.events.splice(0)) {
    if (e === 'sit') happy = Math.max(happy, .5);
    if (e === 'stop' && Math.abs(body.F.x - body.wall()) > 24) { brain.home = true; brain.hopT = 1.4; }      // 甩出去停在半路：歇一下，自己蹦回墙边，不挡着你
    if (cfg.doll) { if (e === 'land') fx.dust(body.F.x, body.floor); else if (e === 'hop' && !loud && !brain.home && doll.cheer <= 0 && ++hops % 2) fx.note(); }     // 自己溜达时哼着歌
    if (!loud) continue;
    if (e === 'sit') sound.boing(); else if (e === 'pop') { sound.pop(); sound.lifted(); }
    else if (e === 'stand') sound.pop(); else if (e === 'zip') sound.zip(); else if (e === 'hop' || e === 'bump') sound.hop();
  }
}
// ---- 人形 / 小动作特效 ----
const poseCfg = (l = look()) => cfg.poses?.[l] ?? (skit?.on ? skit.cfg : l === 'sit_sleep' ? cfg.sleep : cfg.sit);
const headTop = () => { const c = poseCfg(); return body.mode === 'sit' ? body.F.y - (c.foot - c.top) * sS * body.q : body.H.y - body.dim.head; };
const spot = (n, [u, v]) => { const c = cfg.poses?.[n] ?? (skit?.on ? skit.cfg : cfg.sit); return [body.F.x + (u - c.cx) * sS, body.F.y - (c.foot - v) * sS * body.q]; };       // 图上某个像素现在在屏幕哪儿
function feelings(dt) {
  if (doll.step(dt, body) === 'dizzy') { fx.dizzy = 3.6; ui.bubble('转、转圈圈……', '', 2.6); sound.say('dizzy_a', { gap: 4, force: true }); }
  if (doll.cheer > 1 && body.mode === 'sit' && body.planted && !press) body.hopTo(body.F.x, 150);
  if (brain.hug > 3.5 && (loveT -= dt) < 0) { loveT = .75; fx.hearts(1); }
  const p = time % 4.4; if (brain.mood === 'work' && p >= 3.5 && p - dt < 3.5 && doll.faceT <= 0) fx.mark(Math.random() < .3 ? 'ask' : 'dots', 48, 8, .85, 13);     // 敲累了停下来想一想
  if (fx.on) fx.step(dt, body.mode === 'sit' ? body.F.x : body.H.x, headTop());
}
const CUES = {
  pop() { if (!cfg.spots?.nose) return; const [x, y] = spot('doze', cfg.spots.nose); fx.pow(x + 12, y + 8, 6, 'drop', 90); sound.pop(); }, bang() { fx.mark('bang', 48, -2, .85, 21); }, angry() { fx.mark('angry', 48, 22, 1.1, 16); }, note() { fx.note(); },
  tap() { if (!cfg.spots?.hat) return; fx.pow(...spot('magic_a', cfg.spots.hat), 5, 'spark', 80); }, puff() { if (!cfg.spots?.hat) return; const [x, y] = spot('magic_a', cfg.spots.hat); fx.dust(x, y, 6); fx.pow(x, y, 10); sound.pop(); },
  trail() { fx.pow(body.F.x, body.F.y - body.dim.sitH * .7, 5, 'spark', 150); }, pow() { fx.pow(body.F.x, body.F.y - body.dim.sitH * .8, 10, 'spark', 190); }, soap() { if (!cfg.spots?.wand) return; fx.soap(...spot('blow', cfg.spots.wand)); },
};
// 踩着拍子冒音符：左一个右一个，每四拍一个大的
const beat = i => { const d = i % 2 ? 1 : -1, k = size; fx.add('note', body.F.x + d * (66 + Math.random() * 22) * k, skit.top(body, sS) + (34 + Math.random() * 22) * k, { vx: d * 9, vy: -36, sway: 5, r: i % 4 ? 10 : 14, rot: d * .16, life: 1.15 }); };
const cue = (n, i) => { if (n === 'beat') beat(i); else if (cfg.doll || cfg.spots) CUES[n]?.(); };
function look() {
  if (skit?.on) return skit.look;
  if (spicyT > 0 && body.mode === 'sit') {
    if (cfg.tex.spicy_a && cfg.tex.spicy_b) return Math.floor(time / .13) % 2 ? 'spicy_b' : 'spicy_a';
    if (cfg.tex.startle) return 'startle';
  }
  if (body.mode === 'sit' && ride.on) {
    const rl = ride.catIsMain ? ride.catLook(cfg.tex) : ride.dragonLook(cfg.tex);
    if (rl && cfg.tex[rl]) return rl;
  }
  if (body.mode === 'sit') {
    if (laserConfuseT > 0 && cfg.tex.laser_b) return 'laser_b';
    if ((laserPounceT > 0 || (laser.on && !press)) && cfg.tex.laser_a) return 'laser_a';
    if (ballKickT > 0 && cfg.tex.ball_a) return 'ball_a';
    if (ball.on && !press && !body.planted && cfg.tex.ball_a) return 'ball_a';
    if (ballCheerT > 0 && cfg.tex.ball_b) return 'ball_b';
    if (ball.on && !press && (Math.abs(body.F.vx) > 110 || (!buddy && ball.vy > 0) || (buddy && ball.x >= W * .46)) && cfg.tex.ball_a) return 'ball_a';
    if (ball.on && !press && buddy && ball.x < W * .46 && cfg.tex.ball_b) return 'ball_b';
  }
  if (cfg.doll) return doll.look(body, brain, { happy, blink, time });
  if (body.mode === 'sit') return brain.hug > 0 ? 'sit_hug' : brain.asleep ? 'sit_sleep' : body.pull || happy > 0 ? 'sit_happy' : blink < 0 && cfg.tex.sit_blink ? 'sit_blink' : 'sit';     // 糖猫不眨眼：两条横线就是她的眼睛
  if (body.grow) return body.grow.back ? 'noodle_free' : body.grow.track.hanging(body.grow.L) ? 'hang' : brain.live === null && brain.demoT < 0 ? 'noodle_free' : 'noodle_work';                      // 没活干、偷偷长的时候不戴眼镜
  if (body.act) return body.act.look;
  if (body.mode === 'reach') return 'noodle_reach';
  if (body.mode === 'free') return 'noodle_free';
  return ratio() > 2 ? 'noodle_panic' : 'noodle_held';
}
const boxOf = (...m) => { let a = 1e9, b = -1e9; for (const g of m) for (const r of g) for (const p of [r[0], r[r.length - 1]]) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); } return [Math.max(0, Math.floor(a / 64) * 64), Math.min(W, Math.ceil(b / 64) * 64)]; };
function draw() {
  const combo = rideCombo();
  if (combo) {
    const p = ridePair(), pose = ride.comboPose(), pc = combo.cfg.poses[pose], dBody = p.dragonBody, dS = p.dragonS;
    const lift = ride.hopLift(size);
    const drawBody = lift > 0 ? { ...dBody, F: { ...dBody.F, y: dBody.F.y - lift } } : dBody;
    const comboRock = ride.strideRock(time);
    const seat = sitRows(drawBody, pc, dS, time, comboRock, ride.flip);
    const sh = shadowRows(dBody, pc.bodyW * dS * .74, lift);
    const ps = fx.on ? fx.rows() : [], bps = buddy?.fx.on ? buddy.fx.rows() : [];
    const tall = Math.min(H, Math.ceil((pc.foot - pc.top) * dS * 1.9 + 180));
    const [x0, x1] = boxOf(sh, seat, ...ps.map(f => f[0]), ...bps.map(f => f[0]));
    gl.begin(x0, H - tall, Math.max(64, x1 - x0), tall, devicePixelRatio || 1);
    gl.mesh(shadow, sh);
    gl.mesh(combo.tex[pose], seat);
    for (const [q, a] of ps) gl.mesh(glyphs, q, a);
    for (const [q, a] of bps) gl.mesh(glyphs, q, a);
    return;
  }
  const l = look(), c = cfg.poses?.[l] ?? (skit?.on ? skit.cfg : l === 'sit_sleep' ? cfg.sleep : cfg.sit), dolls = toy.on && brain.hug <= 0 ? [toy.rows()] : [];
  const snacks = snack.on ? [snack.rows()] : [], snackSh = snack.on ? [snack.shadowRows(body.floor)] : [];
  const balls = ball.on ? [ball.rows()] : [], ballSh = ball.on ? [ball.shadowRows(body.floor)] : [];
  const rd = rain.on ? rain.drawData(cfg.toy, 118 * size / (cfg.toy.foot - cfg.toy.ring), W, H, body.floor, rain.inSky(mouse.x, mouse.y, W, H) || rain.holding) : null;
  const aim = snack.aiming ? snack.previewDots(W, body.floor) : { dots: [], tip: null };
  const las = laser.on ? laser.rows(size) : [];
  const sit = body.mode === 'sit', wide = sit ? c.bodyW * sS * 1.05 : body.act ? body.act.wide : cfg.noodle.bodyW * sN * 2;
  const laserLean = laserConfuseT > 0 ? Math.sin(time * 8.5) * .085
    : laser.on && !press ? Math.max(-.14, Math.min(.14, (laser.x - body.F.x) / 420 + body.F.vx / 4800)) : 0;
  const ballLean = ballKickT > 0 ? ballKickDir * .14 * (ballKickT / .46)
    : l === 'ball_b' ? Math.sin(time * 11) * .078
    : ball.on && !press ? Math.max(-.13, Math.min(.13, (ball.x - body.F.x) / 480 + body.F.vx / 5200)) : 0;
  const rideLean = ride.on && ride.catIsMain ? Math.max(-.12, Math.min(.12, -ride.catVx / 950)) + Math.sin(time * 5.2) * .045 : 0;
  const rock = spicyT > 0 ? Math.sin(time * 52) * .095 : rideLean || laserLean || ballLean || (cfg.doll ? doll.rock : 0);
  const seat = sit ? sitRows(body, skit?.layers ? cfg.sit : c, sS, time, rock) : null, dance = sit && skit?.on && skit.layers?.(body, sS, seat, cfg.tex.sit);
  const mesh = dance ? dance.map(l => l[0]) : sit ? [seat] : cfg.doll ? [dollMesh(body, l === 'reach' ? cfg.reach : cfg.noodle, sN)] : noodleMesh(body, l === 'hang' ? cfg.hang : l === 'noodle_reach' ? cfg.reach : cfg.noodle, sN, cfg.fur), sh = ride.on && ride.catIsMain ? [] : shadowRows(body, wide, dance ? skit.lift(sS) : 0);
  const zs = l === 'sit_sleep' ? zRows(body.F.x + cfg.sit.bodyW * sS * .3, body.F.y - (cfg.sleep.foot - cfg.sleep.top) * sS + 2, time) : [];
  const fs = skit?.on ? skit.bubbles(body, c.bodyW * sS, (c.foot - c.top) * sS) : [], ps = fx.on ? fx.rows() : []; if (skit?.snot && skit.on && cfg.spots?.nose) ps.push(Fx.snot(...spot(l, cfg.spots.nose), skit.snot * size));
  const bd = buddy ? buddy.drawData() : null;
  const mainTall = sit && !dolls.length && !snacks.length && !balls.length && !las.length && !rain.on && !ride.on ? Math.min(H, Math.ceil(cfg.sit.h * sS * (fx.lively || (cfg.doll && (skit || !body.planted)) ? 3.4 : skit ? 2.4 : cfg.doll ? 2 : 1.6))) : H;
  const tall = bd ? Math.max(mainTall, bd.tallNeed) : mainTall;
  const [x0, x1] = boxOf(...(sh.length ? [sh] : []), ...snackSh, ...ballSh, ...(rd ? rd.shadows : []), ...mesh, ...dolls, ...snacks, ...balls, ...(rd ? rd.boxes : []), ...aim.dots.map(d => d[0]), ...las.map(q => q[0]), ...zs.map(z => z[0]), ...fs.map(f => f[0]), ...ps.map(f => f[0]), ...(bd ? bd.boxes : []));   // 画布只盖住用得到的地方，省电
  gl.begin(x0, H - tall, Math.max(64, x1 - x0), tall, devicePixelRatio || 1);
  if (sh.length) gl.mesh(shadow, sh); if (bd && bd.sh.length) gl.mesh(shadow, bd.sh); for (const s of snackSh) gl.mesh(shadow, s); for (const s of ballSh) gl.mesh(shadow, s); if (rd) for (const s of rd.shadows) gl.mesh(shadow, s);
  const drawMain = () => { if (dance) for (const d of dance) gl.mesh(d[1], d[0], d[2]); else for (const m of mesh) gl.mesh((skit?.on ? skit.tex : cfg.tex)[l], m); };
  const drawBuddy = () => { if (!bd) return; if (bd.dance) for (const d of bd.dance) gl.mesh(d[1], d[0], d[2]); else for (const m of bd.mesh) gl.mesh(bd.tex, m); };
  const catOnTop = ride.on ? !ride.catIsMain : grabBuddy;
  if (catOnTop) { drawMain(); drawBuddy(); } else { drawBuddy(); drawMain(); }
  for (const [q, a] of fs) gl.mesh(foam, q, a); if (bd) for (const [q, a] of bd.fs) gl.mesh(foam, q, a); for (const [q, a] of aim.dots) gl.mesh(foam, q, a);
  for (const d of dolls) gl.mesh(cfg.tex.toy_fish, d); for (const s of snacks) gl.mesh(cfg.tex.toy_fish, s); for (const b of balls) gl.mesh(ballTex, b);
  if (rd) { for (const s of rd.snacks) gl.mesh(cfg.tex.toy_fish, s); for (const [q, a] of rd.atlas) gl.mesh(rainTex, q, a); }
  for (const [q, a] of ps) gl.mesh(glyphs, q, a); if (bd) for (const [q, a] of bd.ps) gl.mesh(glyphs, q, a);
  for (const [q, a] of zs) gl.mesh(zed, q, a); if (bd) for (const [q, a] of bd.zs) gl.mesh(zed, q, a);
  for (const [q, a] of las) gl.mesh(laserTex, q, a);
}
function aimTag() {
  if (!snack.ready && !snack.aiming) return false;
  const tx = snack.aiming ? snack.ax : snack.x, ty = snack.aiming ? snack.ay : snack.y;
  const side = tx > W - 260 ? -1 : 1;
  if (snack.ready) {
    ui.tag(true, tx + side * (snack.r + 14), Math.max(20, ty - 34), side, ['按住 ', ['往后拉'], ' 弹弓瞄准']);
    return true;
  }
  const { deg, power, dist } = snack.aimVector(body.F.x > W / 2 ? -1 : 1);
  ui.tag(true, tx + side * (snack.r + 16), Math.max(20, ty - 42), side,
    dist < 14 ? ['往反方向拉 ', ['蓄力瞄准'], ' · 松手抛'] : ['仰角 ', [`${deg}°`], ` · 力度 ${power}%`]);
  return true;
}
let lastCrew = '', crewT = 0;
function label(dt) {
  if (cfg.doll) return dollLabel(dt);
  const G = body.grow, held = body.mode === 'held', m = (ratio() + (G?.spare ?? 0) / body.dim.nat) * METER;
  if (held) {
    if (m > best + .005) { best = m; store.set('best', best); rec = 1.2; } tagT = 1.1;
    if (ratio() > 2.05) sound.pulled();
  }
  const hang = G?.track.hanging(G.L), side = hang ? G.track.dir : body.H.x > W - 330 ? -1 : 1, x = body.H.x + side * cfg.noodle.headW * sN * .72;
  const y = Math.min(H - 60, Math.max(8, hang ? body.H.y + body.dim.head * .4 : body.H.y - body.dim.head * .75));
  // 干活时牌子平时收着：刚站起来、人数变了、光标凑到头边才亮
  const crew = brain.who; if (crew !== lastCrew) { lastCrew = crew; crewT = 6; } crewT -= dt;
  near = !!G && Math.hypot(body.H.x - mouse.x, body.H.y - mouse.y) < cfg.noodle.headW * sN * 1.1;
  if (aimTag()) { /* 瞄准仰角/力度牌子 */ }
  else if (ball.on && ball.rally >= 2) { const s2 = body.F.x > W - 260 ? -1 : 1; ui.tag(true, body.F.x + s2 * cfg.sit.bodyW * sS * .52, body.F.y - body.dim.sitH * .82, s2, [buddy ? '传球连击 ' : '颠球连击 ', [String(ball.rally)], ` 次${ballBest ? ` · 最高 ${Math.max(ballBest, ball.rally)}` : ''}`]); }
  else if (G && !G.back) ui.tag(brain.demoT >= 0 || near || crewT > 0, x, y, side, [`${crew}  `, [clock(brain.clock)], ` · ${m.toFixed(2)} 米${near && brain.demoT < 0 ? ' · 点我收起' : ''}`]);
  else if (bubbleTagT > 0 && bubbleScore > 0) { const s2 = body.F.x > W - 260 ? -1 : 1; ui.tag(true, body.F.x + s2 * cfg.sit.bodyW * sS * .52, body.F.y - body.dim.sitH * .82, s2, ['戳泡泡 ', [String(bubbleScore)], ` 个${bubbleBest ? ` · 最高 ${Math.max(bubbleBest, bubbleScore)}` : ''}`]); }
  else ui.tag(!body.grow && body.mode !== 'sit' && body.mode !== 'reach' && !body.act && tagT > 0, x, y, side, [`${cfg.meta?.self || '本喵'} `, [m.toFixed(2)], ` 米${rec > 0 && m > .9 ? ' · 新纪录！' : ''}`]);
  if (body.mode === 'reach' || body.mode === 'held') ui.hush();                 // 玩起来就收掉旧气泡
  if (rideComboOn()) {
    const cr = rideComboRect(), p = ridePair();
    const topY = cr ? cr[1] : p.catHeadTop();
    const mainY = ride.catIsMain ? topY : topY + 28 * size;
    const buddyY = ride.catIsMain ? topY + 28 * size : topY;
    ui.step(dt, p.dragonBody.F.x, mainY, W);
    ui.step2(dt, p.dragonBody.F.x, buddyY, W);
    return;
  }
  const top = body.mode === 'sit' ? skit?.on && skit.top ? skit.top(body, sS) : headTop() : body.H.y - body.dim.head;
  ui.step(dt, body.mode === 'sit' ? body.F.x : body.H.x, top, W);
  buddy?.stepUi(dt);
}
// 人形不变长，不报米数：干活时头边挂个牌子，写谁在忙、忙了多久
function dollLabel(dt) {
  const crew = brain.mood === 'work' ? brain.who : '', side = body.F.x > W - 330 ? -1 : 1, top = headTop();       // 气泡跟着现在这张图的头顶
  if (crew !== lastCrew) { lastCrew = crew; crewT = 6; } crewT -= dt; near = hoverT > 0;
  if (aimTag()) { /* 瞄准仰角/力度牌子 */ }
  else if (ball.on && ball.rally >= 2) ui.tag(true, body.F.x + side * cfg.sit.bodyW * sS * .5, body.F.y - body.dim.sitH * .8, side, [buddy ? '传球连击 ' : '颠球连击 ', [String(ball.rally)], ` 次${ballBest ? ` · 最高 ${Math.max(ballBest, ball.rally)}` : ''}`]);
  else if (bubbleTagT > 0 && bubbleScore > 0) ui.tag(true, body.F.x + side * cfg.sit.bodyW * sS * .5, body.F.y - body.dim.sitH * .8, side, ['戳泡泡 ', [String(bubbleScore)], ` 个${bubbleBest ? ` · 最高 ${Math.max(bubbleBest, bubbleScore)}` : ''}`]);
  else ui.tag(!!crew && body.mode === 'sit' && (near || crewT > 0), body.F.x + side * cfg.sit.bodyW * sS * .5, body.F.y - body.dim.sitH * .8, side, [`${crew}  `, [clock(brain.clock)]]);
  if (body.mode === 'reach' || body.mode === 'held') ui.hush();
  if (rideComboOn()) {
    const cr = rideComboRect(), p = ridePair();
    const topY = cr ? cr[1] : p.catHeadTop();
    ui.step(dt, p.dragonBody.F.x, ride.catIsMain ? topY : topY + 28 * size, W);
    ui.step2(dt, p.dragonBody.F.x, ride.catIsMain ? topY + 28 * size : topY, W);
    return;
  }
  ui.step(dt, body.mode === 'sit' ? body.F.x : body.H.x, top, W);
  buddy?.stepUi(dt);
}
let slept = false;
function frame(dt) { for (let left = dt; left > 1e-6; left -= .25) sim(Math.min(.25, left)); draw(); label(dt); report(); if (slept !== brain.asleep) { slept = brain.asleep; state(); } }

// 省电：画面动多快就画多快。坐着喘气、站着慢慢长一秒最多挪 3 个点，8 帧就看不出断，睡着 6 帧；被逗、在跳、在收回去时满帧
let prev = performance.now(), raf = 0, timer = 0, manual = false;
const calm = () => (body.mode === 'sit' && !body.pull && body.planted && !body.wobbly && Math.abs(body.qv) < .05 || body.grow && !body.grow.back && Math.abs(body.grow.v) < 16 && body.jelly < .3) && !toy.on && !laser.on && !ball.on && !rain.on && !ride.on && spicyT <= 0 && laserPounceT <= 0 && laserConfuseT <= 0 && ballKickT <= 0 && ballCheerT <= 0 && !snack.on && !snackEatPending && !snackEatLoading && !bubbleActive && !skit && !fx.lively && happy <= 0 && brain.demoT < 0 && (!buddy || buddy.calm);
function tick(now) {
  raf = 0; if (manual || document.hidden) return;                                // 熄屏、锁屏、躲起来：一笔都不画
  frame(Math.min(2, Math.max(.001, (now - prev) / 1000))); prev = now;          // 系统有时把定时器压到一秒一两次：时间照真的走，拆成小步算，不然她的钟会越走越慢
  if (calm()) timer = setTimeout(() => tick(performance.now()), brain.asleep ? 160 : 120); else raf = requestAnimationFrame(tick);   // 慢的时候不用 rAF：它会让屏幕时钟按 120 赫兹一直走
}
addEventListener('pagehide', () => sound.silence());
addEventListener('visibilitychange', () => {
  if (document.hidden) sound.silence();
  else { prev = performance.now(); wake(); }
});
function wake() { if (manual || raf || document.hidden) return; clearTimeout(timer); raf = requestAnimationFrame(tick); }
raf = requestAnimationFrame(tick);
let swap = 0;
async function skin(v) {
  sound.cancelInteraction();
  const n = ++swap, c = await loadSkin(gl, v); if (n !== swap) return dropSkin(gl, c);       // 连点两下只认最后一次
  endSkit();
  if (!rideStarting) stopRideImmediate();
  spicyT = 0; laserPounceT = 0; laserConfuseT = 0; ballKickT = 0; ballCheerT = 0;
  snack.clear(); grabSnack = false; snackEatAt = 0; snackEatPending = false; snackWinsMain = snackWinsBuddy = 0; bubbleActive = false; bubbleScore = 0; bubbleTagT = 0;
  if (soon) {
    soon = null;
    brain.busy = false;
  }
  if (body.act) body.sitDown();
  const old = cfg;
  cfg = c;
  applyPersona(c);
  store.set('skin', c.skin);
  build();
  if (rain.on) updateRainHud();
  state();
  wake();
  dropSkin(gl, old);
}
async function setBuddy(v, silent = false) {
  const n = ++buddySwap;
  grabBuddy = false;
  if (!rideStarting) stopRideImmediate();
  if (!v) {
    if (buddy) { buddy.destroy(); buddy = null; }
    snackWinsMain = snackWinsBuddy = 0;
    store.set('buddy', '');
    if (rain.on) updateRainHud();
    state(); wake(); return;
  }
  if (!SKINS.includes(v)) return;
  const c = await loadSkin(gl, v).catch(() => null);
  if (!c) return;
  if (n !== buddySwap) return dropSkin(gl, c);
  if (buddy) buddy.destroy();
  snackWinsMain = snackWinsBuddy = 0;
  buddy = new Buddy(gl, c, size, W, H, body.F.x, silent);
  store.set('buddy', c.skin);
  if (rain.on) updateRainHud();
  state(); wake();
}
const savedBuddy = store.raw('buddy');
if (savedBuddy && SKINS.includes(savedBuddy)) setBuddy(savedBuddy);

window.PET = {
  get body() { return body; }, get buddyNow() { return buddy; }, get toyNow() { return toy; }, get cfg() { return cfg; }, brain, sound,
  stopAgents(who) {
    brain.stopAgents(who);
    lastCrew = '';
    crewT = 0;
    wake();
  },
  agents(l) { brain.agents(l, Date.now() / 1000); }, pointer(x, y) { mouse = { x, y }; if (grabSnack) snack.moveAim(x, y, W, body.floor); if (grabBall) ball.drag(x, y, performance.now(), W, body.floor); if (laser.on) laser.move(x, y); if (rain.on) { rain.movePointer(x, y, .016, W, H); document.body.classList.toggle('rain-sky', rain.inSky(x, y, W, H)); } if (toy.on || laser.on || rain.on || grabSnack || grabBall || fx.soapy || buddy?.fx.soapy || (body.grow && see)) wake(); },
  setSize(v) { size = v; store.set('size', v); build(); state(); wake(); }, home() { if (body.mode === 'sit') { body.halt(); body.F.x = body.wall(W); body.F.y = H - 6; } buddy?.homeBeside(body.F.x); wake(); }, skin, buddy: setBuddy,
  toy(v) { if (v) { sound.init(); stopRideImmediate(); laser.off(); laserPounceT = 0; laserConfuseT = 0; ball.off(); ballKickT = 0; ballCheerT = 0; buddy?.onBallOff(); grabBall = false; if (rain.on) closeRainSilent(); snack.clear(); grabSnack = false; snackEatAt = 0; snackEatPending = false; toy.show(mouse.x < 0 ? W / 2 : mouse.x, mouse.y < 0 ? H / 2 : mouse.y); brain.rest = 0; } else toy.on = false; state(); wake(); },
  laser: setLaser, get laserNow() { return laser; },
  ball: setBall, get ballNow() { return ball; },
  rain: setRain, get rainNow() { return rain; },
  ride: setRide, get rideNow() { return ride; },
  toss: tossSnack, get snackNow() { return snack; },
  cancel: cancelInteractive,
  mute(v) { sound.on = !v; store.set('muted', v); state(); }, 
  grow(v) { if (GROWS.includes(v)) { brain.grow = v; brain.fold = null; store.set('grow', v); state(); wake(); } }, follow(v) { this.grow(v ? 'little' : 'none'); },
  user(still, watching) { const was = brain.away; brain.user(still, watching, Date.now() / 1000); if (was !== brain.away) wake(); },       // 键鼠静了几秒；在放视频 / 演示吗
  demo() { if (cfg.doll) return this.act(); endSkit(); brain.demo(); wake(); },       // 人形不会变长：来个小动作
  act(n, to) { sound.init(); touchT = 12; return act(n ?? pick('any'), to, !!n); }, get acts() { return acts(); }, get skit() { return skit; }, fx, doll,
  manual(v) { manual = v; if (!v) { prev = performance.now(); wake(); } }, frame, look, ratio,
};
sound.init(); state(); post({ type: 'ready' });
