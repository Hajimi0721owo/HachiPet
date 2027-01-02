// 物理冒烟测试：node tools/test_body.mjs
import { load } from './load.mjs';
const { Body } = await load('body.js');
const { Viewport } = await load('viewport.js');
const mk = () => { const b = new Body({ nat: 240, sitH: 150, half: 32, head: 118 }); b.F.x = 700; b.setWorld(1400, 900); return b; };
const run = (b, s, f) => { let mx = 0, mn = 1e9; for (let i = 0; i < s * 240; i++) { f?.(i / 240); b.step(1 / 240); mx = Math.max(mx, b.len); mn = Math.min(mn, b.len); for (const v of [b.H.x, b.H.y, b.F.x, b.F.y, b.q]) if (!Number.isFinite(v)) throw new Error('NaN'); } return [mn, mx]; };
let bad = 0; const ok = (n, c, x = '') => { console.log(c ? '  过' : '✗ 没过', n, x); if (!c) bad++; };
const settle = (b, max = 4) => { let t = 0; while (b.mode !== 'sit' && t < max) { b.step(1 / 240); t += 1 / 240; } return t; };

let b = mk(); b.grab(700, 830); b.drag(702, 828); run(b, .3); b.release(); ok('轻点不变长', b.mode === 'sit');
b = mk(); b.grab(700, 830); run(b, .5, t => b.drag(700, 830 - t * 700)); ok('往上拎变长条', b.mode === 'held', b.events.join());
run(b, 1); ok('提起来脚就离地，不粘地', !b.planted && b.len < 1.3 * 240, `len ${b.len.toFixed(0)} 离地 ${(b.floor - b.F.y).toFixed(0)}`);
run(b, 1.5, t => b.drag(700, Math.max(150, 480 - t * 600))); run(b, 2);
ok('慢慢举高不会一直抻着', b.len < 330 && !b.planted, `len ${b.len.toFixed(0)} 脚离地 ${(b.floor - b.F.y).toFixed(0)}`);
let far = 0; { const c = mk(); c.grab(700, 830); far = run(c, .6, t => c.drag(700, Math.max(130, 830 - t * 3500)))[1]; } ok('猛地一拉：拉得很长', far > 560, `len ${far.toFixed(0)}`);
b.release(); let t = settle(b); ok('松手能坐回去', b.mode === 'sit' && t < 2, t.toFixed(2) + 's');
const q = []; for (let i = 0; i < 480; i++) { b.step(1 / 240); q.push(b.q); } ok('坐下会 Q 弹再停', Math.min(...q) < .85 && Math.abs(q.at(-1) - 1) < .03, `最扁 ${Math.min(...q).toFixed(2)} 末 ${q.at(-1).toFixed(3)}`);
b = mk(); b.grab(700, 830); run(b, .4, t => b.drag(700, 830 - t * 900)); run(b, 1.2, t => b.drag(700 - t * 400, 470)); run(b, 1.5);
ok('横着拖会跟过来', Math.abs(b.F.x - b.H.x) < 90, `H ${b.H.x.toFixed(0)} F ${b.F.x.toFixed(0)}`);
run(b, 2, t => b.drag(300 + 500 * Math.sin(t * 14), 200 + 150 * Math.cos(t * 9))); const l = b.len; b.release(); t = settle(b);
ok('乱甩不会坏', l < 1500 && b.mode === 'sit', `len ${l.toFixed(0)} ${t.toFixed(2)}s`);
b = mk(); b.grab(700, 830); run(b, .3, t => b.drag(700, 830 - t * 350)); b.release(); t = settle(b); ok('刚拎起就松手也能坐下', b.mode === 'sit' && t < 1.2, t.toFixed(2) + 's');
b = mk(); b.hopTo(500); run(b, .6); ok('小跳一步', b.planted && b.F.x < 670 && b.F.x > 640, b.F.x.toFixed(0));
b = mk(); b.F.x = 1100; b.startGrow(); b.goal = 3000; run(b, 8); ok('长过屏幕顶、倒挂', b.grow.track.hanging(b.grow.L), 'L ' + b.grow.L.toFixed(0)); b.stopGrow(); t = settle(b); ok('收工卷回来坐好', b.mode === 'sit' && t < 1.2 && b.planted, t.toFixed(2) + 's');
b = mk(); b.reach(900, 300); run(b, 1.5, () => b.reach(900, 300)); ok('够得到逗猫棒', Math.hypot(b.H.x - 900, b.H.y - 300) < 30, `${b.H.x.toFixed(0)},${b.H.y.toFixed(0)}`); b.letGo(); t = settle(b); ok('不玩了坐下', b.mode === 'sit' && t < 1.2, t.toFixed(2) + 's');
// 滑：推着走、甩出去、撞边
const push = (b, v, s) => { const x = b.F.x; b.grab(x, 830); run(b, s, t => b.drag(x + v * t, 830)); return b; };
b = mk(); b.F.x = 300; push(b, 900, .4); ok('坐着横拖：贴着地滑，不变长条', b.mode === 'sit' && b.planted && b.F.x > 550, `${b.mode} ${b.F.x.toFixed(0)}`); ok('滑的时候身子朝反方向歪', b.shear < -.1, b.shear.toFixed(2));
run(b, .5); ok('手停了就到位', Math.abs(b.F.x - 660) < 6, b.F.x.toFixed(0)); b.release(); run(b, 1); ok('慢慢放手不乱滑', Math.abs(b.F.x - 660) < 8 && !b.thrown, b.F.x.toFixed(0));
b = mk(); b.F.x = 200; push(b, 1200, .3); b.release(); const x1 = b.F.x; run(b, 3); ok('甩出去接着滑，自己停', b.F.x - x1 > 250 && b.F.vx === 0 && !b.wobbly && b.events.includes('stop'), `滑了 ${(b.F.x - x1).toFixed(0)}`);
b = mk(); push(b, 2400, .2); b.release(); far = 0; run(b, 3, () => far = Math.max(far, b.F.x)); ok('撞到屏幕边会弹回来', b.events.includes('bump') && far < 1361 && b.F.x < far - 40, `最远 ${far.toFixed(0)} 停 ${b.F.x.toFixed(0)}`);
b = mk(); b.grab(700, 830); run(b, .5, t => b.drag(700 + 4 * Math.sin(t * 40), 830)); b.release(); run(b, .5); ok('手抖四个点不算拖', Math.abs(b.F.x - 700) < .5, b.F.x.toFixed(1));
b = mk(); b.F.x = 200; push(b, 1200, .3); b.release(); b.step(1 / 240); ok('还在滑就不起身', !b.startGrow() && !b.play('roll')); b.grab(b.F.x, 830); run(b, .4); ok('滑着能一把按住', Math.abs(b.F.vx) < 5 && b.mode === 'sit', b.F.vx.toFixed(1)); b.release(); run(b, 1.5); ok('停稳了能站起来', b.startGrow());
b = mk(); b.grab(700, 830); run(b, .4, t => b.drag(700, 830 - t * 900)); run(b, .5, t => b.drag(700 + 700 * t, 470)); run(b, .02); far = 0; run(b, 2, () => far = Math.max(far, b.F.x)); ok('拎着横拖：脚会甩过头再荡回来', far > 1090, `手在 1050，脚到 ${far.toFixed(0)}`);
b = mk(); b.grab(700, 830); run(b, .4, t => b.drag(700, 830 - t * 900)); run(b, .3, t => b.drag(700 + 900 * t, 470)); run(b, .25); const swing = b.F.vx; b.release(); run(b, 2); ok('手停了、脚还在荡时松手：原地坐好，不算甩', Math.abs(swing) > 150 && !b.events.includes('stop') && Math.abs(b.F.x - 970) < 70, `脚速 ${swing.toFixed(0)}，手在 970，坐在 ${b.F.x.toFixed(0)}`);
{ let slip = 0; for (let i = 0; i < 80; i++) for (const far of [46, 200]) { const c = mk(), dt = 1 / (200 + i * 1.3); c.hopTo(700 + far, far); for (let t = 0; t < .7; t += dt) c.step(dt); if (c.F.vx || c.F.y !== c.floor || !c.play('slinky')) slip++; } ok('小跳落地就站稳，不会接着滑（步长有长有短）', slip === 0, `160 次里滑走 ${slip} 次`); }
for (const doll of [false, true]) { const c = new Body({ nat: doll ? 90 : 240, sitH: 150, half: 32, head: 118, doll }); const x = doll ? 900 : 980; c.F.x = x; c.setWorld(1400, 900); c.grab(x, 830); run(c, .4, t => c.drag(x, 830 - t * 650)); run(c, .25, t => c.drag(x + 1500 * t, 570)); c.release(); let px = c.F.x, pv = 0, jerk = 0, most = 0; for (let i = 0; i < 180; i++) { for (let k = 0; k < 4; k++) c.step(1 / 240); const v = c.F.x - px; if (c.F.x > 1300) jerk = Math.max(jerk, Math.abs(v - pv)); pv = v; px = c.F.x; most = Math.max(most, px); } ok(`${doll ? '人形' : '长条'}甩在半空撞边：软着停，不顶死`, most > 1326 && most < 1359.5 && jerk < 13, `最远 ${most.toFixed(0)}，一帧最多变 ${jerk.toFixed(1)}`); }
{ const one = n => { const c = mk(); c.F.x = 200; c.grab(200, 830); for (let i = 1; i <= n * .3; i++) { c.drag(200 + 1200 * i / n, 830); for (let k = 0; k < 240 / n; k++) c.step(1 / 240); } c.release(); for (let i = 0; i < 720; i++) c.step(1 / 240); return c.F.x; }, p = one(60), q = one(120); ok('60 和 120 赫兹滑得一样远', Math.abs(p - q) < 25, `${p.toFixed(0)} / ${q.toFixed(0)}`); }
// 两块屏拼接处不能触发单屏的左右限位，也不能把双脚吸到上一屏的地面。
const view = new Viewport([
  [[0, 0, 1400, 906], [0, 0, 1400, 906]],
  [[1400, 0, 1200, 850], [1400, 0, 1200, 850]],
]);
b = mk(); b.grab(720, 830); b.drag(1399, 830);
view.drag(b, { x: 1399, y: 830 }); run(b, 1);
const beforeSeam = b.F.x;
b.drag(1401, 830); run(b, .5);
ok('横跨屏缝两点，保留抓取偏移', Math.abs(beforeSeam - 1379) < 1 && Math.abs(b.F.x - beforeSeam - 2) < 1);
const beforeDrop = b.F.x, mouse = { x: 1401, y: 830 };
const target = view.drop(b, mouse, {}); b.release();
ok('失焦时按最后的光标位置选屏', target === 1 && mouse.x === 1 && b.floor === 844);
ok('贴着屏缝松手位置连续', Math.abs(1400 + b.F.x + b.landing.x - beforeDrop) < .01);
run(b, 1); ok('松手后收回目标工作区', !b.landing && b.F.x >= 40 && b.F.x < 1200);
b.grab(100, 810);
ok('屏幕之间的空白不切换工作区', view.drop(b, mouse, { x: 1401, y: 880 }) === null && b.w === 1200);
b.release();
b = mk(); b.grab(700, 830); b.drag(700, 1); run(b, 1);
const footY = b.F.y;
b.drag(700, -1); b.dragBounds(0, 1400, -6); run(b, 1 / 60);
ok('向上跨屏不吸附到新地面', Math.abs(b.H.y - 1) < 2 && Math.abs(b.F.y - footY) < 10);
b.dropAt(0, 800, 1400, 794); b.release(); run(b, 3);
ok('向上跨屏松手后在新地面坐下', b.mode === 'sit' && b.F.y === 794 && !b.landing);
b = mk(); b.grab(700, 830); b.drag(700, 910); b.dragBounds(0, 1400, 1700); run(b, .4);
ok('向下跨屏拎起', b.mode === 'held' && Math.abs(b.H.y - 910) < 1 && b.F.y < 1600);
// WebKit 和 GTK 可能相差一帧。匀速拖动时，视口不能突然比桌宠移动得更远。
const pan = new Viewport([[[0, 0, 2800, 1800], [0, 0, 2800, 1800]]], true);
b = mk(); b.grab(700, 830);
let maxStep = 0, visible = true;
for (let i = 0; i <= 600; i++) {
  const step = Math.min(i, 600 - i);
  b.F.x = 700 + step * 5;
  b.F.y = 500 + step * 3;
  const { viewX, viewY } = pan;
  pan.follow(b, false, 1400, 900);
  maxStep = Math.max(maxStep, Math.abs(pan.viewX - viewX), Math.abs(pan.viewY - viewY));
  visible &&= pan.left <= b.F.x && b.F.x < pan.left + 1400 &&
    pan.top <= b.F.y - b.dim.sitH && b.F.y < pan.top + 900;
}
ok('长距离往返拖动保持可见，视口不跳变', visible && maxStep <= 5, '最大平移 ' + maxStep);
// 主屏在右下方，左上屏有顶部任务栏，右上屏有左侧任务栏。
const layout = [
  [[960, 720, 1080, 800], [960, 720, 1080, 760]],
  [[0, 0, 960, 720], [0, 20, 960, 700]],
  [[960, 0, 1080, 720], [1000, 0, 1040, 720]],
];
for (const moving of [false, true]) {
  const desktop = new Viewport(layout, moving);
  const ground = moving ? 754 : 760;

  b = mk(); b.setWorld(1080, desktop.floor());
  ok('工作区落点与视口模式匹配', b.floor === ground && desktop.local(970, 730).x === 10);
  for (const [x, y, index, floor] of [[480, 350, 1, 694], [1540, 300, 2, 714], [1450, 1100, 0, ground]]) {
    b.grab(b.F.x, b.F.y - 70);
    const pointer = desktop.local(x, y);
    b.drag(pointer.x, pointer.y);
    desktop.drag(b, { x, y }); run(b, 1);
    const before = b.H.x + desktop.offsetX;
    const selected = desktop.drop(b, pointer, { x, y });
    const dx = Math.abs(b.H.x + desktop.offsetX - before);
    b.release(); run(b, 3);
    desktop.update(b.landing);
    ok((moving ? '移动' : '固定') + '视口往返跨屏 ' + index + '，原点和任务栏正确', selected === index && dx < .01 &&
      b.mode === 'sit' && b.F.y === floor && desktop.local(x, y).x === pointer.x);
  }
  desktop.follow(b, false, moving ? 1080 : 2040, moving ? 800 : 1520);
  ok('视口平移与模式匹配', moving ? desktop.viewX > 0 : desktop.viewX === 0 && desktop.viewY === 0);
}
const desktop = new Viewport(layout);
const event = { isTrusted: true, screenX: -30, screenY: 40, clientX: 930, clientY: 50 };
ok('移动视口使用屏幕坐标，固定视口使用窗口坐标', pan.point(event).x === -30 && desktop.point(event).x === 930);
ok('合成事件使用窗口坐标', pan.point({ ...event, isTrusted: false }).x === 930);
process.exit(bad ? 1 : 0);
