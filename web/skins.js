const SKIT_VOICES = ['eat_a', 'bath_a', 'stretch_a', 'spin_a', 'doze_a', 'game_a', 'magic_a', 'blow_a'];
const BUDDY_VOICES = ['visit_a', 'win_a', 'lose_a', 'cuddle_a', 'laser_a', 'laser_paw_a', 'ball_a', 'pepper_a'];
const RIDE_CAT_VOICES = [
  'ride_0_ask', 'ride_0_trans', 'ride_1_ask', 'ride_1_trans', 'ride_2_ask', 'ride_2_trans',
  'ride_3_ask', 'ride_3_trans', 'ride_4_ask', 'ride_4_trans', 'ride_5_ask', 'ride_5_trans',
  'ride_6_ask', 'ride_6_trans', 'ride_7_ask', 'ride_7_trans', 'ride_8_ask', 'ride_8_trans',
  'ride_9_ask', 'ride_9_trans', 'ride_10_ask', 'ride_10_trans', 'ride_11_ask', 'ride_11_trans',
  'ride_12_ask', 'ride_12_trans', 'ride_13_ask', 'ride_13_trans',
];
const RIDE_DRAGON_VOICES = [
  'ride_0_raw', 'ride_0_wtf', 'ride_1_raw', 'ride_1_wtf', 'ride_2_raw', 'ride_2_wtf',
  'ride_3_raw', 'ride_3_wtf', 'ride_4_raw', 'ride_4_wtf', 'ride_5_raw', 'ride_5_wtf',
  'ride_6_raw', 'ride_6_wtf', 'ride_7_raw', 'ride_7_wtf', 'ride_8_raw', 'ride_8_wtf',
  'ride_9_raw', 'ride_9_wtf', 'ride_10_raw', 'ride_10_wtf', 'ride_11_raw', 'ride_11_wtf',
  'ride_12_raw', 'ride_12_wtf', 'ride_13_raw', 'ride_13_wtf',
];
const FISH_VOICES = [...SKIT_VOICES, ...BUDDY_VOICES];
const CAT_VOICES = [...SKIT_VOICES, 'shy_a', 'pout_a', 'dizzy_a', 'hide_a', ...BUDDY_VOICES, ...RIDE_CAT_VOICES];
const DRAGON_VOICES = [...SKIT_VOICES, 'shy_a', 'pout_a', 'dizzy_a', 'hide_a', ...BUDDY_VOICES, ...RIDE_DRAGON_VOICES];
export const SKINS = ['anime', 'tang', 'human', 'gpt', 'gpt_doll', 'gpt_human', 'fish'];   // 原版 / 糖猫 / 人形 / 龙娘 / 龙娘（人形） / 龙娘（礼服） / 大肥鱼
export const SKIN_META = {
  anime: { name: '原版', self: '本喵', toyName: '逗猫棒', catchMsg: '抓到大肥鱼了！', voiceDir: 'voice', voiceExtra: CAT_VOICES },
  tang: { name: '糖猫玩偶', self: '本喵', toyName: '逗猫棒', catchMsg: '抓到大肥鱼了！', voiceDir: 'voice', voiceExtra: CAT_VOICES },
  human: { name: '人形', self: '本喵', toyName: '逗猫棒', catchMsg: '抓到大肥鱼了！', voiceDir: 'voice', voiceExtra: CAT_VOICES },
  gpt: { name: '龙娘', self: '本龙', toyName: '逗龙棒', catchMsg: '抓到溏心蛋了！', voiceDir: 'voice/gpt', voiceExtra: DRAGON_VOICES },
  gpt_doll: { name: '龙娘（人形）', self: '本龙', toyName: '逗龙棒', catchMsg: '抓到溏心蛋了！', voiceDir: 'voice/gpt', voiceExtra: DRAGON_VOICES },
  gpt_human: { name: '龙娘（礼服）', self: '本龙', toyName: '逗龙棒', catchMsg: '抓到溏心蛋了！', voiceDir: 'voice/gpt', voiceExtra: DRAGON_VOICES },
  fish: { name: '大肥鱼', self: '本鱼', toyName: '逗鱼棒', catchMsg: '抓到白米饭了！', voiceDir: 'voice/fish', voiceExtra: FISH_VOICES },
};
const image = (skin, n) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(`缺图 ${skin}/${n}`)); i.src = `art/${skin}/${n}.png`; });

// 与各角色语音逐字对应的气泡文案（避免气泡和说出来的话不一致）
const VOICE_BUBBLES = {
  voice: {
    visit_a: ['喵呜！本喵来串门啦！', '今天也一起玩吧喵！'],
    win_a: ['哈哈，本喵抢到啦！', '手速最快了喵！'],
    lose_a: ['呜喵，竟然被抢先了！', '快分本喵一口嘛！'],
    cuddle_a: ['过来贴贴嘛~', '有你陪着本喵好开心呀喵！'],
    laser_a: ['咦？小红点跑哪去了？', '本喵明明按住它了喵！'],
    laser_paw_a: ['哈哈，抓住红点啦！', '诶？爪子底下怎么是空的喵？'],
    ball_a: ['看本喵凌空一脚！', '接球啦喵！'],
    pepper_a: ['好辣好辣！🌶️', '怎么偷偷混了红辣椒呀喵！'],
  },
  'voice/gpt': {
    visit_a: ['呀，本龙来串门啦！', '今天也一起玩吧~'],
    win_a: ['哼哼，是我抢到啦！', '本龙手速最快哦~'],
    lose_a: ['唔，竟然被抢先了！', '哼，下一次一定归本龙！'],
    cuddle_a: ['过来贴贴嘛~', '有你陪着，本龙今天超级开心哦！'],
    laser_a: ['咦？红点跑哪去了？', '本龙明明刚才按住它了呀！'],
    laser_paw_a: ['呼呼，抓到红点啦！', '咦？本龙爪子底下怎么是空的呀？'],
    ball_a: ['接好咯~', '看本龙一记漂亮传球！'],
    pepper_a: ['唔哇好辣！🌶️', '你竟然偷偷给本龙塞红辣椒！'],
  },
  'voice/fish': {
    visit_a: ['锵锵！大肥鱼来串门啦！', '快抛零食给我嘛！'],
    win_a: ['耶！大肥鱼抢到啦！', '这口归本鱼咯！'],
    lose_a: ['呜哇，慢了一步！', '快分本鱼一口嘛！'],
    cuddle_a: ['嘿嘿，贴贴蹭蹭！', '大家一起待着最好啦！'],
    laser_a: ['诶？小红点怎么不见啦？', '本鱼还没抓到呢！'],
    laser_paw_a: ['耶，按住小红点啦！', '诶？手心怎么空空的呀？'],
    ball_a: ['嘿呀！大肥鱼来顶球啦！', '接住哦！'],
    pepper_a: ['好辣好辣！🌶️', '本鱼要喷火啦，快给白米饭！'],
  },
};
export const voiceLine = (meta, key) => (VOICE_BUBBLES[meta?.voiceDir || 'voice'] ?? VOICE_BUBBLES.voice)[key];

// 全部加载好再一起换上，中途不会露出半套；cfg.tex 是贴图表
export async function loadSkin(gl, skin) {
  if (!SKINS.includes(skin)) skin = SKINS[0];
  const cfg = await (await fetch(`art/${skin}/art.json`)).json(), imgs = await Promise.all(cfg.images.map(n => image(skin, n)));
  return { ...cfg, skin, meta: SKIN_META[skin] ?? SKIN_META.anime, tex: Object.fromEntries(cfg.images.map((n, i) => [n, gl.texture(imgs[i])])) };
}
// 小动作的图：用到才加载
export async function loadPics(gl, skin, names) { const l = await Promise.all(names.map(n => image(skin, n))); return Object.fromEntries(names.map((n, i) => [n, gl.texture(l[i])])); }
export function dropSkin(gl, cfg) { for (const t of Object.values(cfg.tex)) gl.g.deleteTexture(t); }
