// 只用合成状态测试行为。say 是记录调用的模拟函数，不播放声音。
import { load } from './load.mjs';
const { Brain } = await load('brain.js'), { Track } = await load('grow.js');
let bad = 0; const ok = (n, c, x = '') => { console.log(c ? '  过' : '✗ 没过', n, x); if (!c) bad++; };
const TR = new Track({ x: 1434, floor: 895, w: 1512, half: 32, head: 118, side: 78 }), NAT = 308;
class Fake {                                      // 只会坐和长的身子，瞬间到位
  constructor(x = 1434) { this.mode = 'sit'; this.F = { x, y: 895 }; this.H = { x, y: 0 }; this.w = 1512; this.floor = 895; this.dim = { nat: NAT, sitH: 150, side: 78 }; this.planted = true; this.grow = null; this.stands = 0; this.hops = 0; }
  wall() { return this.F.x > this.w / 2 ? this.w - 78 : 78; }
  hopTo(x, far = 46) { this.hops++; this.F.x += Math.max(-far, Math.min(far, x - this.F.x)); }
  startGrow() { if (this.mode !== 'sit') return false; this.mode = 'grow'; this.stands++; const g = { back: false, track: this.track ?? TR }; Object.defineProperty(g, 'L', { get: () => this.goal ?? NAT }); this.grow = g; return true; }
  stopGrow() { this.mode = 'sit'; this.grow = null; }
  letGo() { this.mode = 'sit'; }
}
const mk = (B = Brain, x) => { const log = [], b = new B({ say: n => { log.push(['说', [].concat(n)[0]]); return true; }, bubble: (...a) => log.push(['泡', a[0], a[1]]) }), f = new Fake(x), toy = { on: false, bob: [0, 0] }; b.wander = 1e9; return { b, f, log, toy }; };
// 时间线：runs = [[开始, 结束, id]]，跑 T 秒；每 2 秒推一次列表
const play = (S, runs, T, each, dt = .5, t0 = 1000) => { for (let t = 0; t < T; t += dt) { if (t % 2 < dt) S.b.agents(runs.filter(r => t >= r[0] && t < r[1] + 600).map(r => ({ id: r[2], who: r[3] ?? 'Codex', start: t0 + r[0], working: t < r[1], end: t0 + r[1] })), t0 + t); S.b.step(dt, S.f, S.toy, 100); each?.(t); } return S; };
const says = S => S.log.filter(l => l[0] === '说').length, pops = S => S.log.filter(l => l[0] === '泡').length;

let S = play(mk(), [[0, 30, 'a'], [60, 95, 'b'], [100, 140, 'c']], 300); ok('一问一答的碎活不起身、不出声', S.f.stands === 0 && !S.log.length);
S = play(mk(), [[0, 100, 'a']], 200); ok('一两分钟的活：站起来，收工只冒泡', S.f.stands === 1 && says(S) === 0 && pops(S) === 1, S.log.join(' '));
S = play(mk(), [[0, 400, 'a']], 500); ok('几分钟的活：收工开口', S.f.stands === 1 && says(S) === 1 && pops(S) === 1, S.log.join(' '));
S = play(mk(), [[0, 200, 'a'], [203, 400, 'b']], 500); ok('收工马上又开工：不坐下再站起', S.f.stands === 1, S.log.join(' '));
S = play(mk(), Array.from({ length: 6 }, (_, i) => [0, 300 + i * 5, 'k' + i]), 700); ok('几秒内接连收工：合起来报', pops(S) <= 3 && says(S) <= 1 && S.f.stands === 1, S.log.join(' '));
S = play(mk(), Array.from({ length: 10 }, (_, i) => [i * 130, i * 130 + 110, 'k' + i]), 1400); ok('连着十个两分钟的活：不开口', says(S) === 0, `站 ${S.f.stands} 泡 ${pops(S)}`);
S = play(mk(Brain, 700), [[0, 200, 'a']], 100); ok('先走到墙边再站', S.f.F.x < 100 && S.f.mode === 'grow', `x ${S.f.F.x} 蹦 ${S.f.hops}`);
S = mk(); play(S, [[0, 900, 'a']], 100); S.f.mode = 'held'; S.f.F.x = 600; S.b.step(.1, S.f, S.toy, 100); S.f.mode = 'sit'; S.f.grow = null; play(S, [[0, 900, 'a']], 20, null, .5, S.b.now - 100); ok('放在屏幕中间也会自己回墙边', S.f.F.x < 100 && S.f.mode === 'grow');
S = mk(); S.b.grow = 'none'; play(S, [[0, 400, 'a']], 500); ok('选"不变长"：不站起来，收工照样报', S.f.stands === 0 && pops(S) === 1, S.log.join(' '));
S = mk(); S.b.user(0, true); play(S, [[0, 400, 'a']], 500, () => S.b.user(999, true)); ok('在放视频：不长也不出声', says(S) === 0 && S.f.goal <= NAT * .85, S.log.join(' '));
S = mk(); S.b.agents([{ id: 'a', who: 'Codex', start: 0, working: true }], 500); S.b.step(.1, S.f, S.toy, 9); S.b.agents([{ id: 'a', who: 'Codex', start: 0, working: false, end: 600 }], 600); S.f.stopGrow = () => { S.f.mode = 'x'; }; for (let i = 0; i < 9; i++) S.b.step(1, S.f, S.toy, 9); S.b.agents([], 5000); S.f.mode = 'sit'; S.f.grow = null; S.b.step(.1, S.f, S.toy, 9); ok('合盖 / 躲起来期间的旧消息不补报', !S.b.news && !pops(S), S.log.join(' '));

// 真身子：五个 Agent 接力不断，一直有人在干活
{
  const { Body } = await load('body.js'), body = new Body({ nat: NAT, sitH: 150, half: 32, head: 118, side: 78 }); body.setWorld(1512, 895);
  const S = mk(), B = S.b, T0 = 1000, runs = Array.from({ length: 60 }, (_, i) => [i * 97 - 400, i * 97 + 85, 'r' + i]); let t = 0, still = 0;     // 每 97 秒有一个收工，任何时候都有四五个在忙
  const go = (secs, idle, f) => { for (const end = t + secs; t < end; t += .05) { if (Math.round(t / .05) % 40 === 0) B.agents(runs.filter(r => t >= r[0] && t < r[1] + 60).map(r => ({ id: r[2], who: 'Codex', start: T0 + r[0], working: t < r[1], end: T0 + r[1] })), T0 + t); still = idle ? still + .05 : 0; if (!idle || Math.round(t) % 20 === 0) B.user(still); B.step(.05, body, S.toy, 100); for (let i = 0; i < 12; i++) body.step(.05 / 12); f?.(); } };
  const L = () => body.grow?.L ?? 0, cap = NAT * .85 + 6; let mx = 0, mn = 9e9;
  go(1500, false, () => { mx = Math.max(mx, L()); mn = Math.min(mn, B.working().length); }); ok('5 个接力不断、有人在用电脑：一直不超过封顶', mx > NAT * .55 && mx <= cap && mn >= 4, `最长 ${mx.toFixed(0)}，封顶 ${cap.toFixed(0)}，最少 ${mn} 个在忙`);
  mx = 0; go(178, true, () => { mx = Math.max(mx, L()); }); ok('才走开不到 3 分钟：还不长', mx <= cap, mx.toFixed(0));
  mx = 0; let cut = 0, prev = 0; go(420, true, () => { mx = Math.max(mx, L()); if (L() < prev - .5) cut++; prev = L(); }); ok('人走开了：慢慢长起来', mx > NAT * 1.6, `最长 ${mx.toFixed(0)}`); ok('有人收工就缩一截', cut > 0 && pops(S) > 10, `泡 ${pops(S)} 说 ${says(S)}`);
  // 没人收工的话能一直长到倒挂
  runs.length = 0; runs.push([t - 50, 1e9, 'long']); go(700, true); const far = L(), hang = body.grow.track.hanging(far); still = 0; B.user(0); let back = 0; go(4, false, () => { if (L() > cap) back += .05; });
  ok('长到倒挂', hang, far.toFixed(0)); ok('一动键鼠：2 秒内收回', back > 0 && back < 2 && body.mode === 'grow', back.toFixed(2) + ' 秒');
  B.tuck(); go(1.5, false); ok('点一下头：收起来坐下', body.mode === 'sit'); mx = 0; go(1200, true, () => { mx = Math.max(mx, L()); }); ok('这一轮不再长', mx === 0);
  runs[0][1] = t; runs.push([t, 1e9, 'next']); go(200, false); ok('那几个活干完了，下一轮照常站', body.mode === 'grow');
  B.grow = 'free'; go(700, false); ok('选"随便长"：有人在也长', L() > NAT * 2, L().toFixed(0));
}
S = mk(); S.b.demo(); for (let i = 0; i < 180; i++) S.b.step(.1, S.f, S.toy, 9); ok('快进演示走得完、会报信', S.f.stands === 1 && S.f.mode === 'sit' && S.log.at(-1)?.[0] === '说', S.log.join(' '));

// Antigravity 到达 45 秒时需要下一次原生采样确认。短活、失败或退出由外壳静默移除。
{
  const sample = mk();
  const run = { id: 'ant', who: 'Antigravity', start: 1000, working: true };
  const advance = seconds => {
    for (let index = 0; index < seconds * 10; index++) {
      sample.b.step(.1, sample.f, sample.toy, 100);
    }
  };
  sample.b.agents([run], 1044);
  advance(2);
  sample.b.agents([], 1046);
  advance(10);
  ok('Antigravity 44.5 秒已结束，46 秒轮询前不误站、不报信', sample.f.stands === 0 && sample.log.length === 0);
  sample.b.agents([{ ...run, start: 1100 }], 1146);
  advance(1);
  ok('Antigravity 收到满 45 秒的活跃状态才站', sample.f.stands === 1);
  sample.b.agents([], 1300);
  advance(10);
  ok('Antigravity 长任务撤下不报成功', sample.f.mode === 'sit' && sample.log.length === 0);
}

{
  const { b, f, log, toy } = mk();
  const turn = { id: 'quiet', who: 'Antigravity', start: 1000, working: true };
  const tick = seconds => {
    for (let step = 0; step < seconds * 10; step++) b.step(.1, f, toy, 100);
  };
  b.agents([turn], 1001);
  b.agents([{ ...turn, working: null }], 1014);
  tick(60);
  ok('安静不等于收工，也不会事后假开工', f.stands === 0 && log.length === 0 && !b.working().length);
  b.agents([turn], 1080);
  tick(2);
  ok('重新确认活跃后恢复原长任务', f.stands === 1 && b.live > 80);
  b.agents([{ ...turn, working: null }], 1093);
  tick(9);
  ok('工作中信号中断，静默坐下', f.mode === 'sit' && log.length === 0 && !b.working().length);
  b.agents([{ ...turn, working: false, end: 1105 }], 1105);
  tick(9);
  ok('安静后有明确的正常结束才报信', log.filter(item => item[0] === '泡').length === 1);
}

// Mixed and already-deferred reports must survive a change in selection.
for (const phase of ['batch', 'news']) {
  const { b, f, toy, log } = mk();
  const pair = ['Codex', 'Claude Code'].map((who, i) => ({ who, id: who, start: 1000 + i * 550, working: true }));
  b.agents(pair, 1590);
  b.agents(pair.map(run => ({ ...run, working: false, end: 1610 })), 1610);
  if (phase === 'news') {
    f.planted = false;
    b.step(7, f, toy, 0);
    f.planted = true;
  }
  b.stopAgents('Codex');
  ok(phase + ' 只撤掉目标，另一家使用自己的时长', b[phase]?.n === 1 && b[phase]?.dur === 60);
  b.step(8, f, toy, 0);
  ok(phase + ' 剩余短任务只冒一次气泡', log.length === 1 && log[0][1] === 'Claude Code 干完啦！');
}
{
  const { b, f, toy, log } = mk();
  const runs = ['Codex', 'Antigravity', 'Claude Code'].map((who, i) => ({ who, id: who, start: 1000 + i, working: true }));
  b.agents(runs, 1450);
  b.step(.1, f, toy, 0);
  b.stopAgents('Antigravity');
  ok('关一路保留其他来源起点和姿势', b.runs.size === 2 && b.live >= 450 && f.mode === 'grow');
  b.agents([{ ...runs[0], working: false, end: 1500 }, runs[2]], 1500);
  b.stopAgents('Codex');
  b.step(1, f, toy, 0);
  ok('停用后不在另一路忙碌时抢报', !log.length && b.live === 499 && b.runs.size === 1);
  b.stopAgents();
  b.step(10, f, toy, 0);
  ok('全部停止无待报、计时或任务残留', !log.length && !b.batch && !b.news && !b.runs.size && f.mode === 'sit');
  b.agents([{ ...runs[2], working: false, end: 1511 }], 1511);
  b.step(8, f, toy, 0);
  ok('重新勾选后只见旧结束事件不报信', !log.length);
}

for (const doll of [true, false]) {
  const { b, f, toy } = mk();
  b.doll = doll;
  const old = { id: 'a', who: 'Codex', start: 300, working: true };
  const young = { id: 'b', who: 'Claude Code', start: 994, working: true };
  b.agents([old, young], 1000);
  b.step(.1, f, toy, 0);
  b.stopAgents('Codex');
  b.step(.1, f, toy, 0);
  ok((doll ? '人形' : '长条') + '撤销长任务，不让六秒任务继承工作状态',
    b.live === 6 && b.secs === null && !b.mood && f.mode === 'sit');
  b.step(40, f, toy, 0);
  ok('本地过线仍不能起身', b.secs === null);
  b.agents([young], 1040);
  b.step(.1, f, toy, 0);
  ok('确认新任务达到门槛后才工作', b.secs !== null && (doll ? b.mood === 'work' : f.mode === 'grow'));
}
{
  const element = () => ({
    style: {}, classList: { toggle() {} }, children: [{}, {}], offsetWidth: 20, offsetHeight: 20,
    replaceChildren(...nodes) { this.items = nodes; },
  });
  const say = element(), tag = element();
  globalThis.document = { getElementById: id => id === 'tag' ? tag : say, createElement: element };
  const { ui } = await load('ui.js');
  const { f, toy } = mk();
  const b = new Brain({ bubble: ui.bubble, say: () => false, cancelReports: ui.removeReports });
  b.doll = true;
  const jobs = ['Codex', 'Claude Code', 'Antigravity'].map(who => ({ id: who, who, start: 300, working: true }));
  b.agents(jobs, 1000);
  b.agents([{ ...jobs[0], working: false, end: 1001 }, jobs[1], jobs[2]], 1001);
  b.step(.1, f, toy, 0);
  ui.step(.1, 80, 50, 200);
  const line = () => say.children[1].textContent;
  ok('分批收工，原有两家在忙', line().includes('还有 2'));
  b.stopAgents('Antigravity');
  ok('撤销一家，气泡人数立即更新', line().includes('还有 1'));
  b.stopAgents('Claude Code');
  ok('撤销最后一家忙碌来源，保留收工提醒，清除人数',
    say._on && !line().includes('还有') && say.children[0].textContent.includes('Codex'));
  ui.tag(true, 0, 0, 1, ['Codex', ['0:01']]);
  b.stopAgents();
  ok('关闭后清除隐藏气泡、牌子与文字缓存', !say._on && say.children.every(n => n.textContent === '') &&
    !tag._on && !tag._txt && !tag.items.length);
  ui.bubble('临时提醒', '2 分钟', .1);
  ui.step(.2, 60, 60, 200);
  ok('到期气泡也清空文字', say.children.every(n => n.textContent === ''));
  delete globalThis.document;
}
for (const [stop, received, expected] of [[1060, 1062, 60], [1060, 1300, null], [undefined, 1062, null], [1044.5, 1046, null]]) {
  const { b, f, toy, log } = mk();
  const turn = { id: 'queued', who: 'Codex', working: true, start: 1000 };
  b.agents([turn], 1001);
  b.agents([{ ...turn, working: false, end: stop }], received);
  const duration = b.batch?.dur ?? null;
  b.step(8, f, toy, 0);
  ok('按事件时间判定收工 ' + stop + '，轮询 ' + received, duration === expected &&
    (expected === null ? log.length === 0 : log.length === 1 && log[0][2].startsWith('1 分 0 秒')));
}
process.exit(bad ? 1 : 0);
