// 「猫骑龙 · 传话翻译」双宠合体模式：猫猫骑在龙娘头上当翻译官，把龙娘的冰冷官方腔翻译成甜妹人话
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const isCatSkin = s => s === 'anime' || s === 'human' || s === 'tang';
export const isDragonSkin = s => s === 'gpt' || s === 'gpt_doll' || s === 'gpt_human';

// 8 套「龙语 → 甜妹人话」四拍传话翻译小剧场（每拍 dur = 实测语音时长 + ~1.1s 自然停顿，与 M4A 逐字一致）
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
];

export const RIDE_CAT_VOICES = [
  'ride_0_ask', 'ride_0_trans', 'ride_1_ask', 'ride_1_trans', 'ride_2_ask', 'ride_2_trans',
  'ride_3_ask', 'ride_3_trans', 'ride_4_ask', 'ride_4_trans', 'ride_5_ask', 'ride_5_trans',
  'ride_6_ask', 'ride_6_trans', 'ride_7_ask', 'ride_7_trans',
];
export const RIDE_DRAGON_VOICES = [
  'ride_0_raw', 'ride_0_wtf', 'ride_1_raw', 'ride_1_wtf', 'ride_2_raw', 'ride_2_wtf',
  'ride_3_raw', 'ride_3_wtf', 'ride_4_raw', 'ride_4_wtf', 'ride_5_raw', 'ride_5_wtf',
  'ride_6_raw', 'ride_6_wtf', 'ride_7_raw', 'ride_7_wtf',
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
    this.walkT = 1.4;
    this.walkDir = -1;
    this.cruiseNextT = 50;
    this.combo = null; // { cfg, tex: { ride_a, ride_b } }
    this.comboLoading = false;
  }

  get on() { return this.phase !== 'off'; }
  get active() { return this.phase === 'skit' || this.phase === 'cruise'; }
  get currentBeat() {
    if (this.phase !== 'skit' || this.scriptIdx < 0 || this.beatIdx < 0) return null;
    return RIDE_SCRIPTS[this.scriptIdx]?.beats[this.beatIdx] ?? null;
  }

  async ensureCombo(gl) {
    if (this.combo || this.comboLoading) return this.combo;
    this.comboLoading = true;
    try {
      const cfg = await (await fetch('art/ride/art.json')).json();
      const [a, b] = await Promise.all([loadImg('art/ride/ride_a.png'), loadImg('art/ride/ride_b.png')]);
      this.combo = { cfg, tex: { ride_a: gl.texture(a), ride_b: gl.texture(b) } };
    } catch {
      // 没有专属合体立绘时自动优雅回退到双层实时物理骑乘
      this.combo = null;
    } finally {
      this.comboLoading = false;
    }
    return this.combo;
  }

  useCombo(catSkin, dragonSkin) {
    return this.active && !!this.combo && catSkin === 'anime' && dragonSkin === 'gpt';
  }

  comboPose() {
    const b = this.currentBeat;
    if (b && (b.key.endsWith('_trans') || b.key.endsWith('_wtf'))) return 'ride_b';
    return 'ride_a';
  }

  // 根据当前剧场节拍决定猫猫和龙娘的实时立绘表情（适用于全部 9 组猫×龙皮肤）
  catLook(tex) {
    const b = this.currentBeat;
    if (this.phase === 'mount' || this.phase === 'dismount') return tex.ball_a ? 'ball_a' : 'sit_happy';
    if (!b) return tex.sit_happy ? 'sit_happy' : 'sit';
    if (b.key.endsWith('_ask')) return tex.laser_a ? 'laser_a' : 'sit_happy';
    if (b.key.endsWith('_trans')) return tex.ball_b ? 'ball_b' : 'sit_happy';
    if (b.key.endsWith('_wtf')) return tex.sit_happy ? 'sit_happy' : 'sit';
    return 'sit';
  }
  dragonLook(tex) {
    const b = this.currentBeat;
    if (!b) return 'sit';
    if (b.key.endsWith('_raw')) return tex.work_a ? 'work_a' : 'sit';
    if (b.key.endsWith('_wtf')) return tex.laser_b ? 'laser_b' : tex.startle ? 'startle' : tex.pout ? 'pout' : 'sit';
    if (b.key.endsWith('_trans')) return tex.pout ? 'pout' : 'sit';
    return 'sit';
  }

  seatPos(dragonBody, dragonHeadTop, size) {
    return [dragonBody.F.x, dragonHeadTop + 18 * size * dragonBody.q];
  }

  start({ catIsMain, catBody, dragonBody, dragonHeadTop, size, W, skipJump = false }) {
    this.catIsMain = catIsMain;
    this.t = 0;
    this.walkT = 1.6;
    this.walkDir = dragonBody.F.x > W * .5 ? -1 : 1;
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
  }

  // 每帧步进：返回事件列表（'mounted' | 'beat' | 'dismounted'）
  step(dt, { catBody, dragonBody, dragonHeadTop, size, W, dragonPressed }) {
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

    // 龙娘驮着猫猫在桌面轻松漫步巡游
    if (!dragonPressed && dragonBody.mode === 'sit' && dragonBody.planted && !dragonBody.pull) {
      this.walkT -= dt;
      if (this.walkT <= 0) {
        this.walkT = this.phase === 'skit' ? 2.4 + Math.random() * 1.4 : 1.7 + Math.random() * 1.6;
        if (dragonBody.F.x < 170) this.walkDir = 1;
        else if (dragonBody.F.x > W - 170) this.walkDir = -1;
        else if (Math.random() < .25) this.walkDir = -this.walkDir;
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
