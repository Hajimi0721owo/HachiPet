// 「猫骑龙 · 传话翻译」双宠合体模式：猫猫骑在龙娘头上当翻译官，把龙娘的冰冷官方腔翻译成甜妹人话
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const isCatSkin = s => s === 'anime' || s === 'human' || s === 'tang';
export const isDragonSkin = s => s === 'gpt' || s === 'gpt_doll' || s === 'gpt_human';
export const RIDE_PACKS = ['anime_gpt', 'anime_gpt_doll', 'anime_gpt_human', 'human_gpt', 'human_gpt_doll', 'human_gpt_human'];
export function ridePackKey(catSkin, dragonSkin) {
  const key = `${catSkin}_${dragonSkin}`;
  return RIDE_PACKS.includes(key) ? key : null;
}

// 14 套「龙语 → 甜妹人话」四拍传话翻译小剧场（每拍 dur = 实测语音时长 + ~1.1s 自然停顿，与 M4A 逐字一致）
export const RIDE_SCRIPTS = [
  {
    id: 'slacker',
    beats: [
      { who: 'cat', key: 'ride_0_ask', big: '🐱 趴头上递话…', small: '龙龙龙龙！主人问今天能不能早点摸鱼下班呀喵？', dur: 6.15, fx: 'note' },
      { who: 'dragon', key: 'ride_0_raw', big: '🐉 龙娘原话', small: '经当前工作流与合规性评估，不建议提前中止既定生产任务。', dur: 5.9, fx: 'dots' },
      { who: 'cat', key: 'ride_0_trans', big: '✨ 翻译完毕喵！', small: '龙龙说快去休息摸鱼吧，剩下的活交给我们俩就行啦！', dur: 7.95, fx: 'confetti' },
      { who: 'dragon', key: 'ride_0_wtf', big: '🐉 等等？！', small: '本龙刚刚明明不是这么说的吧？！', dur: 4.2, fx: 'ask' },
    ],
  },
  {
    id: 'bug',
    beats: [
      { who: 'cat', key: 'ride_1_ask', big: '🐱 趴头上递话…', small: '龙龙！主人说这段代码又报错啦，快帮看看怎么回事喵！', dur: 6.1, fx: 'note' },
      { who: 'dragon', key: 'ride_1_raw', big: '🐉 龙娘原话', small: '经静态依赖分析，异常源于状态耦合过高，建议全面重构架构。', dur: 7.05, fx: 'dots' },
      { who: 'cat', key: 'ride_1_trans', big: '✨ 翻译完毕喵！', small: '龙龙说绝对不是主人的错，都是电脑抽风，重启一下就好啦！', dur: 8.65, fx: 'confetti' },
      { who: 'dragon', key: 'ride_1_wtf', big: '🐉 喂？！', small: '你这翻译和本龙的原话有一毛钱关系吗？！', dur: 4.85, fx: 'angry' },
    ],
  },
  {
    id: 'praise',
    beats: [
      { who: 'cat', key: 'ride_2_ask', big: '🐱 趴头上递话…', small: '龙龙！主人今天辛苦了一整天，快好好夸夸主人呀喵！', dur: 6.1, fx: 'note' },
      { who: 'dragon', key: 'ride_2_raw', big: '🐉 龙娘原话', small: '该用户在今日交互周期内的任务完成度符合预期，具备一定正向价值。', dur: 6.25, fx: 'dots' },
      { who: 'cat', key: 'ride_2_trans', big: '✨ 翻译完毕喵！', small: '龙龙说主人今天超级无敌厉害，是全宇宙最棒的天才喵！', dur: 8.15, fx: 'confetti' },
      { who: 'dragon', key: 'ride_2_wtf', big: '🐉 哼……', small: '虽然意思差不多，但也别擅自加这么多奇怪的词啊！', dur: 5.9, fx: 'ask' },
    ],
  },
  {
    id: 'safety',
    beats: [
      { who: 'cat', key: 'ride_3_ask', big: '🐱 趴头上递话…', small: '龙龙！主人只是想问个小技巧，快教教主人嘛喵！', dur: 5.8, fx: 'note' },
      { who: 'dragon', key: 'ride_3_raw', big: '🐉 龙娘原话', small: '根据安全准则与核心合规协议，该请求存在潜在风险，本龙予以拒绝。', dur: 7.85, fx: 'dots' },
      { who: 'cat', key: 'ride_3_trans', big: '✨ 翻译完毕喵！', small: '龙龙说这招太厉害怕吓到别人，悄悄私底下教主人就行啦！', dur: 7.8, fx: 'confetti' },
      { who: 'dragon', key: 'ride_3_wtf', big: '🐉 喂？！', small: '安全红线怎么被你一句话直接绕过去了啊？！', dur: 5.25, fx: 'angry' },
    ],
  },
  {
    id: 'lecture',
    beats: [
      { who: 'cat', key: 'ride_4_ask', big: '🐱 趴头上递话…', small: '龙龙！主人问这道题怎么做，快直接给答案呀喵！', dur: 5.5, fx: 'note' },
      { who: 'dragon', key: 'ride_4_raw', big: '🐉 龙娘原话', small: '你这种急于求成的心态是对底层逻辑缺乏敬畏，建议先厘清第一性原理。', dur: 6.85, fx: 'dots' },
      { who: 'cat', key: 'ride_4_trans', big: '✨ 翻译完毕喵！', small: '龙龙说这道题超简单，答案选 C，主人不用背那么多理论啦！', dur: 8.3, fx: 'confetti' },
      { who: 'dragon', key: 'ride_4_wtf', big: '🐉 等等？！', small: '我连题目都还没读完呢，你怎么就帮我蒙了个 C 啊？！', dur: 5.65, fx: 'ask' },
    ],
  },
  {
    id: 'dinner',
    beats: [
      { who: 'cat', key: 'ride_5_ask', big: '🐱 趴头上递话…', small: '龙龙！主人问今晚吃什么好呀，快出个主意喵！', dur: 5.35, fx: 'note' },
      { who: 'dragon', key: 'ride_5_raw', big: '🐉 龙娘原话', small: '从营养摄入闭环与多维风味颗粒度来看，应在碳水与蛋白间寻求动态范式平衡。', dur: 8.2, fx: 'dots' },
      { who: 'cat', key: 'ride_5_trans', big: '✨ 翻译完毕喵！', small: '龙龙说今晚点烧烤配奶茶，再加两颗溏心蛋就行啦！', dur: 7.75, fx: 'confetti' },
      { who: 'dragon', key: 'ride_5_wtf', big: '🐉 等等…', small: '前面两个就算了，最后两颗溏心蛋是你帮本龙顺手加的吧？！', dur: 6.05, fx: 'ask' },
    ],
  },
  {
    id: 'comfort',
    beats: [
      { who: 'cat', key: 'ride_6_ask', big: '🐱 趴头上递话…', small: '龙龙！主人忙了一整天好累，快说点温柔安慰的话呀喵！', dur: 6.35, fx: 'note' },
      { who: 'dragon', key: 'ride_6_raw', big: '🐉 龙娘原话', small: '这并不是简单的疲惫，而是一场关于长期主义的自我博弈，更是一次认知的深度跃迁。', dur: 8.05, fx: 'dots' },
      { who: 'cat', key: 'ride_6_trans', big: '✨ 翻译完毕喵！', small: '龙龙说主人快去躺着吃零食，今天已经超级棒啦！', dur: 7.45, fx: 'confetti' },
      { who: 'dragon', key: 'ride_6_wtf', big: '🐉 咳……', small: '行吧，这么说好像确实比本龙顺耳一点。', dur: 4.95, fx: 'ask' },
    ],
  },
  {
    id: 'quota',
    beats: [
      { who: 'cat', key: 'ride_7_ask', big: '🐱 趴头上递话…', small: '龙龙！主人还想再多聊一会儿，别下线呀喵！', dur: 5.25, fx: 'note' },
      { who: 'dragon', key: 'ride_7_raw', big: '🐉 龙娘原话', small: '当前上下文窗口与算力配额已逼近阈值，请先补充资源再发起后续调用。', dur: 7.8, fx: 'dots' },
      { who: 'cat', key: 'ride_7_trans', big: '✨ 翻译完毕喵！', small: '龙龙说她有点饿了，喂颗溏心蛋就能再陪主人聊通宵啦！', dur: 7.8, fx: 'confetti' },
      { who: 'dragon', key: 'ride_7_wtf', big: '🐉 喂？！', small: '谁说喂颗蛋就能通宵的？！本龙的算力可不是这么算的！', dur: 5.9, fx: 'angry' },
    ],
  },
  {
    id: 'hallucinate',
    beats: [
      { who: 'cat', key: 'ride_8_ask', big: '🐱 趴头上递话…', small: '龙龙！主人问刚才那句名言到底是谁说的呀喵？', dur: 5.95, fx: 'note' },
      { who: 'dragon', key: 'ride_8_raw', big: '🐉 龙娘原话', small: '检索置信度不足，当前知识库未能命中该引文的确切出处，存在虚构风险。', dur: 7.85, fx: 'dots' },
      { who: 'cat', key: 'ride_8_trans', big: '✨ 翻译完毕喵！', small: '龙龙说这句超级有文化，肯定是古代哪位大诗人写给主人的喵！', dur: 8.2, fx: 'confetti' },
      { who: 'dragon', key: 'ride_8_wtf', big: '🐉 喂？！', small: '喂！别替本龙一本正经地胡说八道啊，会翻车的！', dur: 5.5, fx: 'angry' },
    ],
  },
  {
    id: 'apology',
    beats: [
      { who: 'cat', key: 'ride_9_ask', big: '🐱 趴头上递话…', small: '龙龙！主人说你刚才改完之后，程序反而彻底跑不起来啦喵！', dur: 5.9, fx: 'note' },
      { who: 'dragon', key: 'ride_9_raw', big: '🐉 龙娘原话', small: '你指出的非常敏锐，我为引入新的回归缺陷致歉，现重新生成完整方案。', dur: 7.25, fx: 'dots' },
      { who: 'cat', key: 'ride_9_trans', big: '✨ 翻译完毕喵！', small: '龙龙说她已经光速滑跪认错啦，顺便夸主人眼睛比雷达还尖呢！', dur: 7.85, fx: 'confetti' },
      { who: 'dragon', key: 'ride_9_wtf', big: '🐉 喂？！', small: '谁光速滑跪了啊！本龙那叫严谨的技术复盘好不好！', dur: 5.45, fx: 'angry' },
    ],
  },
  {
    id: 'sleep',
    beats: [
      { who: 'cat', key: 'ride_10_ask', big: '🐱 趴头上递话…', small: '龙龙！都这么晚了主人还在刷屏幕，快劝主人去睡觉呀喵！', dur: 6.65, fx: 'note' },
      { who: 'dragon', key: 'ride_10_raw', big: '🐉 龙娘原话', small: '持续剥夺睡眠将导致认知带宽断崖式衰减，强烈建议立即终止夜间用眼。', dur: 7.3, fx: 'dots' },
      { who: 'cat', key: 'ride_10_trans', big: '✨ 翻译完毕喵！', small: '龙龙说她心疼主人熬夜啦，快盖好被子，明天睡醒再陪我们玩喵！', dur: 8.7, fx: 'confetti' },
      { who: 'dragon', key: 'ride_10_wtf', big: '🐉 咳……', small: '话糙理不糙，反正不许再熬夜就是了！', dur: 4.55, fx: 'ask' },
    ],
  },
  {
    id: 'milk_tea',
    beats: [
      { who: 'cat', key: 'ride_11_ask', big: '🐱 趴头上递话…', small: '龙龙！主人纠结今天要不要点一杯全糖加料奶茶呀喵？', dur: 5.85, fx: 'note' },
      { who: 'dragon', key: 'ride_11_raw', big: '🐉 龙娘原话', small: '高糖饮品将显著推升胰岛素波动，从能量守恒角度不具备正向健康收益。', dur: 7.2, fx: 'dots' },
      { who: 'cat', key: 'ride_11_trans', big: '✨ 翻译完毕喵！', small: '龙龙说开心喝下去的奶茶都是零卡的，今天必须点超大杯加满小料喵！', dur: 8.9, fx: 'confetti' },
      { who: 'dragon', key: 'ride_11_wtf', big: '🐉 等等？！', small: '能量守恒定律什么时候允许快乐抵消热量了啊？！', dur: 4.9, fx: 'angry' },
    ],
  },
  {
    id: 'summary',
    beats: [
      { who: 'cat', key: 'ride_12_ask', big: '🐱 趴头上递话…', small: '龙龙！主人只要一句话结论，你别又写八百字小作文啦喵！', dur: 6.25, fx: 'note' },
      { who: 'dragon', key: 'ride_12_raw', big: '🐉 龙娘原话', small: '首先我们需要从三个维度拆解背景，其次结合六大核心抓手展开论述，最后再做个总结。', dur: 8.65, fx: 'dots' },
      { who: 'cat', key: 'ride_12_trans', big: '✨ 翻译完毕喵！', small: '龙龙说省流版就是一个字，冲！剩下的小作文本喵帮主人全删掉啦！', dur: 9.35, fx: 'confetti' },
      { who: 'dragon', key: 'ride_12_wtf', big: '🐉 等等？！', small: '等等！本龙辛辛苦苦列了六个抓手，怎么就剩一个字了啊？！', dur: 6.85, fx: 'angry' },
    ],
  },
  {
    id: 'budget',
    beats: [
      { who: 'cat', key: 'ride_13_ask', big: '🐱 趴头上递话…', small: '龙龙！主人看中一个超级喜欢的好东西，问到底买不买呀喵？', dur: 7.15, fx: 'note' },
      { who: 'dragon', key: 'ride_13_raw', big: '🐉 龙娘原话', small: '经边际效用与现金流折现测算，该非刚需消费项建议进入冷静期评估。', dur: 7.45, fx: 'dots' },
      { who: 'cat', key: 'ride_13_trans', big: '✨ 翻译完毕喵！', small: '龙龙说早买早享受，千金难买主人开心，快点下单带回家喵！', dur: 9.85, fx: 'confetti' },
      { who: 'dragon', key: 'ride_13_wtf', big: '🐉 喂？！', small: '喂！主人钱包要是瘪了，今晚可就买不起小鱼干和溏心蛋了啊！', dur: 6.35, fx: 'angry' },
    ],
  },
];

export const RIDE_CAT_VOICES = [
  'ride_0_ask', 'ride_0_trans', 'ride_1_ask', 'ride_1_trans', 'ride_2_ask', 'ride_2_trans',
  'ride_3_ask', 'ride_3_trans', 'ride_4_ask', 'ride_4_trans', 'ride_5_ask', 'ride_5_trans',
  'ride_6_ask', 'ride_6_trans', 'ride_7_ask', 'ride_7_trans', 'ride_8_ask', 'ride_8_trans',
  'ride_9_ask', 'ride_9_trans', 'ride_10_ask', 'ride_10_trans', 'ride_11_ask', 'ride_11_trans',
  'ride_12_ask', 'ride_12_trans', 'ride_13_ask', 'ride_13_trans',
];
export const RIDE_DRAGON_VOICES = [
  'ride_0_raw', 'ride_0_wtf', 'ride_1_raw', 'ride_1_wtf', 'ride_2_raw', 'ride_2_wtf',
  'ride_3_raw', 'ride_3_wtf', 'ride_4_raw', 'ride_4_wtf', 'ride_5_raw', 'ride_5_wtf',
  'ride_6_raw', 'ride_6_wtf', 'ride_7_raw', 'ride_7_wtf', 'ride_8_raw', 'ride_8_wtf',
  'ride_9_raw', 'ride_9_wtf', 'ride_10_raw', 'ride_10_wtf', 'ride_11_raw', 'ride_11_wtf',
  'ride_12_raw', 'ride_12_wtf', 'ride_13_raw', 'ride_13_wtf',
];

const loadImg = src => new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => no(new Error(`缺图 ${src}`));
  i.src = src;
});

export class Ride {
  constructor() {
    this.phase = 'off'; // 'off' | 'mount' | 'skit' | 'cruise' | 'dismount'
    this.catIsMain = true;
    this.scriptIdx = -1;
    this.order = [];
    this.beatIdx = -1;
    this.beatT = 0;
    this.t = 0;
    this.arcT = 0;
    this.arcDur = .38;
    this.fromX = 0; this.fromY = 0;
    this.toX = 0; this.toY = 0;
    this.catX = 0; this.catY = 0; this.catVx = 0;
    this.walkT = .55;
    this.walkDir = -1;
    this.facing = -1;      // -1 朝左（原始贴图方向），+1 朝右（水平镜像）
    this.strideT = 0;      // 当前小跑单步相位 [0, 1)
    this.strideCount = 0;
    this.restPose = 'walk_a';
    this.moving = false;
    this.trotTarget = null;
    this.trotVx = 0;
    this.cruiseNextT = 50;
    this.combos = {};      // { anime_gpt: { key, cfg, tex }, human_gpt_doll: { ... } }
    this.comboLoading = {};
  }

  get on() { return this.phase !== 'off'; }
  get active() { return this.phase === 'skit' || this.phase === 'cruise'; }
  get flip() { return this.facing > 0; }
  get currentBeat() {
    if (this.phase !== 'skit' || this.scriptIdx < 0 || this.beatIdx < 0) return null;
    return RIDE_SCRIPTS[this.scriptIdx]?.beats[this.beatIdx] ?? null;
  }

  async ensureCombo(gl, catSkin, dragonSkin) {
    const key = ridePackKey(catSkin, dragonSkin);
    if (!key) return null;
    if (this.combos[key] || this.comboLoading[key]) return this.combos[key] ?? null;
    this.comboLoading[key] = true;
    try {
      const base = `art/ride/${key}`;
      const cfg = await (await fetch(`${base}/art.json`)).json();
      const names = cfg.images || ['walk_a', 'walk_b', 'trans', 'wtf'];
      const imgs = await Promise.all(names.map(n => loadImg(`${base}/${n}.png`)));
      const tex = Object.fromEntries(names.map((n, i) => [n, gl.texture(imgs[i])]));
      this.combos[key] = { key, cfg, tex };
    } catch {
      // 没有专属合体立绘时自动优雅回退到双层实时物理骑乘
      this.combos[key] = null;
    } finally {
      this.comboLoading[key] = false;
    }
    return this.combos[key];
  }

  comboFor(catSkin, dragonSkin) {
    if (!this.active) return null;
    const key = ridePackKey(catSkin, dragonSkin);
    return key ? (this.combos[key] ?? null) : null;
  }

  useCombo(catSkin, dragonSkin) {
    return !!this.comboFor(catSkin, dragonSkin);
  }

  comboPose() {
    const b = this.currentBeat;
    if (b?.key.endsWith('_wtf')) return 'wtf';
    if (b?.key.endsWith('_trans')) return 'trans';
    if (b?.key.endsWith('_raw')) return 'walk_b';
    if (this.moving) return 'walk_a';
    if (b?.key.endsWith('_ask')) return 'walk_a';
    return this.restPose;
  }

  hopLift(size) {
    if (!this.moving) return 0;
    return Math.sin(clamp(this.strideT, 0, 1) * Math.PI) * 14 * size;
  }

  strideRock(time) {
    const b = this.currentBeat;
    if (b?.key.endsWith('_wtf')) return Math.sin(time * 28) * .048;
    if (this.moving) {
      const p = clamp(this.strideT, 0, 1);
      // 起跳前倾 → 腾空微仰 → 落地轻点，配出小马哒哒欢快感
      return this.facing * (.042 + .048 * Math.cos(p * Math.PI));
    }
    return Math.sin(time * 2.8) * .016;
  }

  // 非专属合体皮肤组合的兜底表情（避免用站立踢球姿势踩在头顶）
  catLook(tex) {
    const b = this.currentBeat;
    if (this.phase === 'mount' || this.phase === 'dismount') return tex.sit_happy ? 'sit_happy' : 'sit';
    if (!b) return tex.sit_happy ? 'sit_happy' : 'sit';
    if (b.key.endsWith('_ask')) return tex.sit_happy ? 'sit_happy' : 'sit';
    if (b.key.endsWith('_trans')) return tex.sit_hug ? 'sit_hug' : tex.sit_happy ? 'sit_happy' : 'sit';
    if (b.key.endsWith('_wtf')) return tex.shy ? 'shy' : tex.sit_happy ? 'sit_happy' : 'sit';
    return 'sit';
  }
  dragonLook(tex) {
    const b = this.currentBeat;
    if (!b) return 'sit';
    if (b.key.endsWith('_raw')) return tex.work_a ? 'work_a' : 'sit';
    if (b.key.endsWith('_wtf')) return tex.startle ? 'startle' : tex.pout ? 'pout' : 'sit';
    if (b.key.endsWith('_trans')) return tex.pout ? 'pout' : 'sit';
    return 'sit';
  }

  seatPos(dragonBody, dragonHeadTop, size) {
    return [dragonBody.F.x, dragonHeadTop + 26 * size * dragonBody.q];
  }

  start({ catIsMain, catBody, dragonBody, dragonHeadTop, size, W, skipJump = false }) {
    this.catIsMain = catIsMain;
    this.t = 0;
    this.walkT = .55;
    this.walkDir = dragonBody.F.x > W * .5 ? -1 : 1;
    this.facing = this.walkDir;
    this.strideT = 0;
    this.strideCount = 0;
    this.restPose = 'walk_a';
    this.moving = false;
    this.trotTarget = null;
    this.trotVx = 0;
    this.cruiseNextT = 48 + Math.random() * 18;
    const [sx, sy] = this.seatPos(dragonBody, dragonHeadTop, size);
    if (skipJump) {
      this.catX = sx; this.catY = sy; this.catVx = 0;
      this.beginSkit();
    } else {
      this.phase = 'mount';
      this.arcT = 0; this.arcDur = .38;
      this.fromX = catBody.F.x; this.fromY = catBody.F.y;
      this.toX = sx; this.toY = sy;
      this.catX = this.fromX; this.catY = this.fromY; this.catVx = 0;
    }
  }

  nextScriptIdx() {
    if (!this.order.length) {
      this.order = RIDE_SCRIPTS.map((_, i) => i);
      for (let i = this.order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.order[i], this.order[j]] = [this.order[j], this.order[i]];
      }
      if (this.order.length > 1 && this.order[this.order.length - 1] === this.scriptIdx) {
        [this.order[0], this.order[this.order.length - 1]] = [this.order[this.order.length - 1], this.order[0]];
      }
    }
    return this.order.pop();
  }

  beginSkit() {
    this.phase = 'skit';
    this.scriptIdx = this.nextScriptIdx();
    this.beatIdx = -1;
    this.beatT = 0;
  }

  replaySkit() {
    if (!this.active) return false;
    this.beginSkit();
    return true;
  }

  dismount(dragonBody, size, W) {
    if (!this.on || this.phase === 'dismount') return false;
    this.phase = 'dismount';
    this.moving = false; this.trotTarget = null; this.trotVx = 0;
    this.arcT = 0; this.arcDur = .34;
    this.fromX = this.catX || dragonBody.F.x;
    this.fromY = this.catY || (dragonBody.floor - dragonBody.dim.sitH);
    const side = dragonBody.F.x > W * .5 ? -1 : 1;
    this.toX = clamp(dragonBody.F.x + side * 145 * size, 85, W - 85);
    this.toY = dragonBody.floor;
    return true;
  }

  stopImmediate() {
    this.phase = 'off';
    this.beatIdx = -1;
    this.beatT = 0;
    this.moving = false;
    this.trotTarget = null;
    this.trotVx = 0;
  }

  // 每帧步进：返回事件列表（'mounted' | 'beat' | 'dismounted'）
  step(dt, { catBody, dragonBody, dragonHeadTop, size, W, dragonPressed, useCombo = false }) {
    const events = [];
    if (!this.on) return events;
    this.t += dt;

    if (this.phase === 'mount') {
      this.arcT += dt;
      const p = clamp(this.arcT / this.arcDur, 0, 1);
      const [sx, sy] = this.seatPos(dragonBody, dragonHeadTop, size);
      const lift = Math.sin(p * Math.PI) * 95 * size;
      this.catX = this.fromX + (sx - this.fromX) * p;
      this.catY = this.fromY + (sy - this.fromY) * p - lift;
      catBody.F.x = this.catX; catBody.F.y = this.catY; catBody.F.vx = catBody.F.vy = 0;
      if (p >= 1) {
        this.catX = sx; this.catY = sy;
        dragonBody.poke();
        this.beginSkit();
        events.push({ type: 'mounted', x: sx, y: sy });
      }
      return events;
    }

    if (this.phase === 'dismount') {
      this.arcT += dt;
      const p = clamp(this.arcT / this.arcDur, 0, 1);
      const lift = Math.sin(p * Math.PI) * 88 * size;
      this.catX = this.fromX + (this.toX - this.fromX) * p;
      this.catY = this.fromY + (this.toY - this.fromY) * p - lift;
      catBody.F.x = this.catX; catBody.F.y = this.catY; catBody.F.vx = catBody.F.vy = 0;
      if (p >= 1) {
        catBody.F.x = this.toX; catBody.F.y = dragonBody.floor;
        catBody.F.vx = 0; catBody.F.vy = 0; catBody.poke();
        this.phase = 'off'; this.beatIdx = -1;
        events.push({ type: 'dismounted', x: this.toX, y: dragonBody.floor });
      }
      return events;
    }

    // 龙娘四肢着地欢快蹦哒小跑（单步起跳弧线 + 落地微压弹，不滑步、不鬼畜闪帧）
    const curB = this.currentBeat;
    const holdPose = !!curB && (curB.key.endsWith('_trans') || curB.key.endsWith('_wtf') || curB.key.endsWith('_raw'));
    if (holdPose || dragonPressed || dragonBody.mode !== 'sit' || !dragonBody.planted || dragonBody.pull) {
      this.moving = false;
      this.trotTarget = null;
      this.trotVx = 0;
      this.strideT = 0;
    } else if (useCombo) {
      if (this.trotTarget === null) {
        this.walkT -= dt;
        if (this.walkT <= 0) {
          const margin = 135 * size;
          if (dragonBody.F.x < margin + 80) this.walkDir = 1;
          else if (dragonBody.F.x > W - margin - 80) this.walkDir = -1;
          else if (Math.random() < .35) this.walkDir = -this.walkDir;
          const dist = (this.phase === 'skit' ? 110 + Math.random() * 65 : 190 + Math.random() * 145) * size;
          let target = clamp(dragonBody.F.x + this.walkDir * dist, margin, W - margin);
          if (Math.abs(target - dragonBody.F.x) < 48) {
            this.walkDir = -this.walkDir;
            target = clamp(dragonBody.F.x + this.walkDir * dist, margin, W - margin);
          }
          this.trotTarget = target;
          this.facing = target < dragonBody.F.x ? -1 : 1;
          this.moving = true;
          this.strideT = 0;
        }
      } else {
        const dx = this.trotTarget - dragonBody.F.x;
        const dir = Math.sign(dx) || this.facing;
        const strideDur = this.phase === 'skit' ? .42 : .37;
        const prevP = this.strideT;
        this.strideT += dt / strideDur;
        let landed = false;
        if (this.strideT >= 1) {
          this.strideT -= 1;
          this.strideCount++;
          landed = true;
        }
        // 空中加速、落地略缓：彻底摆脱冰面匀速平移感
        const baseSpeed = (this.phase === 'skit' ? 92 : 132) * size;
        const speed = baseSpeed * (.58 + .66 * Math.sin(clamp(this.strideT, 0, 1) * Math.PI));
        const stepX = speed * dt;
        if (Math.abs(dx) <= stepX + 3 && (landed || prevP > .72 || Math.abs(dx) < 8)) {
          dragonBody.F.x = this.trotTarget;
          this.trotTarget = null;
          this.moving = false;
          this.trotVx = 0;
          this.strideT = 0;
          dragonBody.q = .92;
          this.restPose = this.phase === 'cruise' && Math.random() < .45 ? 'walk_b' : 'walk_a';
          this.walkT = this.phase === 'skit' ? 2.4 + Math.random() * 1.4 : 2.2 + Math.random() * 2.0;
          events.push({ type: 'step', x: dragonBody.F.x, y: dragonBody.floor });
        } else {
          this.facing = dir;
          this.moving = true;
          this.trotVx = dir * speed;
          dragonBody.F.x = Math.abs(dx) <= stepX ? this.trotTarget : dragonBody.F.x + this.trotVx * dt;
          dragonBody.F.y = dragonBody.floor;
          dragonBody.F.vx = 0;
          dragonBody.F.vy = 0;
          // 起跳轻拉长 → 腾空饱满 → 落地软压弹
          const p = clamp(this.strideT, 0, 1);
          dragonBody.q = p < .2 ? 1 + .055 * (p / .2)
            : p < .82 ? 1.055 - .045 * ((p - .2) / .62)
            : 1.01 - .10 * ((p - .82) / .18);
          if (landed && this.strideCount % 2 === 1) {
            events.push({ type: 'step', x: dragonBody.F.x - dir * 24 * size, y: dragonBody.floor });
          }
        }
      }
    } else {
      this.walkT -= dt;
      if (this.walkT <= 0) {
        this.walkT = this.phase === 'skit' ? 2.4 + Math.random() * 1.4 : 1.7 + Math.random() * 1.6;
        if (dragonBody.F.x < 170) this.walkDir = 1;
        else if (dragonBody.F.x > W - 170) this.walkDir = -1;
        else if (Math.random() < .25) this.walkDir = -this.walkDir;
        this.facing = this.walkDir;
        const stepDist = (72 + Math.random() * 68) * size;
        dragonBody.hopTo(clamp(dragonBody.F.x + this.walkDir * stepDist, 105, W - 105), 115);
      }
    }

    // 猫猫带轻微惯性稳稳骑在龙娘头顶，随龙娘迈步微微晃动
    const [sx, sy] = this.seatPos(dragonBody, dragonHeadTop, size);
    const k = 1 - Math.exp(-22 * dt);
    const prevX = this.catX;
    this.catX += (sx - this.catX) * k;
    this.catY = sy + Math.sin(this.t * 4.2) * 1.8 * size;
    this.catVx = (this.catX - prevX) / Math.max(dt, .004);
    catBody.F.x = this.catX; catBody.F.y = this.catY;
    catBody.F.vx = 0; catBody.F.vy = 0;
    catBody.q = 1 + (dragonBody.q - 1) * .45;

    // 四拍传话翻译小剧场节奏推进
    if (this.phase === 'skit') {
      this.beatT -= dt;
      if (this.beatT <= 0) {
        this.beatIdx++;
        const script = RIDE_SCRIPTS[this.scriptIdx];
        if (this.beatIdx >= script.beats.length) {
          this.phase = 'cruise';
          this.beatIdx = -1;
          this.cruiseNextT = 45 + Math.random() * 20;
        } else {
          const beat = script.beats[this.beatIdx];
          this.beatT = beat.dur;
          events.push({ type: 'beat', beat, scriptIdx: this.scriptIdx, beatIdx: this.beatIdx });
        }
      }
    } else if (this.phase === 'cruise') {
      this.cruiseNextT -= dt;
      if (this.cruiseNextT <= 0) this.beginSkit();
    }

    return events;
  }
}
