import type { CombatantSnap, UnitStats } from '@/types'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { useDongfu } from '@/stores/dongfu'
import { useEndgame } from '@/stores/endgame'
import { useMarrow } from '@/stores/marrow'
import { useCompanions } from '@/stores/companions'
import { useSettings } from '@/stores/settings'
import { artifactDef } from '@/data/artifacts'
import { assistChanceOf, ASSIST_GUARD, ASSIST_POWER, daoistDef, warriorUnitStats } from '@/data/companions'
import { petDef, petUnitStats } from '@/data/pets'
import { DEFAULT_BATTLE_YUAN } from '@/data/tables/battleConst'
import { normalizeCombatPolicy } from './combatPolicy'
import { resolveCycle, toCombatCycle } from './gongfaCycle'
import { cycleCapacity } from '@/data/gongfaCycles'

// 战斗快照:面板真值 → 解算输入的单向出口。
// 任何要进 combat.resolveCombat 的玩家侧数据必须经过这里 —— 旁路即口径分裂。

const num = (m: Record<string, number>, k: string): number => m[k] ?? 0

export function buildPlayerSnap(): CombatantSnap {
  const player = usePlayer()
  const cult = useCultivation()
  const comp = useCompanions()
  // 起手式 + 已领悟的秘术,同在一个权重池里被抽(见 combat.ts 的技能池)。
  // 秘术没解锁时 mysticSkill 为 undefined,这里自然只有起手式 —— 与本改动前逐字相同。
  // 技能书悟来的招式(§3.4,已装进技能位的那些)也进同一池 —— 三者的换算/数值全在数据表。
  const skills = [cult.mainSkill, cult.mysticSkill, ...cult.slotSkills]
    .filter((s): s is NonNullable<typeof s> => !!s)
  // §3.6 出战道侣佩戴法宝的主技能:同样并入玩家技能池,两条越级组合才在解算里可复现
  // (道侣自己不算独立单位,其技能表现为「随道侣出战的额外招式」)。未出战者为空数组。
  for (const s of comp.deployedSkills) skills.push(s)
  // 已装配法宝的主动:由 endgame 池里取(被动已并入面板,这里只给主动)
  const eg = useEndgame()
  const artifacts = eg.activeArtifacts()
    .map((id) => artifactDef(id))
    .filter((a): a is NonNullable<typeof a> => !!a)
    .map((a) => ({ name: a.active.name, interval: a.active.interval, effect: a.active.effect, power: a.active.power }))

  // 道体 mods 在快照这一层叠进面板 mods —— 与装备/法宝等来源同一汇总位置,
  // 不为道体另开通道(player store 不动)。空槽时 marrowMods 为 {},逐字等价旧行为。
  const mods: Record<string, number> = { ...(player.finalStats.mods as Record<string, number>) }
  for (const [k, v] of Object.entries(useMarrow().marrowMods)) {
    mods[k] = (mods[k] ?? 0) + v
  }

  // 丹道药力的战斗去向(§9.3/§2.2,见 pillsSpec.PILL_EFFECT_ROUTE):
  // 最终伤害乘区与技能真元消耗并入 mods(combat.ts 从 mods 取用),
  // 等级差减免走快照真值 levelDownPenalty(除咒丹 —— 快照侧唯一真值口)。
  const dong = useDongfu()
  if (dong.pillCombat.finalDamage) mods.finalDamage = (mods.finalDamage ?? 0) + dong.pillCombat.finalDamage
  if (dong.pillCombat.skillCostPct) mods.skillCostPct = (mods.skillCostPct ?? 0) + dong.pillCombat.skillCostPct

  // 随行同伴的助战:只随行者有(随行是显式选择、占唯一槽位、非道侣付灵石),
  // 概率随情谊、**威力固定**(见 data/companions 的 assistChanceOf)。
  // 与「随行加成」同一处收口 —— combat 是纯函数,一切玩家侧数据都从这里进。
  const following = comp.following
  const ally = following
    ? {
        name: following.name,
        chance: assistChanceOf(comp.stateOf(following.id)?.affinity ?? 0),
        power: ASSIST_POWER,
        guardPct: ASSIST_GUARD
      }
    : undefined

  // ---- 我方编队:上阵的战神道侣 + 随行灵兽,各成一格独立单位(见 combat 的 squad) ----
  //
  // 口径(与 data/companions、data/pets 的出战折算逐字对应):
  //   · 道侣保留「女神借力 / 战神出战」二选一 —— **只有战神形态上身**,
  //     女神仍走面板借力(不占阵位),故编队里只排 deployed ∩ 战神;
  //   · 队友强度以**主角为尺**(8~10 成),随主角进度走 —— 不另给一套绝对值;
  //   · 灵兽必须是**已收服且随行**的那一只(与 player.petMods 同一道闸:
  //     未收服不给任何东西,更不该替你去打)。
  const hero: UnitStats = {
    attack: player.finalStats.attack,
    defense: player.finalStats.defense,
    maxHp: player.finalStats.maxHp,
    speed: player.finalStats.speed
  }
  const squad: CombatantSnap[] = []
  for (const id of comp.deployed) {
    const st = comp.daoistStateOf(id)
    if (!st || !st.active || st.mode !== 'warrior') continue
    const def = daoistDef(id)
    if (!def) continue
    const u = warriorUnitStats(def, st, hero)
    squad.push({
      name: def.name, icon: def.name.slice(0, 1),
      attack: u.attack, defense: u.defense, maxHp: u.maxHp, speed: u.speed,
      mods: {}, skills: []
    })
  }
  if (player.petId && player.ownedPetIds.includes(player.petId)) {
    const pdef = petDef(player.petId)
    if (pdef) {
      const u = petUnitStats(pdef, hero, player.petRankOf(player.petId), player.petLevelOf(player.petId))
      squad.push({
        name: pdef.name, icon: pdef.name.slice(0, 1),
        attack: u.attack, defense: u.defense, maxHp: u.maxHp, speed: u.speed,
        mods: {}, skills: []
      })
    }
  }

  // F-11:策略只在玩家侧进快照。编辑层可能存着已换掉的旧招式,normalize 会按当前技能池剔除;
  // 没有可用规则时返回 null,不挂字段 —— 战斗仍走旧路径。
  const policy = normalizeCombatPolicy(useSettings().combatPolicy, skills)

  // F-01 周天盘:只认当前真正装备的功法(main + sub);盘面外的旧 id 不参与结算。
  // 没有相生/相克时不挂 cycle 字段 —— 战斗侧不取任何额外随机数,旧路径逐字不变。
  const equipped = [cult.mainGongfa, ...cult.subGongfa].filter((id): id is string => !!id)
  const cycleRes = resolveCycle(player.cycleOrder, cycleCapacity(player.major), equipped)
  // 相生只抬「链末端功法的招式」;只有主修贡献战斗招式,故末端不是主修时不挂 tail。
  const tailSkill = cycleRes.tail === cult.mainGongfa ? cult.mainSkill?.name : undefined
  const cycle = toCombatCycle(cycleRes, tailSkill)

  return {
    name: player.name,
    attack: player.finalStats.attack,
    defense: player.finalStats.defense,
    maxHp: player.finalStats.maxHp,
    speed: player.finalStats.speed,
    mods,
    skills,
    ...(policy ? { policy } : {}),
    ...(cycle ? { cycle } : {}),
    artifacts,
    ally,
    squad: squad.length ? squad : undefined,
    // §2.1「抗性」:五种控制抗性从面板 mods 派生。此前 playerSnap 从不填 resists,
    // 于是敌方技能里的虚弱/魅惑/昏睡/禁法(见 fourFormula.RESIST_KEY_OF)对玩家必中。
    // 口径与 fourFormula 一致:冰冻命中「眩晕」抗性,故眩晕这一格读的是抗震慑。
    resists: {
      眩晕: num(mods, 'stunResist'),
      虚弱: num(mods, 'weakenResist'),
      魅惑: num(mods, 'charmResist'),
      昏睡: num(mods, 'sleepResist'),
      禁法: num(mods, 'sealResist')
    },
    // levelDiff 在表里是负数(除咒丹 −1 = 等级差 −1);快照口径是「减免量」,故取反。
    levelDownPenalty: Math.max(0, -(dong.pillCombat.levelDiff)),
    // 真元(§3.1 每技能恒定消耗 2000;§6.2 秘籍淬炼 / 血练真元方向点数):基线 + 法宝成长。
    // 未佩任何法宝时 treasureYuan 为 0,与本改动前逐字相同(combat 侧缺省也是同一个 DEFAULT)。
    yuan: DEFAULT_BATTLE_YUAN + cult.treasureYuan
  }
}
