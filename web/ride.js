// 「猫骑龙 · 传话翻译」双宠合体模式：猫猫骑在龙娘头上当翻译官，把 GPT-6.2 的冰冷官方腔翻译成甜妹人话
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const isCatSkin = s => s === 'anime' || s === 'human' || s === 'tang';
export const isDragonSkin = s => s === 'gpt' || s === 'gpt_doll' || s === 'gpt_human';

// 3 套「龙语 → 甜妹人话」四拍传话翻译小剧场（与 web/voice/ride_*.m4a 和 web/voice/gpt/ride_*.m4a 逐字一致）
export const RIDE_SCRIPTS = [
  {
    id: 'slacker',
    beats: [
      { who: 'cat', key: 'ride_0_ask', big: '🐱 趴头上递话…', small: '龙龙龙龙！主人问今天能不能早点摸鱼下班呀喵？', dur: 5.5, fx: 'note' },
      { who: 'dragon', key: 'ride_0_raw', big: '🐉 GPT-6.2 原话', small: '经当前工作流与合规性评估，不建议提前中止既定生产任务。', dur: 5.25, fx: 'dots' },
      { who: 'cat', key: 'ride_0_trans', big: '✨ 翻译完毕喵！', small: '龙龙说快去休息摸鱼吧，剩下的活交给我们俩就行啦！', dur: 7.3, fx: 'confetti' },
      { who: 'dragon', key: 'ride_0_wtf', big: '🐉 等等？！', small: '本龙刚刚明明不是这么说的吧？！', dur: 3.6, fx: 'ask' },
    ],
  },
  {
    id: 'bug',
    beats: [
      { who: 'cat', key: 'ride_1_ask', big: '🐱 趴头上递话…', small: '龙龙！主人说这段代码又报错啦，快帮看看怎么回事喵！', dur: 5.45, fx: 'note' },
      { who: 'dragon', key: 'ride_1_raw', big: '🐉 GPT-6.2 原话', small: '经静态依赖分析，异常源于状态耦合过高，建议全面重构架构。', dur: 6.4, fx: 'dots' },
      { who: 'cat', key: 'ride_1_trans', big: '✨ 翻译完毕喵！', small: '龙龙说绝对不是主人的错，都是电脑抽风，重启一下就好啦！', dur: 8.0, fx: 'confetti' },
      { who: 'dragon', key: 'ride_1_wtf', big: '🐉 喂？！', small: '你这翻译和本龙的原话有一毛钱关系吗？！', dur: 4.2, fx: 'angry' },
    ],
  },
  {
    id: 'praise',
    beats: [
      { who: 'cat', key: 'ride_2_ask', big: '🐱 趴头上递话…', small: '龙龙！主人今天辛苦了一整天，快好好夸夸主人呀喵！', dur: 5.45, fx: 'note' },
      { who: 'dragon', key: 'ride_2_raw', big: '🐉 GPT-6.2 原话', small: '该用户在今日交互周期内的任务完成度符合预期，具备一定正向价值。', dur: 5.6, fx: 'dots' },
      { who: 'cat', key: 'ride_2_trans', big: '✨ 翻译完毕喵！', small: '龙龙说主人今天超级无敌厉害，是全宇宙最棒的天才喵！', dur: 7.55, fx: 'confetti' },
      { who: 'dragon', key: 'ride_2_wtf', big: '🐉 哼……', small: '虽然意思差不多，但也别擅自加这么多奇怪的词啊！', dur: 5.3, fx: 'ask' },
    ],
  },
];

export const RIDE_CAT_VOICES = ['ride_0_ask', 'ride_0_trans', 'ride_1_ask', 'ride_1_trans', 'ride_2_ask', 'ride_2_trans'];
export const RIDE_DRAGON_VOICES = ['ride_0_raw', 'ride_0_wtf', 'ride_1_raw', 'ride_1_wtf', 'ride_2_raw', 'ride_2_wtf'];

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
    this.cruiseNextT = 15;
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
    this.cruiseNextT = 16;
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

  beginSkit() {
    this.phase = 'skit';
    this.scriptIdx = (this.scriptIdx + 1) % RIDE_SCRIPTS.length;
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
          this.cruiseNextT = 15 + Math.random() * 6;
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
