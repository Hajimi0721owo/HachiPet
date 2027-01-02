// 米数牌、报信气泡（含双宠同屏时的第二只气泡）
const $ = id => document.getElementById(id);
const tag = $('tag'), say = $('say'), say2 = $('say2');
let left = 0, left2 = 0, revise = null, box1 = null;
// 没变就不碰页面：每碰一次都要重排
const once = (el, k, v, f) => { if (el[k] !== v) { el[k] = v; f(v); } };
const put = (el, x, y, ax = 0, ay = 0) => once(el, '_at', `translate(${Math.round(x)}px,${Math.round(y)}px) translate(${ax}%,${ay}%)`, v => { el.style.transform = v; });
const show = (el, on) => once(el, '_on', on, v => el.classList.toggle('on', v));

function clearBubble() {
  left = 0;
  revise = null;
  box1 = null;
  show(say, false);
  say.children[0].textContent = '';
  say.children[1].textContent = '';
}
function clearBubble2() {
  left2 = 0;
  if (!say2) return;
  show(say2, false);
  say2.children[0].textContent = '';
  say2.children[1].textContent = '';
}
function clearTag() {
  show(tag, false);
  if (!tag._txt) return;
  tag._txt = '';
  tag.replaceChildren();
}

export const ui = {
  get busy() { return left > 0; },
  get busy2() { return left2 > 0; },
  bubble(big, small, secs, update = null) { revise = update; say.children[0].textContent = big; say.children[1].textContent = small; left = secs; },
  hush() { if (left > 0) clearBubble(); },
  bubble2(big, small, secs) { if (!say2) return; say2.children[0].textContent = big; say2.children[1].textContent = small; left2 = secs; },
  hush2() { if (left2 > 0) clearBubble2(); },
  removeReports(who) {
    clearTag();
    if (!revise || left <= 0) return;
    const text = revise(who);
    if (text === undefined) return;
    if (text) [say.children[0].textContent, say.children[1].textContent] = text;
    else clearBubble();
  },
  // 气泡跟着她的头顶，不出屏幕
  step(dt, x, y, W) {
    if (left <= 0) { box1 = null; return; }
    left -= dt;
    if (left <= 0) return clearBubble();
    show(say, true);
    const w = say.offsetWidth / 2 + 8, h = say.offsetHeight;
    const bx = Math.min(W - w, Math.max(w, x)), by = Math.max(h + 12, y - 12);
    box1 = { x: bx, y: by, w, h };
    put(say, bx, by, -50, -100);
  },
  // 搭档的气泡：如果两只靠得太近且同时说话，自动错开高度避免遮挡
  step2(dt, x, y, W) {
    if (!say2 || left2 <= 0) return;
    left2 -= dt;
    if (left2 <= 0) return clearBubble2();
    show(say2, true);
    const w = say2.offsetWidth / 2 + 8, h = say2.offsetHeight;
    let bx = Math.min(W - w, Math.max(w, x)), by = Math.max(h + 12, y - 12);
    if (box1 && Math.abs(bx - box1.x) < w + box1.w - 8 && Math.abs(by - box1.y) < Math.max(h, box1.h) + 8) {
      by = Math.max(h + 12, box1.y - box1.h - 12);
    }
    put(say2, bx, by, -50, -100);
  },
  tag(on, x, y, side, parts) {
    if (!on) return clearTag();
    show(tag, true);
    once(tag, '_txt', parts.join('|'), () => tag.replaceChildren(...parts.map(p => { if (typeof p === 'string') return p; const b = document.createElement('b'); b.textContent = p[0]; return b; })));
    put(tag, x, y, side < 0 ? -100 : 0);
  },
};
