// 人形（不变长的皮肤）：拎多高、甩多快都不变长；松手坐好；蹦着够玩偶；干活敲电脑、走开偷懒、回来就藏
import { load } from './load.mjs';
const { Body } = await load('body.js'), { Brain } = await load('brain.js'), { Doll } = await load('doll.js'); let bad = 0; const ok = (n, c, x = '') => { console.log(c ? '  过' : '✗ 没过', n, x); if (!c) bad++; };
const dim = { nat: 124, sitH: 150, half: 40, head: 95, side: 85, crown: 0, doll: true }, dt = 1 / 240, W = 1512, FLOOR = 895;
const mk = (x = 700) => { const b = new Body(dim); b.setWorld(W, FLOOR); b.F.x = x; return b; }, calm = { happy: 0, blink: 1, time: 0 };
const brain = said => { const r = new Brain({ say: n => (said.push(n), true), bubble: (a, c) => said.push(a + c) }); r.doll = true; return r; };
{
  const b = mk(), d = new Doll(), r = brain([]), seen = new Set(); b.grab(700, 820); let most = 0, jump = 0, px = 0;
  for (let i = 0; i < 240 * 9; i++) {
    const t = i * dt; b.drag(700 + (t > 2 ? Math.sin(t * 7) * 420 : 0), t < 1 ? 820 - t * 500 : 320); b.step(dt); d.step(dt, b); if (b.mode !== 'held') continue;
    most = Math.max(most, b.size); if (px) jump = Math.max(jump, Math.abs(b.F.x - px)); px = b.F.x; seen.add(d.look(b, r, calm));
  }
  ok('拎到半空再使劲甩，身子一直不变长', most < dim.nat * 1.001, `最长 ${most.toFixed(1)}，自然 ${dim.nat}`); ok('悬空时会蹬腿', seen.has('held_a') && seen.has('held_b'), [...seen].join(' ')); ok('脚跟得上，不闪', jump < 40, `一步最多 ${jump.toFixed(1)}`);
  b.release(); let t = 0, long = 0, low = -1e9; while (b.mode !== 'sit' && t < 6) { b.step(dt); long = Math.max(long, b.size); low = Math.max(low, b.F.y); t += dt; }
  ok('从半空松手：掉下来坐好', b.mode === 'sit' && b.F.y === FLOOR && low <= FLOOR + .5, `${t.toFixed(2)} 秒，路上最长 ${long.toFixed(0)}`); ok('掉的时候也没拉长多少', long < dim.nat * 1.05, `最长 ${long.toFixed(0)}`);
}
{ const b = mk(), d = new Doll(); b.grab(700, 820); b.drag(700, 700); for (let i = 0; i < 480; i++) { if (i === 200) b.drag(700, 800); b.step(dt); d.step(dt, b); } ok('手放低：脚踩着地，用站着的图', b.planted && d.look(b, brain([]), calm) === 'stand', `身长 ${b.size.toFixed(0)}`); b.release(); let t = 0; while (b.mode !== 'sit' && t < 3) { b.step(dt); t += dt; } ok('站着松手：蹲下坐好', b.mode === 'sit' && t < 1.2, `${t.toFixed(2)} 秒`); }
const paw = 150;
for (const [n, up, want] of [['玩偶举在头顶一点，蹦起来抱到', dim.nat + paw + 50, true], ['玩偶就在脸前面，直接抱到', 210, true], ['玩偶放地上，蹦过去抱到', 60, true], ['举得太高，够不着也不变长', 640, false]]) {
  const said = [], b = mk(500), r = brain(said), toy = { on: true, bob: [900, FLOOR - up] }; let long = 0, high = 0, t = 0;
  while (t < 9 && r.hug <= 0) { r.step(1 / 60, b, toy, paw); for (let i = 0; i < 4; i++) { b.step(dt); if (b.mode === 'reach') long = Math.max(long, b.size); high = Math.max(high, FLOOR - b.F.y); } t += 1 / 60; }
  ok(n, r.hug > 0 === want && long <= dim.nat * 1.02, `${t.toFixed(1)} 秒，跳了 ${high.toFixed(0)}，最长 ${long.toFixed(0)}`);
}
{
  const said = [], b = mk(), r = brain(said), d = new Doll(), toy = { on: false }, go = (s, f) => { for (let i = 0; i < s * 10; i++) { f?.(); r.step(.1, b, toy, paw); for (let k = 0; k < 24; k++) b.step(dt); d.step(.1, b); } }, look = () => d.look(b, r, calm);
  r.now = 1000; const run = w => r.agents([{ id: 'a', who: 'Claude', working: w, start: 1000, end: w ? undefined : r.now }], r.now);
  r.user(0); run(true); go(30); ok('刚开工 30 秒：先不管', r.mood === null, look()); go(20);
  ok('未收到新信号，不靠本地时钟假开工', r.mood === null);
  run(true);
  go(.2);
  ok('干满 45 秒：坐着敲电脑，不站起来', r.mood === 'work' && b.mode === 'sit' && look().startsWith('work'), look());
  r.grow = 'none'; go(1); ok('长度选「不变长」也照样敲电脑', r.mood === 'work'); r.grow = 'little';
  r.user(200); go(1); ok('你走开了：偷懒', look().startsWith('lazy')); r.user(0); go(.3); ok('你一回来：赶紧藏，还嘴硬', look() === 'hide' && said.some(s => s.includes('没有在偷懒')), said.join('|'));
  go(3); ok('藏好了接着敲', r.mood === 'work'); run(false); go(8); ok('收工：报信，回到坐着', r.mood === null && said.some(s => s.includes('干完啦')) && look() === 'sit', look());
  go(45); r.user(200); go(1); ok('没有 Agent，你走开也偷懒', look().startsWith('lazy')); r.user(0); go(1); ok('回来：藏', look() === 'hide'); go(4); ok('然后好好坐着', r.mood === null && look() === 'sit', look()); ok('全程没站起来长', b.mode === 'sit' && !b.grow);
  ok('不说「都长这么长了」', !said.includes('long_a'));
}
{ const b = mk(), r = brain([]), d = new Doll(), seen = []; b.hopTo(760); for (let i = 0; i < 240; i++) { b.step(dt); d.step(dt, b); const l = d.look(b, r, calm); if (l !== seen.at(-1)) seen.push(l); } ok('走一步：站起来迈，再坐下', seen.join() === 'stand,sit', seen.join(' ')); }
{ // 反应：戳、摸、甩
  const d = new Doll(); ok('戳三下还笑', ![0, .4, .8].some(t => d.poke(t))); ok('三秒半里第四下：闹别扭', d.poke(1.2) && d.face === 'pout'); ok('隔得久就不烦', ![10, 14, 18, 22, 26].some(t => d.poke(t)));
  const pass = new Doll(); let hit = false; for (let i = 0; i < 40; i++) hit ||= pass.rub(500 + i * 8, i * .02); ok('光标只是路过：不算摸头', !hit);
  const rub = new Doll(); hit = false; for (let i = 0; i < 60; i++) hit ||= rub.rub(700 + Math.sin(i * .5) * 30, i * .02); ok('来回蹭：害羞', hit && rub.face === 'shy');
  for (const [n, hard, want] of [['拎起来慢慢挪个地方：不晕', 0, false], ['拎着使劲来回甩：放下来头晕', 1, true]]) {
    const b = mk(), d = new Doll(), r = brain([]); b.grab(700, 820); for (let i = 0; i < 240 * 4; i++) { const t = i * dt; b.drag(hard ? 700 + Math.sin(t * 8) * 260 : 700 + t * 60, 380); b.step(dt); d.step(dt, b); } const spun = d.spun; b.release(); let got = false; for (let i = 0; i < 240 * 4; i++) { b.step(dt); if (d.step(dt, b) === 'dizzy') got = d.look(b, r, calm) === 'dizzy'; } ok(n, got === want, `甩了 ${spun.toFixed(1)}`);
  }
}
{ // 小特效：会自己消失，个数有上限；泡泡碰到才破
  const { Fx } = await load('fx.js'), f = new Fx(); for (let i = 0; i < 30; i++) f.confetti(500, 500); ok('彩纸再多也有上限', f.list.length <= 90, f.list.length); f.hearts(4); f.dust(1, 1); for (let i = 0; i < 60 * 5; i++) { f.step(1 / 60, 500, 500); f.rows(); } ok('五秒后都散干净，不一直费电', !f.on, f.list.length);
  f.soap(300, 300); for (let i = 0; i < 30; i++) f.step(1 / 60, 0, 0); const p = f.list[0]; ok('光标离得远：不破', f.touch(p.X + 80, p.Y) === 0); ok('碰到就破', f.touch(p.X, p.Y) === 1); ok('破过的不再算', f.touch(p.X, p.Y) === 0); f.mark('dots'); f.list = f.list.filter(p => p.k === 'dots'); ok('干活时的省略号不用满帧', f.on && !f.lively);
}
{ // 新动作：每条都会演完，图名和特效名都对得上
  const { SKITS, Skit } = await load('skits.js'); for (const n of ['doze', 'game', 'magic', 'blow', 'spin', 'stretch']) { const b = mk(), k = new Skit(n, {}), cues = [], seen = new Set(); let t = 0, big = 0; while (!k.step(1 / 60, b, { bubble() {} }, c => cues.push(c)) && t < 20) { t += 1 / 60; seen.add(k.look); big = Math.max(big, k.snot); for (let i = 0; i < 4; i++) b.step(dt); } ok(`${n} 演完`, t < SKITS[n].secs + .1 && cues.length >= (SKITS[n].cues?.length ?? 0), `${t.toFixed(1)} 秒 图 ${[...seen].join('/')} 特效 ${cues.length}${big ? ' 鼻涕泡最大 ' + big.toFixed(0) : ''}`); }
}
process.exit(bad ? 1 : 0);
