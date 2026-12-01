import type { SecretRealmState } from '@/types'
import type { RandomService } from '@/utils/random'
import { gnValue, type GNum } from '@/utils/gnum'
import {
  SECRET_REALMS, SECRET_RULES, secretRealmDef,
  type RuleTheme, type SecretRealmDef, type SecretRule
} from '@/data/secretRealms'
import { ENEMIES, enemyDef } from '@/data/enemies'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useUi } from '@/stores/ui'
import { makeEnemySnap, resolveCombat } from './combat'
import { buildPlayerSnap } from './playerSnap'
import { mergeRules } from './gauntlet'
import { grantSecretGongfa } from './gongfaGain'
import { generateEquipment } from './equipGen'
import { stoneByTier } from './formulas'
import { SECRET_ENTRY_STONE_N } from '@/data/constants'
import { createRandom } from '@/utils/random'
import { gainPetFrom } from './petGain'
import { daoistDuoOf, type DaoistState } from '@/data/companions'
import { useCompanions } from '@/stores/companions'
import { useMail } from '@/stores/mail'
import { newMail } from './mail/mailbox'

// 秘境:进本 → 掷随机规则 → 逐层打 → 通关或连败被逐。
// 规则全部落在 CombatRules 上,引擎一处消费 —— 新增一种「玩法规则」不必改 combat.ts。

export function entryCostOf(def: SecretRealmDef): GNum {
  // 2026-10 复审:门票走 stoneByTier(foeTier, SECRET_ENTRY_STONE_N),与通关石收同尺。
  // 旧 costStone 是 40/70/120/180/260 的平头数,收益按阶复利 —— 收益/门票从 7.1×
  // 漂到 618.6×,高阶秘境等于印钞。接线后七座秘境收拢在 7.8~17.2× 窄带
  // (balanceAudit.spec.ts 有正式断言守这条带),t11 门票从 260 石升到 11772 石,
  // 秘境由此变成后期真正的重复 sink。costStone 字段保留(旧档/UI 兼容),不再参与结算。
  return stoneByTier(def.foeTier, SECRET_ENTRY_STONE_N)
}

export function entryCostText(def: SecretRealmDef): string {
  return `${Math.round(gnValue(entryCostOf(def)))} 灵石`
}

export function availableRealms(major: number): SecretRealmDef[] {
  return SECRET_REALMS.filter((r) => major >= r.minMajor)
}

/**
 * 双人秘境的门禁判词(空串 = 可入)。
 * 判定借道侣的同心合击同一函数 —— 上阵两位战神、缘契皆过线,才算「并肩」。
 * 界面与 startSecretRealm 共用这一处,不各自数一遍缘契。
 */
export function duoGateReason(def: SecretRealmDef): string {
  if (!def.duo) return ''
  const comp = useCompanions()
  const states = comp.deployed
    .map((id) => comp.daoistStateOf(id))
    .filter((s): s is DaoistState => !!s && s.active)
  if (daoistDuoOf(states)) return ''
  return `需两位出战神态道侣缘契皆达 ${def.duo.minBond}`
}

/**
 * 本趟随机规则:只从**本秘境主题**的规则池里抽,不重复。
 *
 * 规则条数随层数走(3 层 → 1~2 条,4~5 层 → 2~3 条,6 层 → 3~4 条):
 * 层数多的秘境本就该承受更多约束,否则「6 层」只是把同一场仗打六遍。
 * 上限由池子大小兜(某主题只有 2 条时抽不到 4 条,不会死循环)。
 */
export function rollSecretRules(rng: RandomService, theme?: RuleTheme, layers?: number): SecretRule[] {
  const pool = theme ? SECRET_RULES.filter((r) => r.theme === theme) : [...SECRET_RULES]
  const cap = pool.length
  const want = layers ? ruleCountForLayers(layers) : 2
  const count = Math.min(cap, want, rng.int(1, 2 + Math.floor((layers ?? 3) / 2)))
  const rest = [...pool]
  const out: SecretRule[] = []
  for (let i = 0; i < count && rest.length; i++) {
    const idx = rng.int(0, rest.length - 1)
    out.push(rest.splice(idx, 1)[0])
  }
  return out
}

/** 层数 → 该秘境期望承受的规则条数上界(3→2, 4~5→3, 6→4)。 */
export function ruleCountForLayers(layers: number): number {
  return 1 + Math.floor(layers / 2)
}

/** 某座秘境当前可选的规则池(UI 与 spec 都读它,避免各自筛一遍)。 */
export function rulePoolOf(def: SecretRealmDef): SecretRule[] {
  return SECRET_RULES.filter((r) => r.theme === def.theme)
}

/**
 * 层级递进:每往下一层,敌人更硬也更狠。
 *
 * 单列成导出函数,是为了让组队副本与秘境**共用同一组系数** ——
 * 两套副本若各自写一份 0.1 / 0.12,迟早会在某次调平里只改到一处。
 */
export function layeredRules(layer: number) {
  return {
    enemyAtkMult: 1 + 0.1 * (layer - 1),
    enemyHpMult: 1 + 0.12 * (layer - 1)
  }
}

/** 该层生效的完整规则:固定规则 ⊕ 随机规则 ⊕ 层级递进(逐字段取更严一方) */
export function secretFightRules(state: SecretRealmState, layer: number) {
  const def = secretRealmDef(state.realmId)
  const rand = state.ruleIds
    .map((id) => SECRET_RULES.find((r) => r.id === id)?.rules)
    .reduce((acc, cur) => mergeRules(acc, cur), undefined as ReturnType<typeof mergeRules>)
  return mergeRules(mergeRules(def?.rules, rand), layeredRules(layer)) ?? {}
}

/**
 * 该层的敌人档:按秘境 foeTier 定标,层层加厚。
 *
 * 上限从 12 提到SECRET_MAX_TIER(=12 + EXTRA_TIER_SPAN):
 * 此前 `Math.min(12, ...)` 让foeTier 11/12 的五层/六层秘境从第 2 层起
 * **全都撞在 tier12 的同一批敌人上** —— 后面的层不是「更难」,是「重打」。
 * 现在允许秘境层把敌人推到 12 之上,再用倍率(见 secretLayerOverTierMult)
 * 承接超阶强度,让每一层都是新对手。
 */
export const EXTRA_TIER_SPAN = 3
export const SECRET_MAX_TIER = 12 + EXTRA_TIER_SPAN

// 只读 foeTier 一项 —— 组队副本的 def 没有 costStone/theme,不必为此造两份定义
export function secretLayerTier(def: { foeTier: number }, layer: number): number {
  return Math.min(SECRET_MAX_TIER, def.foeTier + layer - 1)
}

/** 超出 12 阶之后,按超出的层数补一个强度倍率(否则 tier13 与 tier12 一样强)。 */
export function secretLayerOverTierMult(tier: number): number {
  return tier <= 12 ? 1 : 1.25 ** (tier - 12)
}

/**
 * 该层的候选敌人。
 *
 * 超阶层(tier > 12)没有专属敌人定义 —— 这是**有意为之**:与其硬塞一批
 * 「13 阶敌人」数据,不如复用 tier12 的对手(它们本来就是终局敌人)再乘强度,
 * 这样超阶层的强度口径与 tier12 完全同源,不会开出第二套数值。
 */
export function enemyPoolForTier(tier: number): string[] {
  const effective = Math.min(tier, 12)
  const exact = ENEMIES.filter((e) => e.tier === effective)
  if (exact.length) return exact.map((e) => e.id)
  const near = ENEMIES.filter((e) => Math.abs(e.tier - effective) <= 1)
  return near.length ? near.map((e) => e.id) : ['e_wildwolf']
}

/**
 * 单层奖励:灵石吃倍率与层数,道韵只随层数 —— 这个分离是刻意的(免得高倍率把材料刷爆)。
 *
 * ⚠️ 层数差异化(3/4/5/6)之后,这里多了一个**层间衰减** SECRET_LAYER_REWARD_DECAY^(l-1)。
 *
 * 根因(实测):第 l 层按 `stoneByTier(foeTier + l - 1, ...)` 计价,而 stoneByTier
 * 逐阶 ×STONE_TIER_GROWTH(=1.9)。层数一多,**高阶层的绝对值以 1.9 倍叠乘**,
 * 而门票只按入口那一阶算一次 —— 于是 3 层扩到 4/5/6 层后,
 * 周天星斗阵冲到 38.9×、沉渊傀城 47.2×,远超 balanceAudit 的 18× 印钞线。
 * (这是**被旧断言掩盖的真问题**:那条断言写死 `l <= 3`,层数恒 3 时看不出来。)
 *
 * 收口方式(实测扫描 11 种组合后定):**衰减只压第 4 层起 + 高阶五座逐个反解 rewardMult**。
 * - 衰减单独用k=1.30~1.45 压不住高阶(k=3.0 才够,但那会把 4 层秘境打成收益荒漠);
 * - 逐个反解 mult 硬凑目标比值会让梯度倒挂(低阶 f4 的 mult 高于高阶 f7),
 *   所以改成「低阶两座逐字不动(7.8× / 10.5×)+ 高阶五座各解到≈13×」。
 * 结论:rewardMult 的**绝对值不再承载「阶越高收益越高」**,阶感改由 rewardMult 之外的
 * 层数/规则条数/敌人阶承担。**改层数或 mult 必须重跑 balanceAudit**。
 */
export const SECRET_LAYER_REWARD_DECAY = 3

export function secretLayerReward(tier: number, layer: number, rewardMult: number): { stone: GNum; wudao: number } {
  // 衰减只从**第 4 层**起算(指数用 layer-3):
  // 3 层秘境(碧幽/落霞)本就没有层间累加问题(foeTier 低),必须**逐字不受影响**。
  // 实测踩过两次:layer-1 会把它们压到 4.3×(跌破 7× 下界);layer-2 压到 6.2×(仍破界)。
  const damped = (8 * rewardMult * layer) / SECRET_LAYER_REWARD_DECAY ** Math.max(0, layer - 3)
  return { stone: stoneByTier(tier, Math.max(1, Math.round(damped))), wudao: layer }
}

/**
 * 双人秘境首通:记一笔并发一封留念信(无附件)。一世一次,返回本次是否为首通。
 * 唯一出口 —— 结算与测试都走这里,不各写一份。
 */
export function markDuoFirstClear(def: SecretRealmDef, now: number = Date.now()): boolean {
  if (!def.firstClearStory) return false
  const adv = useAdventure()
  if (adv.duoFirstClear.includes(def.id)) return false
  adv.duoFirstClear = [...adv.duoFirstClear, def.id]
  const letter = newMail(
    { title: `${def.name} · 首通`, body: def.firstClearStory },
    { now, id: `secret_duo_first_${def.id}` },
  )
  if (letter.ok) useMail().pushLocalMail(letter.mail)
  return true
}

export function startSecretRealm(realmId: string): { ok: boolean; reason: string } {
  const def = secretRealmDef(realmId)
  const player = usePlayer()
  const res = useResources()
  const adv = useAdventure()
  if (!def) return { ok: false, reason: '无此秘境' }
  if (adv.secretRealm && !adv.secretRealm.finished) return { ok: false, reason: '已在秘境中' }
  // 秘境与派遣历练互斥:两边都在打会让人分不清战报是谁的
  if (adv.session) return { ok: false, reason: '历练在途,先收队再入秘境' }
  if (player.major < def.minMajor) return { ok: false, reason: '境界不足' }
  // 双人秘境:门禁先于扣费 —— 凑不齐人不该先烧门票
  const duoBlock = duoGateReason(def)
  if (duoBlock) return { ok: false, reason: duoBlock }
  if (!res.spendStone(entryCostOf(def))) return { ok: false, reason: '灵石不足' }

  const picked = rollSecretRules(createRandom(), def.theme, def.layers)
  adv.secretRealm = {
    realmId, enteredAt: Date.now(), layer: 1, wins: 0, losses: 0,
    ruleIds: picked.map((r) => r.id), carriedHpPct: 1, spoils: [], finished: false
  }
  useUi().toast(`踏入${def.name};本趟规则:${picked.map((r) => r.text).join(';')}`, 'info')
  return { ok: true, reason: '' }
}

/** 打本层:胜进一层,败计一次失手;通关或连败则收本 */
export function fightSecretLayer(): { win: boolean; cleared: boolean; out: boolean } | null {
  const adv = useAdventure()
  const state = adv.secretRealm
  if (!state || state.finished) return null
  const def = secretRealmDef(state.realmId)
  if (!def) return null

  const rng = createRandom()
  const tier = secretLayerTier(def, state.layer)
  const foe = enemyDef(rng.pick(enemyPoolForTier(tier)))
  // 1.15 = 秘境整体略高于常规;再乘超阶层倍率(tier13+ 才 >1)
  const snap = makeEnemySnap(foe, 1.15 * secretLayerOverTierMult(tier))
  const rules = { ...secretFightRules(state, state.layer), playerStartHpPct: state.carriedHpPct }
  const result = resolveCombat(buildPlayerSnap(), snap, rng, rules)
  // 秘境这一场也进回放面板(与历练共用同一份战报结构)
  adv.lastBattle = {
    enemyName: `${def.name}·第${state.layer}层 ${foe.name}`,
    enemyId: foe.id, isBoss: state.layer >= def.layers, result,
    at: Date.now(), lootText: result.win ? '此层已破' : '此层失利'
  }

  const inv = useInventory()
  const res = useResources()

  if (result.win) {
    state.wins += 1
    state.carriedHpPct = Math.min(1, result.playerHpPct + def.healBetweenPct)
    const r = secretLayerReward(tier, state.layer, def.rewardMult)
    res.addStone(r.stone)
    res.addWudao(r.wudao)
    state.spoils.push(`第 ${state.layer} 层扬威:灵石 +${Math.round(gnValue(r.stone))} · 道韵 +${r.wudao}`)
    if (state.layer >= def.layers) {
      state.finished = true
      inv.acquire(generateEquipment(def.foeTier + def.layers, rng, 2))
      state.spoils.push('通关:拾得一件保底装备')
      // 秘境所得:幻境中走一遭便懂 —— 通关即得,拿完即止(见 core/gongfaGain)
      const gained = grantSecretGongfa(usePlayer().major)
      if (gained) {
        state.spoils.push(`幻境中得法:「${gained}」`)
        useUi().toast(`秘境悟法:习得「${gained}」`, 'good')
      }
      // 秘境通关记账:「寻幽」「历都」两个称号靠这个计数解锁。
      // 在此之前没有任何地方记它,那两个称号因此永远解不开。
      useGame().track('secretClears')
      // 秘境内得(ROADMAP §2.3 secret 来路):守着这处秘境的灵兽,认下打赢它的人。
      // 放在通关结算的最后,不扰动本层已消耗的随机序列;已在册的兽不入池。
      const petGained = gainPetFrom('secret', usePlayer().major, rng, { trialKind: 'secret' })
      if (petGained) state.spoils.push(`守关灵兽俯首:「${petGained.name}」`)
      // 双人秘境首通:一封只作留念的信(无附件)。一世一次,记在 adventure.duoFirstClear。
      if (markDuoFirstClear(def)) state.spoils.push(`${def.name}首通 —— 一段话封在信里`)
      useUi().toast(`通关${def.name}!`, 'good')
      return { win: true, cleared: true, out: false }
    }
    state.layer += 1
    return { win: true, cleared: false, out: false }
  }

  state.losses += 1
  usePlayer().winStreak = 0
  if (state.losses >= def.maxLosses) {
    state.finished = true
    useUi().toast(`在${def.name}中连败 ${state.losses} 阵,被阵势逐出`, 'bad')
    return { win: false, cleared: false, out: true }
  }
  return { win: false, cleared: false, out: false }
}

/** 主动放弃:零收获退出 */
export function abandonSecretRealm(): void {
  const adv = useAdventure()
  if (adv.secretRealm) adv.secretRealm.finished = true
}
