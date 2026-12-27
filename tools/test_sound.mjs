// 声音：音频停着时不攒、恢复后不补播、同时最多三个音效；拖她时的台词隔多久说一句。假的音频引擎和假的钟，不出声
import { readFileSync } from 'node:fs';
let bad = 0;
const ok = (n, c, x = '') => {
  console.log(c ? '  过' : '✗ 没过', n, x);
  if (!c) bad++;
};
const src = 'data:text/javascript,' + encodeURIComponent(readFileSync(new URL('../web/sound.js', import.meta.url), 'utf8')) + '#';
const { Brain } = await import('data:text/javascript,' + encodeURIComponent(readFileSync(new URL('../web/brain.js', import.meta.url), 'utf8')));
Math.random = () => 0; // 不让随机碰巧选中不同台词掩盖重复
const TIME = { pop_a: 1, pop_b: 1.28, poke_a: 1.67, panic_a: 1.65 };
let T = 0, timers = [], C, id = 0, round = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => T } });
const real = setImmediate;
globalThis.setTimeout = (f, ms) => {
  timers.push({ at: T + ms, f, id: ++id });
  return id;
};
globalThis.clearTimeout = i => { timers = timers.filter(t => t.id !== i); };
globalThis.fetch = async u => ({ ok: true, arrayBuffer: async () => u.match(/(\w+)\.m4a/)[1] });
const param = () => ({
  log: [],
  setValueAtTime(v) { this.log.push(v); },
  linearRampToValueAtTime(v) { this.log.push(v); },
  exponentialRampToValueAtTime(v) { this.log.push(v); }
});
class Node {
  constructor(c, kind) {
    this.c = c;
    this.kind = kind;
    this.gain = param();
    this.frequency = param();
    this.end = Infinity;
  }
  connect(n) {
    this.to = n;
    return n;
  }
  start(t = 0) {
    this.from = Math.max(t, this.c.currentTime);
    if (this.buffer) this.end = this.from + this.buffer.duration;
    this.at = T;
    this.c.played.push(this);
  }
  stop(t = 0) { this.end = Math.min(this.end, Math.max(t, this.c.currentTime)); }
}
// lag：叫醒要几毫秒；stuck：怎么叫都不醒；frozen：说自己在走，钟却不动
globalThis.AudioContext = class {
  constructor() {
    C = this;
    this.state = 'suspended';
    this.currentTime = 0;
    this.played = [];
    this.lag = 10;
    this.wakes = [];
    this.destination = {};
  }
  resume() { return new Promise(r => this.wakes.push({ at: T + this.lag, r })); }
  async suspend() { this.set('suspended'); }
  set(s) {
    if (s !== this.state) {
      this.state = s;
      this.onstatechange?.();
    }
  }
  createGain() { return new Node(this, 'gain'); }
  createOscillator() { return new Node(this, 'blip'); }
  createBufferSource() { return new Node(this, 'line'); }
  async decodeAudioData(n) { return { name: n, duration: TIME[n] ?? 2 }; }
  tick(dt) {
    if (!this.stuck) {
      const w = this.wakes.filter(w => w.at <= T);
      this.wakes = this.wakes.filter(w => w.at > T);
      if (w.length) {
        this.set('running');
        w.forEach(w => w.r());
      }
    }
    if (this.state === 'running' && !this.frozen) this.currentTime += dt / 1000;
    for (const n of this.played) if (!n.over && n.end <= this.currentTime) {
      n.over = true;
      n.onended?.();
    }
  }
};
const go = async (ms, dt = 10) => {
  for (let t = 0; t < ms; t += dt) {
    T += dt;
    C?.tick(dt);
    const due = timers.filter(x => x.at <= T);
    timers = timers.filter(x => x.at > T);
    due.forEach(x => x.f());
    await new Promise(r => real(r));
  }
};
let speaker;
const fresh = async () => {
  timers = [];
  C = null;
  const module = await import(src + ++round);
  const sound = module.sound;
  const bubble = () => { };
  // 保留旧声音接口，方便在修复前后的版本上做对照。
  speaker = module.createSpeakingBrain?.(Brain, bubble) ??
    new Brain({ say: (names, options) => sound.say(names, options), bubble });
  sound.on = true;
  sound.init();
  await go(200);
  return sound;
};
const lifted = s => s.lifted ? s.lifted() : s.say(['pop_a', 'pop_b'], { gap: 9 }), pulled = s => s.pulled ? s.pulled() : s.say('panic_a', { own: 14 }), poked = s => s.poked ? s.poked() : s.say('poke_a', { gap: 12 });
const lift = async s => {
  s.pop();
  lifted(s);
  await go(400);
  s.boing();
  await go(700);
}, heard = (from = 0, kind) => C.played.slice(from).filter(n => n.end > n.from + .001 && (!kind || n.kind === kind));
const pile = list => Math.max(0, ...list.map(a => list.filter(b => b.from <= a.from && b.end > a.from + 1e-6).length));       // 同一刻最多几个一起响

{ // 引擎无法唤醒时连着拎 12 次，再恢复
  const s = await fresh();
  await lift(s);
  await go(5000);
  C.stuck = true;
  C.set('suspended');
  const n = C.played.length;
  for (let i = 0; i < 12; i++) await lift(s);
  ok('音频停着时连拎 12 次：一声都不攒', C.played.length === n, `攒了 ${C.played.length - n} 声`);
  await go(1200);
  C.stuck = false;
  C.wakes = [];
  C.set('running');
  await go(1500);
  ok('恢复以后不补播', heard(n).length === 0, `响了 ${heard(n).length} 声`);
  s.pop();
  await go(100);
  ok('恢复以后再碰她：照常出声', heard(n).length === 1);
}
{
  const s = await fresh();
  s.boing();
  lifted(s);
  await go(50);
  C.stuck = true;
  C.set('suspended');
  const t = C.currentTime;
  await go(2000);
  C.stuck = false;
  C.wakes = [];
  C.set('running');
  await go(300);
  ok('说到一半被停掉：恢复后不接着说', C.played.every(n => n.end <= t + .011), C.played.map(n => n.end.toFixed(2)).join(' '));
}
{ // 引擎说自己在走，其实钟没动
  const s = await fresh();
  s.pop();
  await go(500);
  C.frozen = true;
  const n = C.played.length;
  for (let i = 0; i < 12; i++) await lift(s);
  C.frozen = false;
  await go(20);
  const left = C.played.slice(n).filter(x => x.end > x.from + .001).length;
  ok('说在走、钟却不动：也不攒', left === 0, `恢复时响 ${left} 声`);
  await go(200);
  const k = C.played.length;
  s.pop();
  await go(20);
  ok('钟又走了：照常出声', C.played.length === k + 1);
}
for (const [lag, blips, lines, name] of [[14, 1, 1, '平时叫醒只要十几毫秒：音效和台词都不丢'], [600, 0, 1, '叫醒用了 0.6 秒：音效作废，台词还说'], [2500, 0, 0, '叫醒用了 2.5 秒：都作废，不迟到']]) {
  const s = await fresh();
  s.hop();
  await go(6000);
  ok('（静 3 秒后引擎停了）', C.state === 'suspended');
  C.lag = lag;
  const n = C.played.length;
  s.pop();
  lifted(s);
  await go(3500);
  ok(name, heard(n, 'blip').length === blips && heard(n, 'line').length === lines, `音效 ${heard(n, 'blip').length}，台词 ${heard(n, 'line').length}`);
}
{
  const s = await fresh();
  s.hop();
  await go(6000);
  const said = s.say(['done_a', 'done_b'], { force: true });
  await go(300);
  ok('静了很久以后收工：报信台词照说', said && heard(0, 'line').length === 1);
}
{
  const s = await fresh();
  s.hop();
  await go(6000);
  C.lag = 400;
  lifted(s);
  s.say('hug_a', { force: true });
  await go(3000);
  ok('等着叫醒时又来一句要紧的：只说要紧的', heard(0, 'line').map(n => n.buffer.name).join() === 'hug_a', heard(0, 'line').map(n => n.buffer.name).join());
}
{
  const s = await fresh();
  s.hop();
  await go(6000);
  C.lag = 200;
  lifted(s);
  s.pop();
  s.on = false;
  const n = C.played.length;
  await go(1000);
  ok('等着叫醒时点了静音：不出声', C.played.length === n);
}
{
  const s = await fresh();
  for (let i = 0; i < 10; i++) s.pop();
  await go(30);
  ok('同一刻来十个音效：只响三个', heard().length === 3, `${heard().length} 个`);
  await go(300);
  s.pop();
  await go(20);
  ok('响完了又能响', heard().length === 4);
}
{
  const s = await fresh();
  for (let i = 0; i < 60; i++) {
    [() => s.pop(), () => s.boing(), () => s.hop(), () => s.zip()][i * 7 % 4]();
    await go(40);
  }
  ok('乱响一气：同时最多三个', pile(heard(0, 'blip')) <= 3, `最多 ${pile(heard(0, 'blip'))} 个`);
}
{ // 音量音色没变
  const s = await fresh(), a = [];
  for (const name of ['pop', 'hop', 'boing', 'zip']) {
    const index = C.played.length;
    s[name]();
    await go(20);
    const tone = C.played[index];
    a.push(tone ? [tone.type, ...tone.frequency.log, ...tone.to.gain.log, +(tone.end - tone.from).toFixed(2)].join(' ') : '未播放');
    await go(580);
  }
  ok('平时的音量、音色不变', a.join('|') === 'sine 260 980 0 0.2 0.001 0.13|sine 330 470 0 0.05 0.001 0.09|triangle 720 170 0 0.16 0.001 0.3|triangle 300 1500 0 0.1 0.001 0.4' && C.played[0].to.to.gain.value === .7, a.join('|'));
}
{ // 反复拎三分钟，中间还戳她、把她拉很长
  const s = await fresh();
  await go(1000);
  ok('头一回拎：说一句', lifted(s) === true);
  await go(1500, 20);
  for (let i = 0; T < 1e9 && i < 120; i++) {
    s.pop();
    lifted(s);
    await go(300, 20);
    if (i % 2) pulled(s);
    await go(700, 20);
    s.boing();
    if (i % 5 === 4) poked(s);
    await go(500, 20);
  }
  const L = heard(0, 'line').map(n => [n.buffer.name, n.at / 1000, n.buffer.duration]), pops = L.filter(l => l[0].startsWith('pop')), gaps = pops.slice(1).map((l, i) => l[1] - pops[i][1]), rest = L.slice(1).map((l, i) => l[1] - L[i][1] - L[i][2]), len = (T - C.played[0].at) / 1000;
  ok('拎起来那句：至少隔 40 秒', gaps.length >= 2 && Math.min(...gaps) >= 40, `${len | 0} 秒里 ${pops.length} 次，最短隔 ${Math.min(...gaps).toFixed(1)} 秒`);
  ok('不连着两次说同一句', pops.every((l, i) => !i || l[0] !== pops[i - 1][0]), pops.map(l => l[0]).join(' '));
  ok('戳她、拉太长、拎起来：三种不挤在一起', Math.min(...rest) >= 12, `一共 ${L.length} 句，前一句说完到下一句最短 ${Math.min(...rest).toFixed(1)} 秒`);
  ok('戳她、拉太长也还会说', L.some(l => l[0] === 'poke_a') && L.some(l => l[0] === 'panic_a'), L.map(l => `${l[0]}@${l[1] | 0}`).join(' '));
}
{
  const sound = await fresh();
  C.frozen = true;
  sound.pop();
  lifted(sound);
  await go(1000); // 没有第二个请求帮忙清掉积压
  C.frozen = false;
  await go(200);
  ok('只拎一次，钟冻住又恢复：没有音源入场', C.played.length === 0);
  lifted(sound);
  await go(30);
  ok('没说出口的第一句不吃掉下一次机会', heard(0, 'line').length === 1 && C.played.at(-1)?.at > T - 40);
}
{
  const sound = await fresh();
  lifted(sound);
  await go(100);
  C.frozen = true;
  const time = C.currentTime;
  await go(1000);
  C.frozen = false;
  await go(100);
  ok('说到一半钟冻住，无新输入也会停掉', C.played.length === 1 && C.played[0].end <= time + .001);
}
{
  const sound = await fresh();
  C.stuck = true;
  C.set('suspended');
  sound.pop();
  lifted(sound);
  await go(50);
  C.stuck = false;
  await go(200);
  ok('外部中断后快速恢复也不补播拖动声', C.played.length === 0);
}
{
  const sound = await fresh();
  await go(3500);
  C.stuck = true;
  for (let i = 0; i < 12; i++) {
    sound.pop();
    lifted(sound);
    await go(120);
  }
  C.stuck = false; // 直接放行原先未完成的 resume，不清回调，不先等台词作废
  await go(300);
  ok('连续拖动不能延长唤醒期限，刚松手就恢复也安静', C.played.length === 0);
  await lift(sound);
  ok('旧请求作废后重新拎，啵和台词都能响', heard(0, 'line').length === 1 && heard(0, 'blip').length === 3);
}
{
  const sound = await fresh();
  await go(3500);
  C.lag = 100;
  for (let i = 0; i < 12; i++) { sound.pop(); lifted(sound); }
  await go(200);
  ok('正常唤醒时连续拎，只保留一声啵和一句台词', heard(0, 'blip').length === 1 && heard(0, 'line').length === 1);
}
for (const mode of ['静音再打开', '切皮肤', '页面隐藏']) {
  const cancel = sound => {
    if (mode === '静音再打开') { sound.on = false; sound.on = true; }
    if (mode === '切皮肤') sound.cancelInteraction?.();
    if (mode === '页面隐藏') sound.silence?.();
  };
  const sound = await fresh();
  await go(3500);
  C.lag = 180;
  sound.boing();
  lifted(sound);
  await go(50);
  cancel(sound);
  await go(500);
  ok(mode + '：未唤醒的台词、弹簧和尾音全部作废', C.played.length === 0);
  const before = C.played.length;
  sound.boing();
  await go(60);
  cancel(sound);
  await go(350);
  ok(mode + '：已响第一声也不再补尾音', C.played.length === before + 1);
}
{
  const sound = await fresh();
  sound.boing();
  await go(350);
  const notes = heard(0, 'blip');
  ok('正常弹簧有两声，尾音音高和时差保留', notes.length === 2 &&
    notes[1].frequency.log.join() === '190,330' && Math.abs(notes[1].at - notes[0].at - 150) <= 20);
}
{
  const sound = await fresh();
  await go(3500);
  C.lag = 600;
  lifted(sound);
  await go(650);
  const first = heard(0, 'line')[0];
  await go(39700);
  const early = lifted(sound);
  await go(400);
  C.lag = 10;
  lifted(sound);
  await go(750);
  const voices = heard(0, 'line');
  ok('唤醒耗时不抵扣 40 秒，按实际开口算', first && !early && voices.length === 2 &&
    voices[1].at - first.at >= 40000 && first.buffer.name !== voices[1].buffer.name);
}
const report = (dur = 700, demo = false) => {
  speaker.t = T / 1000;
  speaker.now = speaker.t;
  speaker.tell({ n: 1, who: 'Codex', dur, at: speaker.now, demo }, '');
};
for (const source of ['Codex', 'Claude Code', undefined]) {
  await fresh();
  await go(3500);
  C.lag = 400;
  report();
  await go(100);
  speaker.stopAgents(source);
  await go(500);
  ok('音频唤醒中停用 ' + (source || '全部') + ' 不串报信', heard(0, 'line').length === (source === 'Claude Code' ? 1 : 0));
}
for (const [remaining, expected] of [[50, null], [240, 'done_a'], [700, 'long_a']]) {
  await fresh();
  await go(3500);
  C.lag = 400;
  speaker.now = 1000;
  const parts = [
    { who: 'Codex', dur: 700, n: 1, at: 1000 },
    { who: 'Claude Code', dur: remaining, n: 1, at: 1000 },
  ];
  speaker.tell({ n: 2, who: 'Codex', dur: 700, at: 1000, parts }, '');
  await go(100);
  speaker.stopAgents('Codex');
  await go(500);
  const lines = heard(0, 'line').map(node => node.buffer.name);
  ok('唤醒中撤销长任务，剩余 ' + remaining + ' 秒按自身时长报信',
    expected ? lines.length === 1 && lines[0] === expected : !lines.length, lines.join(','));
}
{
  await fresh();
  speaker.now = 1000;
  const parts = [
    { who: 'Codex', dur: 700, n: 1, at: 1000 },
    { who: 'Claude Code', dur: 240, n: 1, at: 1000 },
  ];
  speaker.tell({ n: 2, dur: 700, at: 1000, parts }, '');
  await go(100);
  speaker.stopAgents('Codex');
  await go(500);
  const lines = heard(0, 'line');
  ok('撤销时停止已不适用的长台词，不补播第二句',
    lines.length === 1 && lines[0].buffer.name === 'long_a' && lines[0].end - lines[0].from <= .11);
}

for (const reason of ['醒得太慢', '静音', '时钟冻结', '被替换']) {
  const sound = await fresh();
  await go(3500);
  C.lag = reason === '醒得太慢' ? 1200 : 80;
  C.frozen = reason === '时钟冻结';
  const previous = speaker.voiceAt;
  report();
  const immediate = speaker.voiceAt;
  if (reason === '静音') { sound.on = false; sound.on = true; }
  if (reason === '被替换') sound.say('hug_a', { force: true });
  await go(1500);
  C.frozen = false;
  await go(100);
  ok(reason + '：未播出的报信不扣冷却', immediate === previous && speaker.voiceAt === previous &&
    !heard(0, 'line').some(node => node.buffer.name === 'long_a'));
  report();
  await go(20);
  ok(reason + '：下一次真报信仍能说', heard(0, 'line').at(-1)?.buffer.name === 'long_a' && speaker.voiceAt > previous);
}
{
  const sound = await fresh();
  await go(3500);
  C.lag = 400;
  const previous = speaker.voiceAt;
  report(400);
  await go(300);
  sound.cancelInteraction?.();
  const waiting = speaker.voiceAt;
  speaker.t += .4;
  await go(150);
  ok('切皮肤保留报信，开口才记时间', waiting === previous && speaker.voiceAt === speaker.t &&
    heard(0, 'line')[0]?.buffer.name === 'done_a');
  report(400);
  await go(100);
  ok('已播出的报信仍有原来的冷却', heard(0, 'line').length === 1);
}
{
  await fresh();
  const previous = speaker.voiceAt;
  report(5400, true);
  await go(100);
  ok('快进演示仍说原台词，不消耗真实报信冷却', speaker.voiceAt === previous && heard(0, 'line')[0]?.buffer.name === 'long_a');
}
{
  timers = [];
  C = null;
  globalThis.petKeepAudioActive = true;
  const { sound } = await import(src + ++round);
  delete globalThis.petKeepAudioActive;
  sound.on = false;
  sound.init();
  await go(3500);
  sound.init();
  ok('Linux 静音启动和拖动不打开音频设备', C === null);
  sound.on = true;
  await go(4000);
  ok('Linux 出声后空闲不反复挂起音频', sound.loaded === 10 && sound.state === 'running');
  sound.hop();
  await go(100);
  ok('Linux 开启声音后可以播放', C?.played.length === 1);
  sound.on = false;
  sound.init();
  sound.hop();
  await go(100);
  ok('Linux 再次静音时不播放', C?.played.length === 1);
}
process.exit(bad ? 1 : 0);
