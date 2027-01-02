// 运行实际的 pet.js，只替换绘图、声音和浏览器时钟。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from './load.mjs';

const { sound } = await load('sound.js');
sound.init = () => {};
const drawing = new Proxy({}, { get: () => () => drawing });
const element = () => ({ style: {}, classList: drawing, children: [{}, {}], getContext: () => drawing, replaceChildren() {} });
const events = {}, frames = new Map(), timers = new Map();
let id = 1, now = 0;
Object.assign(globalThis, {
  window: globalThis, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
  document: { body: element(), createElement: element, getElementById: element, hidden: false },
  addEventListener(name, fn) { events[name] = fn; },
  Path2D: class { constructor() { return drawing; } }, DOMMatrix: class { rotate() { return this; } },
  Image: class { set src(value) { this.onload(); } },
  fetch: async path => ({ json: () => JSON.parse(readFileSync(new URL('../web/' + path, import.meta.url), 'utf8')) }),
  performance: { now: () => now },
  requestAnimationFrame(fn) { frames.set(id, fn); return id++; },
  cancelAnimationFrame(key) { frames.delete(key); },
  setTimeout(fn, delay) { timers.set(id, { fn, delay }); return id++; },
  clearTimeout(key) { timers.delete(key); },
});
await load('pet.js');
function advance() {
  now += 16;
  const callbacks = [...frames.values()];
  frames.clear();
  for (const fn of callbacks) fn(now);
}
function fireTimer() {
  const [key, { fn, delay }] = timers.entries().next().value;
  timers.delete(key);
  now += delay;
  fn();
}
function pending(label, count, delays = []) {
  assert.deepEqual([frames.size, [...timers.values()].map(t => t.delay)], [count, delays], label);
}

advance();
pending('坐着时只用慢定时器', 0, [120]);
PET.brain.idle = 241;
fireTimer();
pending('睡着后慢定时器切到 160 毫秒', 0, [160]);
PET.home();
PET.home();
pending('连续唤醒替换慢定时器', 1);
PET.pointer(630, 180);
for (let round = 0; round < 3; round++) {
  PET.toy(true);
  PET.pointer(640 + 10 * round, 180);
  advance();
  PET.toyNow.still = 180;
  advance();
  assert.equal(PET.toyNow.on, false);
  pending('帧内收起逗猫棒只排一次', 1);
}
PET.manual(true);
pending('手动模式取消动画帧', 0);
id = 0;
PET.manual(false);
PET.setSize(1);
pending('编号为 0 的动画帧也算已排队', 1);
advance();
pending('恢复后只排一个慢定时器', 0, [120]);
document.hidden = true;
events.visibilitychange();
PET.home();
pending('隐藏期间取消定时器、忽略唤醒', 0);
document.hidden = false;
now += 30000;
events.visibilitychange();
const before = PET.brain.t;
advance();
assert.ok(PET.brain.t - before < .02, '恢复时不补算隐藏的时间');
pending('恢复可见后回到慢定时器', 0, [120]);
Math.random = () => 0;
PET.user(55, false);
PET.brain.fun = -1;
fireTimer();
pending('自主动作唤醒后不再额外排慢定时器', 1);
console.log('动画单次调度、暂停和恢复通过');
