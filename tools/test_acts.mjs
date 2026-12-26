// 滚圈圈、弹簧步：不钻地、不出屏幕、不断开、演完坐好、中途能拎走
import { load } from './load.mjs';
const { Body } = await load('body.js'); let bad = 0; const ok = (n, c, x = '') => { console.log(c ? '  过' : '✗ 没过', n, x); if (!c) bad++; };
const mk = (x, w = 1512) => { const b = new Body({ nat: 292, sitH: 150, half: 31, head: 116, side: 78, crown: 124 }); b.setWorld(w, 895); b.F.x = x; return b; }, dt = 1 / 240;
for (const [n, name] of [['滚圈圈', 'roll'], ['弹簧步', 'slinky']]) for (const [side, to, w] of [[78, 0, 1512], [-78, 1512, 1512], [700, 700, 1512], [78, 0, 1280], [78, 0, 2560]]) {
  const near = name === 'slinky' ? 240 : 78, from = side === 78 ? w - near : side === -78 ? near : side;       // 弹簧步起步前会先往里蹦到离边 240
  const b = mk(from, w); if (!b.play(name, to)) { ok(n + ' 起不来', false); continue; }
  let low = -1e9, l = 1e9, r = -1e9, t = 0, jump = 0, prev = null;
  while (b.mode === 'act' && t < 40) {
    b.step(dt); t += dt; if (!b.act) break; const L = b.act.L;
    for (let i = 0; i <= 20; i++) { const [x, y, , c] = b.act.at(L * i / 20), e = y + Math.sqrt(Math.max(0, 1 - c * c)) * 31; low = Math.max(low, e); l = Math.min(l, x); r = Math.max(r, x); }
    const m = b.act.at(L / 2); if (prev) jump = Math.max(jump, Math.hypot(m[0] - prev[0], m[1] - prev[1])); prev = m;
  }
  ok(`${n} 屏宽 ${w}，${from}→${to}`, b.mode === 'sit' && b.F.y === 895 && low <= 896 && l > 20 && r < w - 20 && jump < 16, `${t.toFixed(1)} 秒，左右 ${l.toFixed(0)}–${r.toFixed(0)}，最低 ${low.toFixed(1)}，一步最多挪 ${jump.toFixed(1)}，坐在 ${b.F.x.toFixed(0)}`);
}
{ const b = mk(1434); b.play('roll', 0); for (let i = 0; i < 500; i++) b.step(dt); b.grab(b.H.x, b.H.y); b.drag(b.H.x, 300); for (let i = 0; i < 240; i++) b.step(dt); const held = b.mode === 'held'; b.release(); for (let i = 0; i < 900; i++) b.step(dt); ok('滚到一半被拎走，松手坐好', held && b.mode === 'sit' && !b.act); }
// 换图的那种：演得完、图都对得上、泡泡不会越积越多
{
  const { SKITS, Skit } = await load('skits.js'), { readFileSync } = await import('node:fs');
  for (const skin of ['anime', 'tang', 'human']) {
    const cfg = JSON.parse(readFileSync(new URL(`../web/art/${skin}/art.json`, import.meta.url), 'utf8'));
    for (const [name, c] of Object.entries(cfg.skits ?? {}).filter(([, c]) => !c.pack)) {
      ok(`${skin} ${name} 左右差不多对称，靠墙不会切掉`, Math.abs(c.cx - c.w / 2) < c.bodyW * .05, `中线 ${c.cx}，画布 ${c.w}`);
      const b = mk(1434), says = [], s = new Skit(name, c), used = new Set(); s.need = 150; let t = 0, most = 0, done = false, lo = 9, hi = 0;
      while (!done && t < 30) { done = s.step(1 / 60, b, { bubble: x => says.push(x) }); for (let i = 0; i < 4; i++) b.step(dt); t += 1 / 60; if (s.on) used.add(s.look); most = Math.max(most, s.foam.length); lo = Math.min(lo, b.q); hi = Math.max(hi, b.q); }
      ok(`${skin} ${name}`, done && b.mode === 'sit' && [...used].sort().join() === [...c.images].sort().join() && most < 16 && lo > .6 && hi < 1.35 && says.length === (SKITS[name].say ? 1 : 0), `${t.toFixed(1)} 秒，图 ${[...used].join(' ')}，泡泡最多 ${most}，压扁 ${lo.toFixed(2)}–${hi.toFixed(2)}`);
    }
  }
}
// 跳舞：图包对得上、时长、踩拍子、命中框、边放边解、坏图
{
  const { openDance } = await load('dance.js'), { readFileSync } = await import('node:fs'), file = n => readFileSync(new URL('../web/' + n, import.meta.url)), cfg = JSON.parse(file('art/tang/art.json')).skits.dance;
  const info = JSON.parse(file('art/tang/dance.json')), bins = Array.from({ length: Math.ceil(info.size.length / info.part) }, (_, i) => file(`art/tang/dance${i}.bin`)), bin = Buffer.concat(bins), s = 150 / 1209, off = info.size.reduce((a, n) => (a.push(a.at(-1) + n), a), [0]);
  ok('图包：每张都是 WebP，长度对得上', bins.every((b, i) => b.length === off[Math.min(info.size.length, (i + 1) * info.part)] - off[i * info.part]) && off.at(-1) === bin.length && info.size.every((n, i) => bin.toString('latin1', off[i], off[i] + 4) === 'RIFF' && bin.toString('latin1', off[i] + 8, off[i] + 12) === 'WEBP' && bin.readUInt32LE(off[i] + 4) + 8 === n), `${info.size.length} 张，${(bin.length / 1e6).toFixed(2)} MB`);
  ok('不超过 6 MB', bin.length + file('art/tang/dance.json').length < 6e6); ok('时间表一直往前，短版首尾都有图', info.at.every((a, i) => !i || a > info.at[i - 1]) && info.at[0] === 0 && info.short.every(f => info.at.includes(f)) && info.short[0] % info.beat === 0 && info.shape.length === info.at.length);
  let live = 0, most = 0, made = 0, broken = -1; const gl = { refill: t => t ?? {}, g: { deleteTexture() {} } };
  let gone = '-'; globalThis.fetch = async u => { if (u.endsWith(gone)) return { ok: false }; const b = file(u); return { ok: true, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
  globalThis.createImageBitmap = async () => { if (made++ === broken) throw new Error('坏图'); most = Math.max(most, ++live); return { close() { live--; } }; };
  const run = async (full, x, skip = 0) => {
    const b = mk(x), d = await openDance(gl, 'tang', 'dance', cfg, full), beats = [], r = { l: 1e9, r: -1e9, low: 0, n: 0, big: 0, area: 0, jump: 0 }; d.need = Math.max(cfg.cx, cfg.w - cfg.cx) * s + 4; let t = 0, done = false, was = null, f = 1 / 60;
    while (!done && t < 40) {
      f = skip && t > 5 && t < 5.1 ? skip : 1 / 60; done = d.step(f, b, null, () => beats.push(d.t)); for (let i = 0; i < 4; i++) b.step(dt); await new Promise(k => setImmediate(k)); t += f; if (!d.on || done) continue;
      const H = d.hits(b, s), top = d.top(b, s); for (const [x, y, w, h] of H) { r.l = Math.min(r.l, x); r.r = Math.max(r.r, x + w); r.low = Math.max(r.low, y + h); r.area += w * h; } r.big += cfg.w * cfg.h * s * s; if (was) r.jump = Math.max(r.jump, Math.abs(top - was)); was = top;
    } d.close(); return { ...r, t, done, beats };
  };
  for (const [name, full, x, lo, hi] of [['完整一段', true, 700, 21, 24], ['自己跳的短版', false, 700, 7, 10], ['贴着墙', false, 1438, 7, 10.5]]) {
    const r = await run(full, x), g = r.beats.slice(1).map((v, i) => v - r.beats[i]);
    ok('跳舞 ' + name, r.done && r.t > lo && r.t < hi && r.l > 0 && r.r < 1512 && r.low <= 901 && live === 0 && most <= 7 && r.area < r.big * .6 && g.every(v => Math.abs(v - info.beat / info.fps) < .02), `${r.t.toFixed(1)} 秒，${r.beats.length} 拍，左右 ${r.l.toFixed(0)}–${r.r.toFixed(0)}，最低 ${r.low.toFixed(0)}，能点的占大方块 ${(r.area / r.big * 100).toFixed(0)}%，同时解开最多 ${most} 张`);
  }
  { const r = await run(true, 700, 2); ok('卡了两秒也接得上', r.done && r.t < 24 && live === 0); }
  { made = 0; broken = 60; const r = await run(true, 700); ok('中途有图坏了：坐回去', r.done && r.t < 5 && live === 0, r.t.toFixed(1) + ' 秒'); }
  { made = 0; broken = -1; gone = 'dance2.bin'; const r = await run(true, 700); gone = '-'; ok('跳到一半有一包读不到：坐回去', r.done && r.t > 4 && r.t < 9 && live === 0, r.t.toFixed(1) + ' 秒'); }
  { made = 0; broken = 0; const r = await openDance(gl, 'tang', 'dance', cfg, true).then(() => 1, () => 0); ok('第一张就坏：不开演', r === 0 && live === 0); }
}
process.exit(bad ? 1 : 0);
