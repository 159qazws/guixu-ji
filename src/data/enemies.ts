import type { CombatSkill, EnemyDef } from '@/types'

// 敌人表:每区 2 小怪 + 1 首领,另有野物、遗迹变体池与归墟余域守军。数值只给「倍率」,
// 绝对三维由 powerScale(tier) 在 combat.makeEnemySnap 里统一折算 ——
// 玩家、装备、敌人共享同一条成长曲线,这是全游戏唯一数值口径。

type Opt = Partial<Pick<EnemyDef, 'isBoss' | 'phases' | 'pack'>>

function e(
  id: string, name: string, icon: string, tier: number,
  [hp, atk, def, spd]: [number, number, number, number],
  skills: CombatSkill[] = [], opt: Opt = {}
): EnemyDef {
  return { id, name, icon, tier, hpMult: hp, atkMult: atk, defMult: def, speed: spd, skills, ...opt }
}

/**
 * `rate` = 每回合发动权重,量纲与 combat 里那条「普攻 rate: 55」一致 —— **一律写整数 5~55**。
 *
 * 🚨 单位坑(2026-10-19 修):本表原先写的是 0.3 / 0.35 这类小数,而 combat 拿它跟 55 做加权,
 * 实测发动率 ≈ 0.3/(55+0.3) ≈ 0.5%,等于 71 种敌人的招式**从来不放**,那些招式名一直是死数据。
 * 现已全表统一为整数(共 102 条)。改前实测过影响:胜率不动(小怪 100%、首领 99.7%→100%),
 * 后期首领回合 +30~50%、玩家残血 0.56→0.41 —— 是「变险」不是「造墙」。
 * `src/data/enemySkills.spec.ts` 钉住这条口径,写小数会直接红。
 */
const S = (name: string, mult: number, rate: number, extra: Partial<CombatSkill> = {}): CombatSkill =>
  ({ name, mult, rate, ...extra })

export const ENEMIES: EnemyDef[] = [
  // ── 人间界 ──
  // pack:群居习性。灰野狼结伴(最多 2)、赤纹蝮/山魈/噬影/故城旧民成群(最多 3);
  // 首领一律独行 —— 它的强度就是按「一夫当关」配的,再乘群就没法打了。
  e('e_wildwolf', '灰野狼', '🐺', 1, [1, 1, 0.9, 1.1], [S('撕咬', 1.5, 30)], { pack: 2 }),
  e('e_bandit', '拦路散修', '🗡️', 1, [1.1, 1.05, 1, 1], [S('顺手牵羊', 1.2, 30, { shield: 0.2 })]),
  e('e_wolfking', '断角荒狼', '☠️', 1, [2.6, 1.25, 0.85, 1.15],
    [S('裂空爪', 1.8, 35), S('扑杀', 2.6, 12, { stun: 0.12 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.5, label: '狂化', modChanges: { damageBonus: 0.4, speed: 2 },
        skills: [S('长嚎召群', 1.2, 30, { hits: 2 }), S('裂空爪', 1.9, 35)],
        once: { text: '它仰头嚎了一声,坡上应和了七八声。' } },
      { hpThreshold: 0.2, label: '垂死挣扎', modChanges: { attackPct: 0.3, defensePct: -0.35 },
        skills: [S('断角撞', 3.2, 40), S('扑杀', 2.6, 15, { stun: 0.1 })],
        once: { text: '它把断角压到地上,四条腿都在抖,还是冲了过来。' } }
    ] }),
  e('e_snake', '青鳞蛇', '🐍', 2, [1, 1.1, 0.9, 1.25], [S('淬毒', 1.3, 30)]),
  e('e_boulder', '石傀', '🗿', 2, [1.6, 0.9, 1.4, 0.7], [S('碾压', 1.6, 28, { stun: 0.12 })]),
  e('e_snakelord', '蟒山君', '🐲', 2, [2.8, 1.3, 1.1, 1],
    [S('吞天', 1.9, 35, { stun: 0.15 }), S('绞杀', 1.2, 25, { hits: 3 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.45, label: '蛇身立起', modChanges: { attackPct: 0.35, speed: 1 },
        skills: [S('盘身绞', 1.3, 30, { hits: 4 }), S('吞天', 2.0, 30, { stun: 0.12 })],
        once: { text: '它立起半身,影子把整条山道盖住了。' } },
      { hpThreshold: 0.18, label: '脱鳞', modChanges: { defensePct: -0.4, attackPct: 0.25 },
        skills: [S('破鳞喷血', 2.2, 35, { stun: 0.15 }), S('绞杀', 1.4, 30, { hits: 3 })],
        once: { text: '旧鳞一片片翘起剥落,底下是新的、更亮的。' } }
    ] }),
  e('e_ashogre', '灰烬僵', '🧟', 3, [1.9, 1.05, 1.1, 0.8], [S('尸爆', 2.2, 25)]),
  e('e_thundersparrow', '雷隼', '🦅', 3, [0.9, 1.25, 0.85, 1.5], [S('掠雷', 1.6, 40)]),
  e('e_ghoulking', '万骸之主', '💀', 3, [3, 1.35, 1.2, 0.95],
    [S('骸潮', 1.7, 35, { hits: 2 }), S('拾骨', 1.5, 25, { heal: 0.15 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.6, label: '骸甲初结', modChanges: { defensePct: 0.4 },
        skills: [S('骸甲合', 1.2, 25, { shield: 0.3 }), S('骸潮', 1.8, 30, { hits: 2 })],
        once: { text: '四野的骨头爬过来,一层层贴到它身上。' } },
      { hpThreshold: 0.4, label: '骸甲崩落', modChanges: { attackPct: 0.5, defensePct: -0.4 },
        skills: [S('骨刺迸射', 1.6, 35, { hits: 3 }), S('拾骨', 1.5, 25, { heal: 0.15 })],
        once: { text: '骸甲从它肩上塌下去,落地还在动。' } }
    ] }),
  e('e_fox', '三尾墟狐', '🦊', 4, [1.1, 1.3, 0.9, 1.4], [S('媚惑', 1.2, 30, { stun: 0.2 })]),
  e('e_stonetroll', '岩魈', '👹', 4, [2, 1.2, 1.3, 0.75], [S('掀地', 2.0, 30, { stun: 0.15 })]),
  e('e_foxmother', '九尾天狐', '🌗', 4, [2.9, 1.5, 1.1, 1.3],
    [S('千面', 1.6, 40, { stun: 0.15 }), S('媚惑术', 1.0, 20, { stun: 0.3 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.5, label: '九尾尽出', modChanges: { speed: 2, defensePct: -0.2 },
        skills: [S('九尾扫', 1.3, 30, { hits: 3 }), S('千面', 1.6, 30, { stun: 0.15 })],
        once: { text: '九条尾巴同时张开,像九张脸对着你。' } },
      { hpThreshold: 0.2, label: '焚尾', modChanges: { damageBonus: 0.5, defensePct: -0.4 },
        skills: [S('焚尾照命', 2.4, 30, { heal: 0.2 }), S('媚惑术', 1.0, 20, { stun: 0.3 })],
        once: { text: '一条尾巴自己烧了起来,火光里她的影子换了个姿势。' } }
    ] }),
  e('e_shadow', '噬影', '🌑', 5, [1.2, 1.5, 1, 1.6], [S('没入', 1.4, 35)], { pack: 3 }),
  e('e_wraith', '心魔残响', '👻', 5, [1.1, 1.6, 0.9, 1.45], [S('慑魂', 1.5, 30, { stun: 0.2 })]),
  e('e_wraithlord', '心魔之主', '🔥', 5, [3, 1.7, 1.1, 1.4],
    [S('万念', 1.8, 40), S('心魔引', 1.4, 25, { stun: 0.2 })] ,
    { isBoss: true, phases: [
      { hpThreshold: 0.6, label: '心魔列阵', modChanges: { speed: 2, attackPct: -0.2 },
        skills: [S('千念同声', 1.0, 30, { hits: 2, stun: 0.15 }), S('万念', 1.8, 30)],
        once: { text: '它身后浮起许多人影,都长着你的脸。' } },
      { hpThreshold: 0.3, label: '吞噬本源', modChanges: { damageBonus: 0.6, regenPerRound: 0.05, defensePct: -0.35 },
        skills: [S('吞念', 1.8, 30, { heal: 0.25 }), S('心魔引', 1.4, 25, { stun: 0.2 })],
        once: { text: '它伸手探进自己胸口,掏出一团亮的东西吞了。' } }
    ] }),
  e('e_rakshasa', '罗刹', '😈', 6, [1.6, 1.7, 1.2, 1.3], [S('血月', 2, 35, {})]),
  e('e_asura', '修罗战奴', '⚔️', 6, [1.8, 1.6, 1.3, 1.1], [S('连斩', 1.2, 40, { hits: 3 })]),
  e('e_rakshak', '罗刹鬼王', '👑', 6, [3.1, 1.8, 1.4, 1.2],
    [S('黄泉引', 2.1, 40, { heal: 0.2 }), S('血遁', 1.7, 22, { heal: 0.12 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '罗刹面现', modChanges: { attackPct: 0.4, defensePct: -0.25 },
        skills: [S('血月照身', 1.6, 30, { stun: 0.12 }), S('黄泉引', 2.1, 30, { heal: 0.2 })],
        once: { text: '它把脸上的皮抹下来,底下那张才是它的。' } },
      { hpThreshold: 0.22, label: '食魂', modChanges: { lifesteal: 0.2, damageBonus: 0.35, shieldPower: -0.3 },
        skills: [S('食魂', 2.0, 30, { heal: 0.3 }), S('血遁', 1.7, 25, { shield: 0.2 })],
        once: { text: '街上的血往它脚下流,越流越快。' } }
    ] }),
  e('e_star', '坠星傀儡', '🌠', 7, [2, 1.8, 1.5, 0.9], [S('星坠', 2.2, 35)]),
  e('e_void', '虚空鲶', '🌀', 7, [2.3, 1.7, 1.4, 1], [S('湮口', 2.2, 35)]),
  e('e_voiddevour', '噬界巨口', '🕳️', 7, [3.4, 1.8, 1.6, 0.85],
    [S('吞星', 2.4, 40), S('吞域', 1.4, 25, { shield: 0.3 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.6, label: '口径张大', modChanges: { shieldPower: 0.5 },
        skills: [S('吞域成环', 1.0, 25, { shield: 0.35 }), S('吞星', 2.4, 35)],
        once: { text: '它把嘴张到比身子还大,边缘的星子被吸进去了。' } },
      { hpThreshold: 0.25, label: '洞穿', modChanges: { defensePct: -0.45, damageBonus: 0.4 },
        skills: [S('坠入其中', 2.6, 35, { stun: 0.2 }), S('吞域', 1.4, 25, { shield: 0.25 })],
        once: { text: '它的口子里没有底,只有更远处的另一种黑。' } }
    ] }),
  e('e_law', '刑律法身', '⚖️', 8, [2.2, 1.9, 1.7, 1.2], [S('天宪', 1.9, 40, { stun: 0.25 })]),
  e('e_dharma', '灭世明王', '🔥', 8, [2.4, 2, 1.5, 1.3], [S('焚世', 2.3, 40)]),
  e('e_dharmaK', '劫火明王', '🌅', 8, [3.6, 2.1, 1.7, 1.15],
    [S('末那焰', 2.5, 45), S('明王印', 1.5, 25, { shield: 0.26 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.65, label: '明王座', modChanges: { defensePct: 0.4, attackPct: -0.2 },
        skills: [S('印镇十方', 1.4, 25, { shield: 0.3 }), S('末那焰', 2.5, 35)],
        once: { text: '它坐下来了,座位是从火里长出来的。' } },
      { hpThreshold: 0.5, label: '劫火盛放', modChanges: { damageBonus: 0.5, defensePct: -0.3 },
        skills: [S('末法焰', 2.2, 35, { hits: 2 }), S('明王印', 1.5, 25, { shield: 0.26 })],
        once: { text: '火不再往上烧,改成往四面铺开。' } }
    ] }),
  e('e_tribthunder', '渡劫雷灵', '⚡', 9, [2.3, 1.95, 1.65, 1.5], [S('天诛', 2.4, 45)]),
  e('e_tribguard', '叩关使者', '🚪', 9, [2.4, 1.9, 1.75, 1.2], [S('门威', 2.2, 40)]),
  // 仙界三阶的首领血量:与各自巅峰兽同档(妖兽测试要求 ±1.3 倍内),
  // 且 tier 内单调递增。上一轮只调了妖兽、没跟上首领,两处约束就打架。
  e('e_gatekeeper', '仙门守将', '🏯', 9, [3.75, 2.0, 1.85, 1.2],
    [S('斩仙', 2.6, 50), S('门镇', 1.5, 25, { shield: 0.28 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '关门', modChanges: { defensePct: 0.5, attackPct: -0.2 },
        skills: [S('阖门', 1.2, 25, { shield: 0.35 }), S('门威', 2.2, 35)],
        once: { text: '两扇门在它身后合上,门缝里的光被夹断了。' } },
      { hpThreshold: 0.25, label: '门开', modChanges: { defensePct: -0.5, damageBonus: 0.45 },
        skills: [S('门开一线', 2.4, 40, { stun: 0.15 }), S('斩仙', 2.6, 35)],
        once: { text: '门开了一条缝。缝里没有仙界,只有更亮的光。' } }
    ] }),
  // ── 仙界 ──
  e('e_immortalservant', '仙婢残魂', '✨', 10, [2.5, 2.0, 1.8, 1.4], [S('坠露', 2.2, 40)]),
  e('e_riverguard', '银河戍卒', '🌌', 10, [2.6, 1.95, 1.85, 1.25], [S('洗星', 2.4, 40, { shield: 0.3 })]),
  e('e_riverlord', '河汉将军', '⚜️', 10, [3.9, 2.1, 1.95, 1.3],
    [S('决堤', 2.8, 50), S('星锁', 1.6, 25, { stun: 0.18, shield: 0.2 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.6, label: '决水布阵', modChanges: { defensePct: 0.4 },
        skills: [S('布阵引星', 1.3, 25, { shield: 0.3 }), S('星锁', 1.6, 30, { stun: 0.18 })],
        once: { text: '它把河水分成十几股,每股都对着一个方向。' } },
      { hpThreshold: 0.35, label: '星河倒卷', modChanges: { attackPct: 0.6, speed: 2, defensePct: -0.3 },
        skills: [S('倒卷天河', 1.6, 35, { hits: 3 }), S('决堤', 2.8, 35)],
        once: { text: '河开始往回走。你听见的不是水声,是石头在响。' } }
    ] }),
  e('e_daoecho', '大道回声', '🔔', 11, [2.6, 2.05, 1.9, 1.4], [S('律鸣', 2.6, 45)]),
  e('e_heaven', '垂天象', '🐂', 11, [2.8, 2.0, 1.95, 1.2], [S('天倾', 3, 40)]),
  e('e_luolord', '大罗之影', '🌌', 11, [4.05, 2.2, 2.05, 1.35],
    [S('永证', 2.8, 50, { heal: 0.3 }), S('无名', 3.4, 15, { hits: 2 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.6, label: '投影重组', modChanges: { defensePct: 0.45 },
        skills: [S('影分身', 1.2, 25, { hits: 2, shield: 0.15 }), S('永证', 2.8, 35, { heal: 0.2 })],
        once: { text: '它碎了一下,又拼回原样,拼得比刚才更实。' } },
      { hpThreshold: 0.28, label: '一证永证', modChanges: { defensePct: -0.4, damageBonus: 0.5 },
        skills: [S('永证一击', 2.8, 35, { heal: 0.15 }), S('无名', 3.4, 15, { hits: 2 })],
        once: { text: '它不再看你。它已经不需要看你了。' } }
    ] }),
  // —— 野物:不全是妖,也有只是活的 ——
  e('e_boar', '铁鬃野猪', '🐗', 1, [1.4, 1.1, 1.1, 0.85], [S('蛮冲', 1.6, 30, { stun: 0.1 })]),
  e('e_viper', '赤纹蝮', '🐍', 2, [0.9, 1.2, 0.9, 1.2], [S('淬毒', 1.4, 35)], { pack: 3 }),
  e('e_ape', '山魈', '🦍', 3, [1.6, 1.25, 1.2, 1.0], [S('裂石拳', 1.9, 30)], { pack: 3 }),
  e('e_panther', '墨影豹', '🐆', 4, [1.2, 1.45, 1.0, 1.65], [S('扑影', 1.8, 40)]),
  e('e_vulture', '骨喙鹫', '🦅', 5, [1.1, 1.5, 0.95, 1.5], [S('啄魂', 1.7, 40)]),
  e('e_scorpion', '赤尾蝎', '🦂', 5, [1.5, 1.3, 1.3, 1.1], [S('尾刺', 1.6, 35, { stun: 0.15 })]),
  e('e_crocodile', '沼口巨鳄', '🐊', 6, [2.1, 1.4, 1.5, 0.8], [S('咬合', 2.3, 35)]),
  e('e_python2', '吞象蟒', '🐲', 7, [2.6, 1.35, 1.4, 0.9], [S('绞杀', 2.1, 40, { stun: 0.2 })]),
  e('e_icebear', '冰原巨熊', '🐻‍❄️', 8, [2.8, 1.5, 1.7, 0.85], [S('熊击', 2.4, 40)]),
  e('e_roc', '遮天巨鸟', '🦇', 9, [2.4, 1.6, 1.5, 1.7], [S('俯冲', 2.5, 45)]),
  // —— 遗迹与禁地 ——
  e('e_stoneguard', '石像守宫', '🗿', 4, [2.2, 1.3, 1.9, 0.75], [S('镇门', 1.9, 30, { shield: 0.25 })]),
  e('e_mirror', '镜中影', '🪞', 5, [1.0, 1.55, 1.0, 1.5], [S('照身', 1.9, 40)]),
  e('e_bookwraith', '书蠹', '📜', 6, [1.3, 1.6, 1.1, 1.4], [S('噬字', 1.8, 40)]),
  e('e_bell', '鸣钟傀', '🔔', 7, [2.3, 1.45, 1.7, 1.0], [S('钟鸣', 2.2, 35, { stun: 0.25 })]),
  e('e_lantern', '长明灯灵', '🏮', 8, [1.6, 1.85, 1.3, 1.5], [S('灼梦', 2.3, 40)]),
  // —— 化外与仙界 ——
  e('e_dusthall', '尘殿侍者', '🧹', 9, [2.2, 1.9, 1.8, 1.3], [S('拂尘', 2.1, 40)]),
  e('e_cloudwhale', '云海鲸', '🐋', 10, [3.6, 2.0, 2.2, 0.9], [S('鲸落', 2.6, 40)]),
  e('e_starweaver', '织星者', '✨', 10, [2.5, 2.3, 1.9, 1.5], [S('织命', 2.4, 45)]),
  e('e_lawless', '无法者', '⛓️', 11, [3.0, 2.5, 2.1, 1.3], [S('无法', 2.7, 45)]),
  e('e_echo', '道之回声', '🔊', 11, [3.8, 2.1, 2.05, 1.4],
    [S('回响', 2.5, 45), S('律鸣', 1.6, 30, { stun: 0.2 }), S('余音绕梁', 1.2, 25, { shield: 0.25 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '声起于渊', modChanges: { attackPct: 0.4, defensePct: -0.3 },
        skills: [S('空谷应', 1.2, 30, { hits: 3 }), S('律鸣', 2.6, 35)],
        once: { text: '声音从渊底一层层叠上来,越叠越厚。' } },
      { hpThreshold: 0.25, label: '万籁俱寂', modChanges: { defensePct: 0.4, attackPct: -0.25 },
        skills: [S('寂', 1.4, 25, { shield: 0.3 }), S('回响', 2.5, 35)],
        once: { text: '所有声音一起消失,连你自己的呼吸也不见了。' } }
    ] }),
  // —— 高阶小怪补池:tier 8~11,按 ±1 自动入各区遭遇池 ——
  e('e_sutraguard', '守经傀', '📿', 8, [2.3, 1.75, 1.8, 0.95],
    [S('经压', 2.0, 30, { stun: 0.18 }), S('梵唱', 1.5, 30, { shield: 0.25 })]),
  e('e_karmascale', '业秤童子', '🧿', 8, [2.0, 1.8, 1.6, 1.2],
    [S('称魂', 1.9, 40), S('秤砣落', 2.2, 25, { stun: 0.12 })]),
  e('e_thundereater', '食雷貂', '🐿️', 9, [2.2, 1.8, 1.6, 1.6],
    [S('吞雷', 2.2, 40), S('雷反刍', 1.8, 30, { stun: 0.15 })]),
  e('e_stelawan', '碑前翁仲', '🪦', 9, [2.5, 1.85, 1.9, 0.8],
    [S('碑镇', 2.0, 30, { stun: 0.2 }), S('裂碑掌', 2.4, 30)]),
  e('e_jadehare', '捣霜玉兔', '🐇', 10, [2.4, 1.9, 1.8, 1.45],
    [S('捣霜', 2.1, 40, { hits: 2 }), S('月华罩', 1.4, 30, { shield: 0.3 })]),
  e('e_bookfairy', '枕书仙童', '📖', 10, [2.45, 2.05, 1.85, 1.3],
    [S('书中剑', 2.3, 40), S('翻页', 1.7, 35, { hits: 3 })]),
  e('e_auroracarp', '溯洄锦鲤', '🎏', 10, [2.7, 1.9, 2.0, 1.0],
    [S('逆浪拍', 2.4, 35), S('鲤跃', 2.0, 40, { stun: 0.15 })]),
  e('e_zhuyin', '烛阴幼螭', '🐉', 11, [2.9, 2.1, 2.0, 1.25],
    [S('瞑目为夜', 2.6, 40), S('睁目为昼', 2.3, 35, { stun: 0.2 })]),
  e('e_ruleclerk', '执律吏', '🗝️', 11, [3.0, 2.15, 2.05, 1.3],
    [S('定罪', 2.7, 45), S('铁律加身', 1.8, 30, { shield: 0.35 })]),

  // —— 归墟余域(2026-10 扩充):水退之后露出来的渡客、旧城与无名之物。
  // 数值沿用 tier11 档(对标大道回声/烛阴幼螭),首领在大罗之影(4.05/2.2)之上小幅单调递增;
  // tier12 区域沿用「区阶 12、敌人 11 档」配方,胜率由 winrate.spec 逐区实测。
  e('e_lanternferry', '残灯渡客', '🪔', 11, [2.7, 2.1, 1.9, 1.35],
    [S('渡灯引', 2.5, 40), S('灯花落', 1.9, 30, { heal: 0.15 })]),
  e('e_wreckguard', '沉舟甲士', '⚓', 11, [3.0, 2.15, 2.1, 1.05],
    [S('折桅横扫', 2.6, 35, { stun: 0.18 }), S('锚坠', 2.2, 30)]),
  e('e_townsfolk', '故城旧民', '🏚️', 11, [2.6, 2.05, 1.95, 1.25],
    [S('旧日寒暄', 2.3, 40), S('关门', 1.8, 30, { shield: 0.3 })], { pack: 3 }),
  e('e_candlewatch', '执烛巡丁', '🕯️', 11, [2.9, 2.25, 2.0, 1.15],
    [S('喝问来人', 2.6, 35, { stun: 0.15 }), S('铁链锁拿', 2.2, 30)]),
  e('e_namelessshade', '无名之影', '👤', 11, [2.8, 2.35, 2.0, 1.4],
    [S('替你报名', 2.7, 45)]),
  e('e_stillwater', '止水', '🧊', 11, [3.0, 2.3, 2.05, 1.3],
    [S('不波', 2.4, 40, { shield: 0.35 }), S('吞声', 2.6, 35)]),
  e('e_jieboduzhu', '劫波渡主', '🌊', 11, [4.1, 2.2, 2.05, 1.3],
    [S('万流归壑', 2.8, 50, { heal: 0.28 }), S('暗涌', 1.9, 25, { stun: 0.22 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '倒淌', modChanges: { attackPct: 0.45, defensePct: -0.3 },
        skills: [S('逆流', 1.5, 30, { hits: 2 }), S('暗涌', 1.9, 30, { stun: 0.2 })],
        once: { text: '水从下游往回走,浮着的东西也跟着回头。' } },
      { hpThreshold: 0.25, label: '回涌', modChanges: { defensePct: 0.4, attackPct: -0.2 },
        skills: [S('回涌', 1.4, 25, { shield: 0.35, heal: 0.12 }), S('万流归壑', 2.8, 30, { heal: 0.2 })],
        once: { text: '退下去的水又漫回来,这一次比刚才高。' } }
    ] }),
  e('e_chaoshenghou', '潮生侯', '🐚', 11, [4.15, 2.25, 2.1, 1.3],
    [S('满城潮生', 2.6, 45, { hits: 2 }), S('候门', 1.5, 25, { shield: 0.3 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '涨潮', modChanges: { shieldPower: 0.5, attackPct: -0.15 },
        skills: [S('潮头压城', 1.2, 25, { shield: 0.3 }), S('满城潮生', 2.6, 35, { hits: 2 })],
        once: { text: '潮从街口涌进来,把青石一块块盖住。' } },
      { hpThreshold: 0.25, label: '退潮时刻', modChanges: { damageBonus: 0.5, defensePct: -0.35 },
        skills: [S('退潮·滩露', 2.6, 35, { heal: 0.15 }), S('候门', 1.5, 25, { shield: 0.25 })],
        once: { text: '潮退了,滩上露出一排不属于这座城的脚印。' } }
    ] }),
  e('e_weimingzhe', '未名者', '🔮', 11, [4.2, 2.3, 2.1, 1.35],
    [S('它叫出了你的名字', 3.0, 45), S('抹去', 1.7, 25, { stun: 0.28 }), S('无名之拥', 1.3, 22, { shield: 0.32 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.6, label: '询名', modChanges: { stunRate: 0.3, attackPct: 0.3 },
        skills: [S('问名', 1.0, 30, { stun: 0.3 }), S('它叫出了你的名字', 3.0, 35)],
        once: { text: '它开口了。你听见的是自己的名字。' } },
      { hpThreshold: 0.3, label: '名成', modChanges: { damageBonus: 0.4, speed: 2, defensePct: -0.3 },
        skills: [S('名成', 2.8, 30, { heal: 0.2 }), S('抹去', 1.7, 25, { stun: 0.28 })],
        once: { text: '它把你的名字还给了你 —— 只是从此以后,你不确定那还是不是你的。' } }
    ] }),

  // ── 余波章首领(第六、七章):水退之后才站出来的两位,数值与 tier11 同档 ──
  // 余波不是「再爬一层」,而是「旧账上门」:招式都冲着名字去,不冲血条去。
  e('e_shouxinzhe', '守姓者', '🖋', 11, [4.1, 2.22, 2.1, 1.32],
    [S('收姓', 2.6, 42, { stun: 0.12 }), S('抄谱', 1.5, 26, { shield: 0.3 }), S('捺印', 1.9, 24)],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '翻谱', modChanges: { accuracy: 0.2, attackPct: 0.2 },
        skills: [S('点名', 1.2, 28, { stun: 0.25 }), S('收姓', 2.8, 34)],
        once: { text: '他翻开谱,念了一个姓。你听见自己应了一声。' } },
      { hpThreshold: 0.25, label: '落笔', modChanges: { damageBonus: 0.45, defensePct: -0.3 },
        skills: [S('一笔划去', 3.2, 32), S('捺印', 2.2, 24, { stun: 0.18 })],
        once: { text: '他蘸了墨,在你的姓上按了一下。' } }
    ] }),
  e('e_lampbearer', '提灯人', '🏮', 11, [4.05, 2.2, 2.0, 1.5],
    [S('灯下照影', 2.2, 40, { stun: 0.15 }), S('续芯', 1.4, 24, { heal: 0.12 }), S('吹灯', 1.8, 26)],
    { isBoss: true, phases: [
      { hpThreshold: 0.6, label: '灯亮', modChanges: { accuracy: 0.25, damageBonus: 0.2 },
        skills: [S('灯照', 1.3, 26, { stun: 0.2 }), S('灯下照影', 2.4, 32)],
        once: { text: '他把灯举起来。你的影子先动了一步。' } },
      { hpThreshold: 0.3, label: '灯芯短', modChanges: { attackPct: 0.5, defensePct: -0.35, speed: 1 },
        skills: [S('吹灯', 3.1, 30), S('灯枯', 1.9, 22, { heal: 0.15 })],
        once: { text: '灯焰缩成豆大一点。四周的黑往这一点挤。' } }
    ] }),
  e('e_blankwall', '空白之墙', '🧱', 11, [4.08, 2.24, 2.1, 1.2],
    [S('抹名', 2.5, 42, { stun: 0.15 }), S('合墙', 1.4, 25, { shield: 0.35 }), S('软吞', 1.9, 24)],
    { isBoss: true, phases: [
      { hpThreshold: 0.6, label: '贴满', modChanges: { accuracy: 0.22, attackPct: 0.2 },
        skills: [S('揭纸', 1.2, 26, { stun: 0.22 }), S('墙响', 2.4, 34)],
        once: { text: '满巷的纸一起翻过来,背面全是空白。' } },
      { hpThreshold: 0.28, label: '墙开', modChanges: { damageBonus: 0.5, defensePct: -0.3 },
        skills: [S('墙开一口', 3.0, 32), S('贴回', 1.9, 24, { heal: 0.12 })],
        once: { text: '墙裂开一道口子,里头是暖的,像有人住着。' } }
    ] }),
  e('e_boatkeeper', '守船人', '🛶', 11, [4.02, 2.2, 2.05, 1.28],
    [S('拖锚', 2.4, 40, { stun: 0.18 }), S('覆舟', 1.5, 26, { shield: 0.3 }), S('湿手', 1.9, 24)],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '船底', modChanges: { attackPct: 0.4, defensePct: -0.25 },
        skills: [S('翻船', 2.6, 34), S('拖锚', 1.2, 26, { stun: 0.25 })],
        once: { text: '他弯腰,把船身从泥里拖出来一半。' } },
      { hpThreshold: 0.25, label: '同沉', modChanges: { damageBonus: 0.45, defensePct: -0.3 },
        skills: [S('同沉', 3.0, 34, { heal: 0.12 }), S('覆舟', 1.9, 24)],
        once: { text: '他抱着断桅,往水里退了一步。' } }
    ] }),
  e('e_tidelord', '引潮人', '🌊', 11, [4.06, 2.23, 2.08, 1.3],
    [S('引灯', 2.5, 40, { stun: 0.15 }), S('涨水', 1.5, 25, { shield: 0.28 }), S('数数', 1.9, 24)],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '数灯', modChanges: { accuracy: 0.2, attackPct: 0.25 },
        skills: [S('数灯', 1.3, 26, { stun: 0.2 }), S('引灯', 2.5, 34)],
        once: { text: '他开始数灯,数一盏,灭一盏。' } },
      { hpThreshold: 0.25, label: '潮没', modChanges: { attackPct: 0.5, defensePct: -0.35 },
        skills: [S('潮没', 3.0, 34), S('涨水', 1.9, 24, { shield: 0.25 })],
        once: { text: '水从滩上漫过来,灯全沉了。' } }
    ] }),
  e('e_nameborrower', '借名人', '🪞', 11, [4.09, 2.23, 2.05, 1.34],
    [S('借名', 2.6, 42, { stun: 0.12 }), S('还我', 1.5, 25, { shield: 0.3 }), S('同脸', 1.9, 24)],
    { isBoss: true, phases: [
      { hpThreshold: 0.6, label: '照面', modChanges: { accuracy: 0.22, attackPct: 0.2 },
        skills: [S('照面', 1.2, 26, { stun: 0.22 }), S('借名', 2.6, 36)],
        once: { text: '他抬起头,和你长着同一张脸。' } },
      { hpThreshold: 0.3, label: '索名', modChanges: { damageBonus: 0.48, defensePct: -0.3 },
        skills: [S('索名', 3.0, 34), S('还我', 1.9, 24)],
        once: { text: '他伸出手,掌心写着一个「还」字。' } }
    ] }),

  // ── 余波章小怪(第六、七章):墨 / 谱 / 灯 / 空 四条主题线各一 ——
  // 此前六、七章的小怪点名池与归墟余域完全重合(9 张区只有 6 种杂兵,残灯渡客复用了 4 次),
  // 两章打下来「换区不换人」。这四种按章内母题各立一手,数值留在 tier11 档内(不越 powerScale 上限),
  // 招式对着「墨线 / 名字 / 灯焰 / 空白」写,不另造数值曲线。
  e('e_inktrace', '墨痕', '🖌️', 11, [2.75, 2.05, 2.05, 1.2],
    [S('拖痕', 2.4, 40), S('濡墨', 1.7, 28, { stun: 0.15 })]),
  e('e_scribecopy', '抄谱吏', '📃', 11, [2.85, 2.1, 2.0, 1.2],
    [S('照谱点名', 2.6, 40, { stun: 0.12 }), S('按指', 1.6, 28, { shield: 0.25 })]),
  e('e_lampmoth', '扑灯蛾', '🦋', 11, [2.55, 2.2, 1.85, 1.5],
    [S('扑焰', 2.4, 42), S('翅灰迷目', 1.6, 30, { stun: 0.18 })]),
  e('e_blankface', '无面客', '😶', 11, [2.9, 2.15, 2.05, 1.3],
    [S('当面问名', 2.5, 40, { stun: 0.15 }), S('贴墙', 1.5, 28, { shield: 0.3 })]),

  // ── 支线关首领(P1-5):12 阶各一名,数值取同阶主线首领的 0.95 倍 ——
  // 支线是「多一条路」,不是「更难的一道墙」。阶段与播报照 P0-2 的口径写:
  // 写「场上发生了什么」,不写「它有多强」。
  e('e_side_frostboar', '霜背野彘', '🐗', 1, [2.5, 1.2, 0.9, 1.05],
    [S('顶撞', 1.7, 32), S('霜甲', 1.1, 20, { shield: 0.25 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.5, label: '落霜', modChanges: { defensePct: 0.35, speed: -1 },
        skills: [S('寒息', 1.5, 30, { stun: 0.15 }), S('顶撞', 1.9, 32)],
        once: { text: '它背上的霜越结越厚,蹄子踩过的地方都白了。' } },
      { hpThreshold: 0.2, label: '破霜', modChanges: { attackPct: 0.35, defensePct: -0.4 },
        skills: [S('舍身一撞', 3.0, 35), S('甩头', 1.8, 25)],
        once: { text: '霜从它背上整片崩下来,露出底下发红的皮。' } }
    ] }),
  e('e_side_bellwidow', '悬铃寡婆', '🔔', 2, [2.7, 1.28, 1.1, 1.0],
    [S('摇铃', 1.6, 32, { stun: 0.12 }), S('招魂', 1.4, 25, { heal: 0.12 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '铃声急', modChanges: { accuracy: 0.2, damageBonus: 0.25 },
        skills: [S('催魂铃', 1.8, 32, { stun: 0.18 }), S('铃阵', 1.3, 25, { hits: 2 })],
        once: { text: '铃摇得越来越快,你听见的不止一口铃。' } },
      { hpThreshold: 0.25, label: '铃碎', modChanges: { attackPct: 0.4, defensePct: -0.3 },
        skills: [S('碎铃', 2.8, 32), S('最后一声', 2.2, 20, { stun: 0.2 })],
        once: { text: '她把铃攥碎了。碎片落地的声音比铃声还响。' } }
    ] }),
  e('e_side_ashmoth', '焚灰之蛾', '🦋', 3, [2.85, 1.3, 1.15, 1.05],
    [S('灰粉', 1.5, 30, { stun: 0.15 }), S('扑火', 1.9, 32)],
    { isBoss: true, phases: [
      { hpThreshold: 0.5, label: '振翅', modChanges: { dodgeRate: 0.2, speed: 2 },
        skills: [S('灰鳞', 1.2, 30, { hits: 3 }), S('扑火', 2.1, 30)],
        once: { text: '它抖了抖翅,灰烬像雪一样落下来。' } },
      { hpThreshold: 0.2, label: '自焚', modChanges: { attackPct: 0.45, defensePct: -0.45 },
        skills: [S('焚身', 3.1, 32), S('灰尽', 1.6, 22, { heal: 0.15 })],
        once: { text: '它撞进火里,翅边的灰亮了一下。' } }
    ] }),
  e('e_side_lakemirror', '潭心镜影', '🪞', 4, [2.8, 1.45, 1.1, 1.25],
    [S('照影', 1.6, 32, { stun: 0.14 }), S('复制', 1.3, 22, { shield: 0.22 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '水面皱', modChanges: { accuracy: 0.18, dodgeRate: 0.15 },
        skills: [S('水中一击', 2.0, 32), S('影替', 1.2, 24, { shield: 0.25 })],
        once: { text: '水面一皱,你的影子先动了一下。' } },
      { hpThreshold: 0.25, label: '镜破', modChanges: { damageBonus: 0.4, defensePct: -0.3 },
        skills: [S('千片照身', 1.4, 30, { hits: 4 }), S('破镜', 2.7, 30)],
        once: { text: '镜子碎了,每一片里都有一个你,都举着兵器。' } }
    ] }),
  e('e_side_hollowmonk', '空口僧', '🧘', 5, [2.9, 1.62, 1.1, 1.35],
    [S('说空', 1.5, 32, { heal: 0.1 }), S('口业', 1.9, 30)],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '默照', modChanges: { damageReduction: 0.25, attackPct: 0.2 },
        skills: [S('闭口禅', 1.2, 28, { shield: 0.3 }), S('口业', 2.1, 30)],
        once: { text: '他把嘴闭上了。四周忽然安静得能听见自己心跳。' } },
      { hpThreshold: 0.22, label: '开口', modChanges: { attackPct: 0.5, defensePct: -0.35 },
        skills: [S('一言', 3.3, 30), S('业火', 1.8, 25, { hits: 2 })],
        once: { text: '他开了口。你一个字也没听懂,却觉得背上重了。' } }
    ] }),
  e('e_side_bloodledger', '血账先生', '📕', 6, [3.0, 1.72, 1.35, 1.15],
    [S('记账', 1.4, 28, { shield: 0.25 }), S('讨息', 1.9, 32)],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '翻账', modChanges: { critRate: 0.15, damageBonus: 0.25 },
        skills: [S('利滚利', 2.0, 30, { heal: 0.15 }), S('催账', 1.6, 28, { stun: 0.12 })],
        once: { text: '他翻开账本,纸页自己动了起来。' } },
      { hpThreshold: 0.25, label: '账清', modChanges: { damageBonus: 0.45, defensePct: -0.3 },
        skills: [S('一笔勾销', 3.2, 30), S('血印', 1.7, 25, { stun: 0.18 })],
        once: { text: '他把笔咬破了,用血在纸上画了一道。' } }
    ] }),
  e('e_side_starbeast', '星隙兽', '💫', 7, [3.25, 1.72, 1.55, 0.9],
    [S('隙行', 1.7, 30, { stun: 0.12 }), S('吞星', 2.2, 28)],
    { isBoss: true, phases: [
      { hpThreshold: 0.5, label: '裂隙开', modChanges: { accuracy: 0.2, attackPct: 0.25 },
        skills: [S('隙中扑', 2.1, 30, { hits: 2 }), S('撕空', 1.8, 28)],
        once: { text: '它身边的星屑开始往里塌。' } },
      { hpThreshold: 0.2, label: '吞尽', modChanges: { damageBonus: 0.5, defensePct: -0.3 },
        skills: [S('万物归点', 3.4, 28), S('星坠', 2.0, 24)],
        once: { text: '裂缝合上了一半。另一半怎么也合不上。' } }
    ] }),
  e('e_side_dharmabell', '法场撞钟人', '🕍', 8, [3.45, 2.0, 1.65, 1.1],
    [S('撞钟', 1.9, 30, { stun: 0.18 }), S('梵音', 1.4, 26, { heal: 0.12 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '钟鸣', modChanges: { stunRate: 0.2, defensePct: 0.2 },
        skills: [S('百八声', 1.5, 28, { hits: 3 }), S('钟压', 2.2, 30)],
        once: { text: '钟声一下一下压过来,像有人在数你的骨头。' } },
      { hpThreshold: 0.25, label: '钟裂', modChanges: { attackPct: 0.5, defensePct: -0.4 },
        skills: [S('裂钟', 3.3, 30), S('余响', 1.8, 24, { hits: 2 })],
        once: { text: '钟裂了一道。裂开的地方不再响了。' } }
    ] }),
  e('e_side_gateghost', '关前旧将', '🏚️', 9, [3.6, 1.92, 1.8, 1.18],
    [S('守关', 2.0, 30, { shield: 0.22 }), S('旧令', 1.6, 28, { stun: 0.14 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '点卯', modChanges: { attackPct: 0.3, accuracy: 0.15 },
        skills: [S('名册一划', 2.2, 30), S('旧令', 1.8, 28, { stun: 0.16 })],
        once: { text: '他从怀里掏出名册,念了几个名字,都不是你的。' } },
      { hpThreshold: 0.2, label: '关破', modChanges: { damageBonus: 0.5, defensePct: -0.35 },
        skills: [S('以身堵关', 3.4, 30), S('最后一令', 2.0, 24)],
        once: { text: '他把身子横在门里,门没关,他也不让。' } }
    ] }),
  e('e_side_riverbone', '河骨娘子', '🦴', 10, [3.72, 2.02, 1.9, 1.25],
    [S('骨渡', 1.8, 30, { stun: 0.14 }), S('捞魂', 1.5, 26, { heal: 0.15 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.55, label: '涨水', modChanges: { attackPct: 0.35, damageBonus: 0.2, defensePct: -0.25 },
        skills: [S('沉舟', 2.3, 30, { hits: 2 }), S('骨浪', 1.9, 28)],
        once: { text: '水漫到脚踝,水里全是白的。' } },
      { hpThreshold: 0.25, label: '退水', modChanges: { defensePct: 0.3, attackPct: -0.1 },
        skills: [S('捞尽', 2.6, 28, { heal: 0.2 }), S('骨渡', 2.0, 28, { stun: 0.16 })],
        once: { text: '水退下去,滩上多了一层说不清的东西。' } }
    ] }),
  e('e_side_echotwin', '答声之偶', '🎭', 11, [3.9, 2.1, 2.0, 1.3],
    [S('学舌', 1.9, 30, { stun: 0.12 }), S('答非所问', 2.1, 28)],
    { isBoss: true, phases: [
      { hpThreshold: 0.6, label: '对答', modChanges: { accuracy: 0.2, critRate: 0.1 },
        skills: [S('反问', 1.6, 28, { stun: 0.2 }), S('学舌', 2.2, 30)],
        once: { text: '你说一句,它答一句,答得比你还像你。' } },
      { hpThreshold: 0.3, label: '失声', modChanges: { damageBonus: 0.45, defensePct: -0.3 },
        skills: [S('夺声', 3.2, 30, { heal: 0.18 }), S('余音', 1.9, 26, { hits: 2 })],
        once: { text: '它忽然不答了。你发现自己也发不出声。' } }
    ] }),
  e('e_side_namelessking', '无名之王', '👑', 12, [4.2, 2.25, 2.1, 1.35],
    [S('无称', 2.4, 36), S('抹名', 1.9, 26, { stun: 0.22 })],
    { isBoss: true, phases: [
      { hpThreshold: 0.6, label: '无名', modChanges: { damageReduction: 0.2, attackPct: 0.3 },
        skills: [S('除名', 2.6, 32, { stun: 0.2 }), S('无名之阵', 1.6, 26, { hits: 3 })],
        once: { text: '它抬起手,你一时想不起自己叫什么。' } },
      { hpThreshold: 0.3, label: '归墟', modChanges: { damageBonus: 0.55, defensePct: -0.3 },
        skills: [S('万象归一', 3.6, 30), S('终末之名', 2.4, 24)],
        once: { text: '周围的东西一件件失去了名字,只剩形状。' } }
    ] })

]

export function enemyDef(id: string): EnemyDef {
  return ENEMIES.find((x) => x.id === id) ?? ENEMIES[0]
}

/**
 * 一个区域实际可遭遇的小怪池 = 区域点名的那几种 ∪ 同阶的「野怪」。
 *
 * 为什么要有「同阶野怪」这一层:表里原本有 51 种敌人,但只有 32 种被区域引用 ——
 * 野物(铁鬃野猪…遮天巨鸟)、遗迹禁地(石像守宫…长明灯灵)、化外仙界(尘殿侍者…道之回声)
 * 这三整块**无处可遇**,写了等于没写。若逐个往 12 个区域的 enemies 里手抄,
 * 既容易漏、以后加敌人还得再改一遍区域表。
 *
 * 这里改成按 tier 派生:凡「非首领」且 tier 落在本区附近(±1)的敌人,都可能出现。
 * 好处有三:
 *   ① 那三块内容立刻全部可达,不必改动任何区域数据;
 *   ② 同一区域的小怪从固定 2 种变成 4~8 种,历练不再千篇一律;
 *   ③ 以后新增敌人只要定好 tier 就自动接入,不会再出现「写了没人遇见」。
 *
 * 边界:首领永不进池(它只按胜场节奏出现);低阶区域也不会被塞进高阶怪。
 */
export function encounterPoolFor(regionEnemies: string[], tier: number): string[] {
  const named = regionEnemies.filter((id) => !enemyDef(id).isBoss)
  const near = ENEMIES
    .filter((e) => !e.isBoss && Math.abs(e.tier - tier) <= 1)
    .map((e) => e.id)
  return [...new Set([...named, ...near])]
}
