const SKIT_VOICES = ['eat_a', 'bath_a', 'stretch_a', 'spin_a', 'doze_a', 'game_a', 'magic_a', 'blow_a'];
const BUDDY_VOICES = ['visit_a', 'win_a', 'lose_a', 'cuddle_a', 'laser_a', 'laser_paw_a'];
const FISH_VOICES = [...SKIT_VOICES, ...BUDDY_VOICES];
const DOLL_VOICES = [...SKIT_VOICES, 'shy_a', 'pout_a', 'dizzy_a', 'hide_a', ...BUDDY_VOICES];
export const SKINS = ['anime', 'tang', 'human', 'gpt', 'gpt_doll', 'gpt_human', 'fish'];   // 原版 / 糖猫 / 人形 / 龙娘 / 龙娘（人形） / 龙娘（礼服） / 大肥鱼
export const SKIN_META = {
  anime: { name: '原版', self: '本喵', toyName: '逗猫棒', catchMsg: '抓到大肥鱼了！', voiceDir: 'voice', voiceExtra: DOLL_VOICES },
  tang: { name: '糖猫玩偶', self: '本喵', toyName: '逗猫棒', catchMsg: '抓到大肥鱼了！', voiceDir: 'voice', voiceExtra: DOLL_VOICES },
  human: { name: '人形', self: '本喵', toyName: '逗猫棒', catchMsg: '抓到大肥鱼了！', voiceDir: 'voice', voiceExtra: DOLL_VOICES },
  gpt: { name: '龙娘', self: '本龙', toyName: '逗龙棒', catchMsg: '抓到溏心蛋了！', voiceDir: 'voice/gpt', voiceExtra: DOLL_VOICES },
  gpt_doll: { name: '龙娘（人形）', self: '本龙', toyName: '逗龙棒', catchMsg: '抓到溏心蛋了！', voiceDir: 'voice/gpt', voiceExtra: DOLL_VOICES },
  gpt_human: { name: '龙娘（礼服）', self: '本龙', toyName: '逗龙棒', catchMsg: '抓到溏心蛋了！', voiceDir: 'voice/gpt', voiceExtra: DOLL_VOICES },
  fish: { name: '大肥鱼', self: '本鱼', toyName: '逗鱼棒', catchMsg: '抓到白米饭了！', voiceDir: 'voice/fish', voiceExtra: FISH_VOICES },
};
const image = (skin, n) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(`缺图 ${skin}/${n}`)); i.src = `art/${skin}/${n}.png`; });

// 全部加载好再一起换上，中途不会露出半套；cfg.tex 是贴图表
export async function loadSkin(gl, skin) {
  if (!SKINS.includes(skin)) skin = SKINS[0];
  const cfg = await (await fetch(`art/${skin}/art.json`)).json(), imgs = await Promise.all(cfg.images.map(n => image(skin, n)));
  return { ...cfg, skin, meta: SKIN_META[skin] ?? SKIN_META.anime, tex: Object.fromEntries(cfg.images.map((n, i) => [n, gl.texture(imgs[i])])) };
}
// 小动作的图：用到才加载
export async function loadPics(gl, skin, names) { const l = await Promise.all(names.map(n => image(skin, n))); return Object.fromEntries(names.map((n, i) => [n, gl.texture(l[i])])); }
export function dropSkin(gl, cfg) { for (const t of Object.values(cfg.tex)) gl.g.deleteTexture(t); }
