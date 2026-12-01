import { describe, expect, it, beforeEach } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useCultivation } from '@/stores/cultivation'
import { useEndgame } from '@/stores/endgame'
import { useCompanions } from '@/stores/companions'
import { profileFromLegacy } from '@/core/linggenGen'
import { ARTIFACTS, artifactDef, artifactsAtTier } from '@/data/artifacts'
import {
  COMPANIONS, DAOISTS, FORMATION_PRESET_MAX,
  TALK_COOLDOWN_MS, mayMeetAt, warriorPower
} from '@/data/companions'
import { PETS } from '@/data/pets'
import { AD_UNITS } from '@/core/ads'
import { RIDDLES, COUPLETS, FORTUNES } from '@/data/loreGames'
import { dailyPaperOrder, fortuneOf } from '@/core/loreGames'

// 法宝与同游者这两套东西,此前是**纯数据**:
//   · endgame.addArtifact 全项目无人调用 → 法宝拿不到
//   · companions.meet 全项目无人调用 → 同游者遇不到
// 于是就算做出界面也永远是空列表。这组用例守住「真的拿得到 / 真的遇得见」。

/** 连谈 n 次:每次把时钟往前推一个冷却,以越过交谈闸门(闸门本身另有用例守) */
const TALK_BASE = 1_700_000_000_000
function talkTimes(
  comp: ReturnType<typeof useCompanions>, id: string, topic: string, n: number
) {
  for (let i = 0; i < n; i++) comp.talk(id, topic, TALK_BASE + i * TALK_COOLDOWN_MS)
}

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return player
}

describe('法宝:数据完整', () => {
  it('每件法宝都有被动与主动,且主动有真实效果', () => {
    expect(ARTIFACTS.length).toBeGreaterThan(0)
    for (const a of ARTIFACTS) {
      expect(Object.keys(a.passive).length, `${a.name} 缺被动`).toBeGreaterThan(0)
      expect(a.active.name.length).toBeGreaterThan(0)
      expect(a.active.interval).toBeGreaterThan(0)
      expect(a.active.power).toBeGreaterThan(0)
      expect(['damage', 'drain', 'shield', 'heal', 'stun', 'weaken']).toContain(a.active.effect)
    }
  })

  it('阶数越低的区域,可掉的种类越少(不是一开始就全给)', () => {
    const t1 = artifactsAtTier(1)
    const t9 = artifactsAtTier(9)
    expect(t1.length).toBeLessThanOrEqual(t9.length)
    expect(t1.length).toBeGreaterThan(0)
  })

  it('未知 id 不炸', () => {
    expect(artifactDef('af_nope')).toBeUndefined()
  })
})

describe('法宝:真的拿得到(获得途径)', () => {
  beforeEach(() => freshStores())

  it('首领掉落会进「已获得」,但不自动佩上', () => {
    newChar()
    const eg = useEndgame()
    const pool = artifactsAtTier(1)
    expect(pool.length).toBeGreaterThan(0)
    // 直接从掉落结构走一遍:模拟 afterWin 给出 artifact 后的落账
    const id = pool[0].id
    const isNew = !eg.artifacts.includes(id)
    eg.addArtifact(id)
    expect(isNew).toBe(true)
    expect(eg.artifacts).toContain(id)
    // 关键:进了库不等于在身上 —— 带哪三件是玩家的决定
    expect(eg.equippedArtifacts).not.toContain(id)
  })

  it('重复获得不重复记账', () => {
    newChar()
    const eg = useEndgame()
    const id = ARTIFACTS[0].id
    eg.addArtifact(id)
    eg.addArtifact(id)
    expect(eg.artifacts.filter((x) => x === id)).toHaveLength(1)
  })

  it('佩戴上限三人,超出被拒且给出原因', () => {
    newChar()
    const eg = useEndgame()
    const ids = ARTIFACTS.slice(0, 4).map((a) => a.id)
    for (const id of ids) eg.addArtifact(id)
    expect(eg.equipArtifact(ids[0]).ok).toBe(true)
    expect(eg.equipArtifact(ids[1]).ok).toBe(true)
    expect(eg.equipArtifact(ids[2]).ok).toBe(true)
    const r = eg.equipArtifact(ids[3])
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('满')
  })

  it('未获得的不许佩', () => {
    newChar()
    const eg = useEndgame()
    const r = eg.equipArtifact(ARTIFACTS[0].id)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('尚未获得')
  })

  it('佩上的法宝被动真的进面板', () => {
    newChar()
    const player = usePlayer()
    const eg = useEndgame()
    // 找一件有主动被动的(词条非空)
    const target = ARTIFACTS.find((a) => (a.passive as Record<string, number>).attackPct)!
    const before = player.finalStats.mods.attackPct ?? 0
    eg.addArtifact(target.id)
    eg.equipArtifact(target.id)
    const after = player.finalStats.mods.attackPct ?? 0
    expect(after).toBeGreaterThan(before)
  })
})

describe('同游者:数据完整', () => {
  it('每人都有来历、脾气与好恶', () => {
    expect(COMPANIONS.length).toBeGreaterThan(0)
    for (const c of COMPANIONS) {
      expect(c.intro.length, `${c.name} 缺自我介绍`).toBeGreaterThan(0)
      expect(c.from.length, `${c.name} 缺来历`).toBeGreaterThan(0)
      expect(c.likes.length, `${c.name} 无偏爱话题`).toBeGreaterThan(0)
      expect(c.where.length, `${c.name} 无处可遇`).toBeGreaterThan(0)
    }
  })

  it('相遇条件与区域标签真的能对上(否则永远遇不到)', () => {
    // 每位同游者的 where 至少要能在某个区域的事件标签里出现
    const allTags = new Set(['mountain', 'wild', 'water', 'ghost', 'void', 'town', 'battle', 'karma', 'fortune'])
    for (const c of COMPANIONS) {
      const ok = c.where.some((w) => allTags.has(w))
      expect(ok, `${c.name} 的 where=${c.where.join('/')} 不与任何区域标签相符`).toBe(true)
    }
    // mayMeetAt 本身也要真的判真一次
    expect(mayMeetAt(COMPANIONS[0], COMPANIONS[0].where)).toBe(true)
  })
})

describe('同游者:真的遇得见(相遇途径)', () => {
  beforeEach(() => freshStores())

  it('遇过一次即记入,且不重复相遇', () => {
    newChar()
    const comp = useCompanions()
    const id = COMPANIONS[0].id
    expect(comp.meet(id)).toBe(true)
    expect(comp.seen).toHaveLength(1)
    expect(comp.meet(id)).toBe(false)   // 已遇过
    expect(comp.seen).toHaveLength(1)
  })

  it('未知 id 不许遇见', () => {
    newChar()
    expect(useCompanions().meet('c_nope')).toBe(false)
  })

  it('相遇需要境界与地域都对得上', () => {
    newChar()
    const comp = useCompanions()
    const high = COMPANIONS.find((c) => c.minMajor >= 5)!
    // 低境界:候选为空
    expect(comp.candidatesAt(high.where, 0)).not.toContain(high.id)
    // 够境界且地域对:应出现
    expect(comp.candidatesAt(high.where, high.minMajor)).toContain(high.id)
  })

  it('交谈按脾气与好恶给出不同反应,情谊随之上落', () => {
    newChar()
    const comp = useCompanions()
    const c = COMPANIONS.find((x) => x.likes.length > 0 && x.dislikes.length > 0)!
    comp.meet(c.id)
    const liked = comp.talk(c.id, c.likes[0], TALK_BASE)!
    const disliked = comp.talk(c.id, c.dislikes[0], TALK_BASE + TALK_COOLDOWN_MS)!
    expect(liked.delta).toBeGreaterThan(0)
    expect(disliked.delta).toBeLessThan(0)
    expect(liked.line).not.toBe(disliked.line)
  })

  it('交谈有冷却:同一个人冷却未过时再谈不作数', () => {
    newChar()
    const comp = useCompanions()
    const c = COMPANIONS.find((x) => x.likes.length > 0)!
    comp.meet(c.id)
    expect(comp.talk(c.id, c.likes[0], TALK_BASE)).not.toBeNull()
    const after = comp.stateOf(c.id)!.affinity
    // 冷却未过:按下去也不返回,情谊不动
    expect(comp.talk(c.id, c.likes[0], TALK_BASE + TALK_COOLDOWN_MS - 1)).toBeNull()
    expect(comp.stateOf(c.id)!.affinity).toBe(after)
    // 冷却一到:又能谈
    expect(comp.talk(c.id, c.likes[0], TALK_BASE + TALK_COOLDOWN_MS)).not.toBeNull()
    expect(comp.stateOf(c.id)!.affinity).toBeGreaterThan(after)
  })

  it('冷却按人各论:跟甲谈过,不挡着跟乙谈', () => {
    newChar()
    const comp = useCompanions()
    const a = COMPANIONS[0]
    const b = COMPANIONS[1]
    comp.meet(a.id)
    comp.meet(b.id)
    comp.talk(a.id, a.likes[0] ?? 'dao', TALK_BASE)
    expect(comp.talk(b.id, b.likes[0] ?? 'dao', TALK_BASE)).not.toBeNull()
  })

  it('情谊不越 0~100 边界', () => {
    newChar()
    const comp = useCompanions()
    const c = COMPANIONS.find((x) => x.dislikes.length > 0)!
    comp.meet(c.id)
    talkTimes(comp, c.id, c.dislikes[0], 30)
    expect(comp.stateOf(c.id)!.affinity).toBe(0)
  })

  it('作别之后仍在名册里,但不再同行', () => {
    newChar()
    const comp = useCompanions()
    const id = COMPANIONS[0].id
    comp.meet(id)
    const line = comp.depart(id)
    expect(line).toBeTruthy()
    expect(comp.stateOf(id)!.active).toBe(false)
    expect(comp.seen).toHaveLength(1)      // 名册仍记着
    expect(comp.active).toHaveLength(0)    // 但不在同行之列
  })

  it('情谊不产生任何属性(这条是这套东西的底线)', () => {
    newChar()
    const player = usePlayer()
    const comp = useCompanions()
    const c = COMPANIONS[0]
    comp.meet(c.id)
    const before = JSON.stringify(player.finalStats.mods)
    // 疯狂刷好感
    talkTimes(comp, c.id, c.likes[0] ?? 'dao', 50)
    const after = JSON.stringify(player.finalStats.mods)
    expect(after).toBe(before)
  })

  it('talkReadyIn 与冷却同步:谈完报剩余,到点归零', () => {
    newChar()
    const comp = useCompanions()
    const c = COMPANIONS[0]
    comp.meet(c.id)
    expect(comp.talkReadyIn(c.id, TALK_BASE)).toBe(0)   // 还没谈过
    comp.talk(c.id, c.likes[0] ?? 'dao', TALK_BASE)
    expect(comp.talkReadyIn(c.id, TALK_BASE)).toBe(TALK_COOLDOWN_MS)
    expect(comp.talkReadyIn(c.id, TALK_BASE + TALK_COOLDOWN_MS - 60_000)).toBe(60_000)
    expect(comp.talkReadyIn(c.id, TALK_BASE + TALK_COOLDOWN_MS)).toBe(0)
  })

  it('转世:人还在,但不再同行', () => {
    newChar()
    const comp = useCompanions()
    const id = COMPANIONS[0].id
    comp.meet(id)
    comp.resetForRebirth()
    expect(comp.seen).toHaveLength(1)
    expect(comp.stateOf(id)!.active).toBe(false)
  })
})

describe('同游者:存档自愈', () => {
  beforeEach(() => freshStores())

  it('名册里的假 id 与坏情谊被清理', () => {
    newChar()
    const comp = useCompanions()
    comp.seen = [
      { id: COMPANIONS[0].id, metAt: Date.now(), affinity: 999, active: true, sharedOutings: 1 },
      { id: 'c_ghost', metAt: Date.now(), affinity: 10, active: true, sharedOutings: 0 }
    ] as never
    comp.sanitize()
    expect(comp.seen).toHaveLength(1)
    expect(comp.stateOf(COMPANIONS[0].id)!.affinity).toBe(100)  // 夹到上限
  })

  it('seen 不是数组时归一成空名册,不炸', () => {
    newChar()
    const comp = useCompanions()
    comp.seen = 'oops' as never
    comp.sanitize()
    expect(Array.isArray(comp.seen)).toBe(true)
    expect(comp.seen).toEqual([])
  })
})

// ============================================================================
// 机制骨架接线守卫(2026-10-10)
//
// reachability.ts 只守「产出物品 id」——「定义在 core/stores、却没人调用」的
// 系统/机制骨架正是它的盲区:百工技艺、星象加成、通途层、事件余波都因此静静烂掉,
// 而界面上还照旧写着「都接完了」。这一组改用源码扫描,把「定义了、无人调」变成红灯:
// 下面每个符号都必须被至少一处**生产代码**引用(排除其定义文件本身、排除 *.spec.ts)。
//
// 定位:这是**回归守卫**——只保证这些已接的骨架不被重新断开,不负责发现未来的新骨架。
// 发现新骨架仍需主动扫描(该盲区见 docs/REACHABILITY_SPEC.md)。
// ============================================================================

const MUST_BE_CONSUMED: { symbol: string; definer: string; what: string }[] = [
  // 本会话新接的四处漏接
  { symbol: 'mansionEventLuck', definer: 'core/astronomy.ts', what: '星象际遇加成' },
  { symbol: 'onRebirth', definer: 'stores/endgame.ts', what: '道途随转世重置' },
  { symbol: 'noteUsed', definer: 'stores/lore.ts', what: '灵材第三层「通途」' },
  { symbol: 'recordEvent', definer: 'core/worldMemory.ts', what: '事件余波记账' },
  { symbol: 'shouldTriggerAftermath', definer: 'core/worldMemory.ts', what: '事件余波触发' },
  { symbol: 'aftermathText', definer: 'core/worldMemory.ts', what: '事件余波文案' },
  // 百工技艺:产出点 × 消耗点(双向锁见 core/craftReachability.spec)
  { symbol: 'gainBrew', definer: 'core/craft.ts', what: '百工技艺·炼丹产出' },
  { symbol: 'gainEnhance', definer: 'core/craft.ts', what: '百工技艺·强化产出' },
  { symbol: 'gainSign', definer: 'core/craft.ts', what: '百工技艺·签名产出' },
  { symbol: 'alchemyPurityMult', definer: 'core/craft.ts', what: '百工技艺·配伍效果' },
  { symbol: 'alchemyFailRate', definer: 'core/craft.ts', what: '百工技艺·凝丹效果' },
  { symbol: 'enhanceStepMult', definer: 'core/craft.ts', what: '百工技艺·锻打效果' },
  { symbol: 'signValueMult', definer: 'core/craft.ts', what: '百工技艺·铭纹效果' },
  // 更早的一处(本文件别的 describe 已做行为守卫,此处再兜一道静态线)
  { symbol: 'addArtifact', definer: 'stores/endgame.ts', what: '法宝获得' },
  // 战争迷雾:纯表现层骨架也得真被接线(否则设置页/视图看着有、实际不生效)
  { symbol: 'nextExplored', definer: 'core/fogOfWar.ts', what: '已探索并集刷新' },
  { symbol: 'fogStateOf', definer: 'core/fogOfWar.ts', what: '迷雾两态判定' },
  { symbol: 'fogOn', definer: 'stores/settings.ts', what: '迷雾开关' },
  { symbol: 'fogOpacity', definer: 'stores/settings.ts', what: '迷雾透明度档' },
  { symbol: 'fogRefreshMs', definer: 'stores/settings.ts', what: '迷雾刷新间隔' },
  // 荒驿灯火:纯口味小样的入口开关也必须真被视图消费,避免设置页有开关却不生效
  { symbol: 'pixelQuestOn', definer: 'stores/settings.ts', what: '荒驿灯火入口开关' },
  // 主线剧情与章节关卡:章节表 / 编号 / 触发 / 出队落档,每一环都得真被调用
  { symbol: 'CHAPTERS', definer: 'data/chapters.ts', what: '主线章节表' },
  { symbol: 'storyDef', definer: 'data/story.ts', what: '剧情表查询' },
  { symbol: 'regionCode', definer: 'core/mainline.ts', what: '关卡编号(1-1)' },
  { symbol: 'storyOnEnter', definer: 'core/mainline.ts', what: '进关剧情触发' },
  { symbol: 'storyOnChapterClear', definer: 'core/mainline.ts', what: '章节收束触发' },
  { symbol: 'dismissStory', definer: 'core/mainline.ts', what: '剧情出队落档' },
  { symbol: 'markStorySeen', definer: 'stores/adventure.ts', what: '剧情已看落档' },
  // 交互式剧情章节管理界面:小节/状态/播放/分支 + galgame 存档位 —— 每一环都得真被界面调
  { symbol: 'chapterSections', definer: 'core/mainline.ts', what: '章节小节列表' },
  { symbol: 'chapterStatus', definer: 'core/mainline.ts', what: '章节三态判定' },
  { symbol: 'playSection', definer: 'core/mainline.ts', what: '点小节进入剧情' },
  { symbol: 'chooseStory', definer: 'core/mainline.ts', what: '选项分支推进' },
  { symbol: 'saveStorySlot', definer: 'core/storySave.ts', what: '剧情存档' },
  { symbol: 'loadStorySlot', definer: 'core/storySave.ts', what: '剧情读档(完整回滚)' },
  { symbol: 'clearStorySlot', definer: 'core/storySave.ts', what: '剧情清档' },
  { symbol: 'writeSlot', definer: 'stores/storySave.ts', what: '存档位写入' },
  { symbol: 'setChapterOrder', definer: 'stores/storySave.ts', what: '章节拖拽排序' },
  { symbol: 'resetForRebirth', definer: 'stores/storySave.ts', what: '剧情存储随世清空' },
  { symbol: 'recordChoice', definer: 'stores/storySave.ts', what: '分支选择记账' },
  // 终章·终局决战:解锁门 / 打一场 / 通关落账 —— 三环都必须在界面侧真被调用
  { symbol: 'finaleUnlocked', definer: 'core/finale.ts', what: '终章解锁门' },
  { symbol: 'runFinale', definer: 'core/finale.ts', what: '终局决战解算' },
  { symbol: 'completeFinale', definer: 'core/finale.ts', what: '终章通关落账' },
  { symbol: 'finaleCleared', definer: 'stores/endgame.ts', what: '终章已破落档' },
  // 长线运营地基:内容注册表 / 余波章延伸接口 / 三层版本门 / 功能开关 —— 每一环都得真被调用
  { symbol: 'POSTGAME_HOOKS', definer: 'data/postgame.ts', what: '余波章钩子表' },
  { symbol: 'postFinaleAvailable', definer: 'core/postfinale.ts', what: '余波章可玩列表' },
  { symbol: 'postFinaleHooks', definer: 'core/postfinale.ts', what: '余波章全部钩子' },
  { symbol: 'playPostFinale', definer: 'core/postfinale.ts', what: '余波章播放' },
  { symbol: 'contentById', definer: 'content/registry.ts', what: '内容注册表查询' },
  { symbol: 'entryLoadable', definer: 'content/registry.ts', what: '内容版本门' },
  { symbol: 'CONTENT_VERSION', definer: 'data/version.ts', what: '内容版本号' },
  { symbol: 'contentLoadable', definer: 'data/version.ts', what: '内容可加载判定' },
  { symbol: 'flag', definer: 'core/featureFlags.ts', what: '功能开关读取' },
  { symbol: 'applyFeatureFlags', definer: 'core/featureFlags.ts', what: '功能开关落地' },
  { symbol: 'clearFeatureFlags', definer: 'core/featureFlags.ts', what: '功能开关回落' },
  // P1 运营系统:赛季 / 活动池 / 日历 —— 每一环都得真被生产代码引用
  { symbol: 'SEASONS', definer: 'data/season.ts', what: '赛季数据表' },
  { symbol: 'seasonById', definer: 'data/season.ts', what: '赛季按 id 查' },
  { symbol: 'currentSeason', definer: 'data/season.ts', what: '按时段取当前赛季' },
  { symbol: 'SEASON_EXP_BY_ACTION', definer: 'data/season.ts', what: '赛季经验来源表(唯一来源)' },
  { symbol: 'SEASON_OFFLINE_HINT', definer: 'data/season.ts', what: '赛季离线提示' },
  { symbol: 'ACTIVITY_SLOTS', definer: 'data/activityPool.ts', what: '活动位数据表' },
  { symbol: 'activityById', definer: 'data/activityPool.ts', what: '活动按 id 查' },
  { symbol: 'alwaysSlotDefs', definer: 'data/activityPool.ts', what: '常驻活动位列表' },
  { symbol: 'rotateSlotDefs', definer: 'data/activityPool.ts', what: '轮换活动位列表' },
  { symbol: 'periodIndexOf', definer: 'core/calendar.ts', what: '当前轮换周期序号' },
  { symbol: 'activeRotation', definer: 'core/calendar.ts', what: '当前轮换出位活动' },
  { symbol: 'calendarView', definer: 'core/calendar.ts', what: '运营日历视图(唯一出口)' },
  { symbol: 'seasonEnabled', definer: 'core/season.ts', what: '赛季系统开关' },
  { symbol: 'activeSeason', definer: 'core/season.ts', what: '当前赛季取用' },
  { symbol: 'seasonTierOf', definer: 'core/season.ts', what: '经验算档位' },
  { symbol: 'tierReward', definer: 'core/season.ts', what: '取某档奖励定义' },
  { symbol: 'claimableTiers', definer: 'core/season.ts', what: '可领档位列表' },
  { symbol: 'readSeasonView', definer: 'core/season.ts', what: '赛季视图(唯一出口)' },
  // P3 长线成长:修行簿 / 传承 / 收集总目标 / 里程碑纪元 —— 数据 / 唯一出口 / provider 注入 / 领奖逐环都得真被引用
  { symbol: 'META_LEVEL_TIERS', definer: 'data/metagrowth.ts', what: '修行簿等级曲线' },
  { symbol: 'PRESTIGE_TIERS', definer: 'data/metagrowth.ts', what: '传承阶表' },
  { symbol: 'COLLECTION_GOALS', definer: 'data/metagrowth.ts', what: '收集总目标表' },
  { symbol: 'ERAS', definer: 'data/metagrowth.ts', what: '里程碑纪元表' },
  { symbol: 'readMetaView', definer: 'core/metagrowth.ts', what: '长线视图(唯一出口)' },
  { symbol: 'metaProviderMods', definer: 'core/metagrowth.ts', what: '长线加成合并出口' },
  { symbol: 'metaEnabled', definer: 'core/metagrowth.ts', what: '长线系统开关' },
  { symbol: 'registerMetaModsProvider', definer: 'stores/player.ts', what: '长线加成注入位' },
  { symbol: 'claimEra', definer: 'stores/meta.ts', what: '纪元领奖' },
  // 破境体验(2026-10):进度节点 / 连败保底 / 引劫读条 / 渡劫预告 —— 每一环都得真被生产代码引用
  { symbol: 'breakthroughStages', definer: 'core/breakthroughStages.ts', what: '破境进度节点清单' },
  { symbol: 'breakthroughStreakBonus', definer: 'core/formulas.ts', what: '小关连败保底率' },
  { symbol: 'breakthroughScarBonus', definer: 'core/formulas.ts', what: '大关劫痕淬体加成' },
  { symbol: 'breakthroughMinorLossPct', definer: 'core/formulas.ts', what: '小关连败折损递减' },
  { symbol: 'channelDurationSec', definer: 'core/tribulationChannel.ts', what: '引劫读条时长' },
  { symbol: 'channelProgress', definer: 'core/tribulationChannel.ts', what: '引劫读条进度' },
  { symbol: 'channelLeftSec', definer: 'core/tribulationChannel.ts', what: '引劫读条剩余' },
  { symbol: 'tribulationGongfaPreview', definer: 'core/gongfaGain.ts', what: '渡劫功法预告' },
  { symbol: 'breakthroughViewOf', definer: 'core/breakthrough.ts', what: '破境结算视图(唯一入口)' },
  { symbol: 'attemptGuaranteedBreakthrough', definer: 'core/breakthrough.ts', what: '看广告保过晋级(激励视频入口唯一兑现)' },
  { symbol: 'startTribChannel', definer: 'core/breakthrough.ts', what: '入定引劫' },
  { symbol: 'abortTribChannel', definer: 'core/breakthrough.ts', what: '中断引劫' },
  { symbol: 'settleTribChannel', definer: 'core/breakthrough.ts', what: '引劫读条到期结算' },
  // 破境强化(2026-10):劫中出招 / 逐道伤害同源 / 劫前备劫物 / 新劫种附加层 —— 每一环都得真被引用
  { symbol: 'tribWaveDamage', definer: 'core/tribulation.ts', what: '逐道伤害唯一源(三处同源)' },
  { symbol: 'rollTribNoise', definer: 'core/tribulation.ts', what: '逐道天威浮动预掷' },
  { symbol: 'tribWaveForecast', definer: 'core/tribulation.ts', what: '逐道预计线' },
  { symbol: 'createTribRun', definer: 'core/tribulationRun.ts', what: '开劫(冻结快照)' },
  { symbol: 'advanceTribRun', definer: 'core/tribulationRun.ts', what: '劫中逐道推进' },
  { symbol: 'peekTribWave', definer: 'core/tribulationRun.ts', what: '本道预览' },
  { symbol: 'skillUsable', definer: 'core/tribulationRun.ts', what: '招式可用判定' },
  { symbol: 'tribRunSkill', definer: 'core/breakthrough.ts', what: '劫中出招兑现' },
  { symbol: 'TRIB_SKILLS', definer: 'data/tribSkills.ts', what: '劫中招式数据表' },
  { symbol: 'tribSkillCost', definer: 'data/tribSkills.ts', what: '劫中招式代价' },
  { symbol: 'tribulationAugment', definer: 'data/tribulationAugments.ts', what: '劫种附加层查询' },
  { symbol: 'tribulationAugmentDef', definer: 'data/tribulationAugments.ts', what: '劫种附加定义' },
  { symbol: 'TRIB_PREPS', definer: 'data/tribPreps.ts', what: '备劫物数据表' },
  { symbol: 'tribPrepCost', definer: 'data/tribPreps.ts', what: '备劫物价' },
  { symbol: 'prepActive', definer: 'core/tribulationPrep.ts', what: '备劫物已备读数' },
  { symbol: 'usePrep', definer: 'core/tribulationPrep.ts', what: '备劫物兑现' },
  // 破境气象与身份(2026-10):异象文案 / 道基铭刻 / 图鉴天劫节 —— 皆须真被引用
  { symbol: 'realmPhenomenonOf', definer: 'data/realmPhenomena.ts', what: '破境气象查询' },
  { symbol: 'tribEpitaphOf', definer: 'core/tribulationRun.ts', what: '道基铭刻派生' },
  { symbol: 'codexTribulations', definer: 'data/codex.ts', what: '图鉴天劫节聚合' },
  // 图鉴分册(2026-10,借鉴参考游戏 LingShouTuJianPanel 等分册范式):灵兽册聚合 —— 须真被引用
  { symbol: 'codexPets', definer: 'data/codex.ts', what: '图鉴灵兽册聚合' },
  // 灵兽养成面板群(2026-10,借鉴参考游戏 ChongwuXiulianPanel / PeiYuLingShouPanel / LingShouFuHuaPanel 的信息架构):
  // 数据(神通表 / 成长曲线)→ 唯一算法(core/petTraining)→ store(修炼 · 升格 · 装配)→ 面板,每一环都得真被引用
  { symbol: 'PET_SKILLS', definer: 'data/pets.ts', what: '灵兽神通数据表' },
  { symbol: 'PET_SKILL_MOD_CAP', definer: 'data/pets.ts', what: '神通单条幅度上限(≤5%)' },
  { symbol: 'petSkillDef', definer: 'data/pets.ts', what: '神通按 id 查' },
  { symbol: 'PET_LEVEL_MAX', definer: 'data/pets.ts', what: '修炼层数上限' },
  { symbol: 'PET_RANK_MAX', definer: 'data/pets.ts', what: '升格格数上限' },
  { symbol: 'petRankMaxOf', definer: 'data/pets.ts', what: '单只兽可升格数(3 品无格可升)' },
  { symbol: 'petGrownRatio', definer: 'data/pets.ts', what: '养成后的折成比例(唯一成长曲线)' },
  { symbol: 'nextGrowthStep', definer: 'core/petTraining.ts', what: '下一档养成路与消耗' },
  { symbol: 'canLearnSkill', definer: 'core/petTraining.ts', what: '神通只许本兽自带候选' },
  { symbol: 'petSkillMods', definer: 'core/petTraining.ts', what: '神通词条(并入既有灵兽出口)' },
  { symbol: 'petNextStep', definer: 'stores/player.ts', what: '养成面板读下一档' },
  { symbol: 'advancePetGrowth', definer: 'stores/player.ts', what: '修炼 / 升格兑现' },
  { symbol: 'equipPetSkill', definer: 'stores/player.ts', what: '神通装配' },
  { symbol: 'PetGrowthPanel', definer: 'components/PetGrowthPanel.vue', what: '灵兽养成面板' },
  // 魂印·洗炼锁定(2026-10,借鉴参考游戏「魂卡洗炼满觉醒魂印」):数据表 / 唯一派生 / 洗炼价目 / 可锁上限 —— 每环都须真被引用
  { symbol: 'SOUL_MARKS', definer: 'data/soulMarks.ts', what: '魂印数据表' },
  { symbol: 'soulMarkOf', definer: 'core/soulMark.ts', what: '魂印唯一派生' },
  { symbol: 'soulAwakened', definer: 'core/soulMark.ts', what: '通洗觉醒判定' },
  { symbol: 'washCost', definer: 'core/inventoryServices.ts', what: '洗炼价目(锁定加价)' },
  { symbol: 'sealCapacity', definer: 'core/inventoryServices.ts', what: '可锁定条数上限' },
  // 战令任务(2026-10,借鉴参考游戏 ZhanLingTaskPanel.prefab 的「每日 / 每周」两级 IA):
  // 数据表 → 唯一出口(视图) → store(进度 / 领奖) → cloud 动作 → 面板,每一环都得真被引用
  { symbol: 'SEASON_DAILY_TASKS', definer: 'data/seasonTasks.ts', what: '战令任务·每日表' },
  { symbol: 'SEASON_WEEKLY_TASKS', definer: 'data/seasonTasks.ts', what: '战令任务·每周表' },
  { symbol: 'seasonTaskById', definer: 'data/seasonTasks.ts', what: '战令任务按 id 查' },
  { symbol: 'weekNumberOf', definer: 'core/daily.ts', what: '北京周号(周任务重开口径)' },
  { symbol: 'readSeasonTaskView', definer: 'core/seasonTasks.ts', what: '战令任务视图(唯一出口)' },
  { symbol: 'SeasonTaskRow', definer: 'core/seasonTasks.ts', what: '战令任务渲染行' },
  { symbol: 'ensureTasks', definer: 'stores/season.ts', what: '战令任务日/周账对齐' },
  { symbol: 'taskProgressOf', definer: 'stores/season.ts', what: '战令任务进度读数' },
  { symbol: 'claimTask', definer: 'stores/season.ts', what: '战令任务领奖(经 accrue)' },
  { symbol: 'claimSeasonTask', definer: 'stores/cloud.ts', what: '战令任务领奖权威链' },
  { symbol: 'SeasonTaskPanel', definer: 'components/SeasonTaskPanel.vue', what: '战令任务分页面板' },
  // 灵圃种植面板(2026-10,借鉴参考游戏 LingPuPanel / LingYeJiaSuPanel / KuaiJieZhongZhiPanel 的信息架构):
  // 地块成熟判定 → 加速消耗点 → 一键收种 —— 种植内核复用既有 plantSeed/harvestPlot,新号都得真被界面调
  { symbol: 'plotRipe', definer: 'data/herbs.ts', what: '地块成熟唯一判定' },
  { symbol: 'plotRemainSec', definer: 'data/herbs.ts', what: '地块剩余秒数(倒计时口径)' },
  { symbol: 'PLOT_BOOST_SEC', definer: 'data/herbs.ts', what: '加速拨快的秒数' },
  { symbol: 'PLOT_BOOST_STONE_PER_TIER', definer: 'data/herbs.ts', what: '加速灵石价(按品阶)' },
  { symbol: 'readyPlots', definer: 'stores/dongfu.ts', what: '成熟地块下标' },
  { symbol: 'boostPlot', definer: 'stores/dongfu.ts', what: '地块加速(灵石消耗点)' },
  { symbol: 'harvestAll', definer: 'stores/dongfu.ts', what: '一键收获' },
  { symbol: 'plantAll', definer: 'stores/dongfu.ts', what: '一键补种' },
  { symbol: 'boostCount', definer: 'stores/dongfu.ts', what: '加速记录(持久化)' },
  // 秘境阵容编排(2026-10,借鉴参考游戏 MiJingFormationPanel / ZuduiShouLingPanel 的信息架构):
  // 预设(出战名单的存档)→ store 存取 / 切换 → 名单真变化;每环都得真被引用。
  { symbol: 'FORMATION_PRESET_MAX', definer: 'data/companions.ts', what: '阵容预设条数上限' },
  { symbol: 'formationAutoName', definer: 'data/companions.ts', what: '预设自动命名' },
  { symbol: 'FormationPreset', definer: 'types/index.ts', what: '阵容预设类型' },
  { symbol: 'formationPresets', definer: 'stores/companions.ts', what: '阵容预设账本' },
  { symbol: 'currentFormationId', definer: 'stores/companions.ts', what: '当前名单命中的预设' },
  { symbol: 'saveFormationPreset', definer: 'stores/companions.ts', what: '存当前名单为预设' },
  { symbol: 'applyFormationPreset', definer: 'stores/companions.ts', what: '切换预设(改出战名单)' },
  { symbol: 'renameFormationPreset', definer: 'stores/companions.ts', what: '预设改名' },
  { symbol: 'removeFormationPreset', definer: 'stores/companions.ts', what: '删除预设' },
  // 文会三雅(2026-10,借鉴参考游戏 DengMiData / shiciData / suanguaData 三张独立小游戏表):
  // 三张题/签表 → 出卷内核(唯一判定)→ store(作答 / 结算 / 求签)→ 洞府日常面板,每一环都得真被引用
  { symbol: 'RIDDLES', definer: 'data/loreGames.ts', what: '灯谜题表' },
  { symbol: 'COUPLETS', definer: 'data/loreGames.ts', what: '对句题表' },
  { symbol: 'FORTUNES', definer: 'data/loreGames.ts', what: '签表' },
  { symbol: 'riddleDef', definer: 'data/loreGames.ts', what: '灯谜按 id 查(谜目)' },
  { symbol: 'coupletDef', definer: 'data/loreGames.ts', what: '对句按 id 查(出处)' },
  { symbol: 'dailyPaperOrder', definer: 'core/loreGames.ts', what: '日号确定性出卷' },
  { symbol: 'paperItem', definer: 'core/loreGames.ts', what: '单题成卷(选项乱序)' },
  { symbol: 'isPaperCorrect', definer: 'core/loreGames.ts', what: '作答唯一判定(按 key)' },
  { symbol: 'paperReward', definer: 'core/loreGames.ts', what: '卷末结算(灵石/道韵/文采)' },
  { symbol: 'fortuneOf', definer: 'core/loreGames.ts', what: '今日之签(日号定)' },
  { symbol: 'fortuneReward', definer: 'core/loreGames.ts', what: '求签道韵折算' },
  { symbol: 'PAPER_PER_DAY', definer: 'core/loreGames.ts', what: '每日卷题数' },
  { symbol: 'answerRiddle', definer: 'stores/daily.ts', what: '灯谜作答' },
  { symbol: 'answerCouplet', definer: 'stores/daily.ts', what: '对句作答' },
  { symbol: 'drawFortune', definer: 'stores/daily.ts', what: '求签' },
  { symbol: 'fortuneToday', definer: 'stores/daily.ts', what: '今日之签读数' },
  // 天机之争(2026-10,借鉴参考游戏 TianJiZhiZhengData / tianJiCombatInfo):
  // 段表 → 造敌/结算内核(唯一出口,走 gauntlet 的 celestialFoeCaliber/worldFoeSnap)→
  // bosses 分片(段位账)→ 天机榜页擂台面板,每一环都得真被引用。
  { symbol: 'arenaRankByIndex', definer: 'data/tianjiArena.ts', what: '按段位取定义' },
  { symbol: 'ARENA_DAILY_CHALLENGES', definer: 'data/tianjiArena.ts', what: '每日挑战次数' },
  { symbol: 'ARENA_STARS_PER_RANK', definer: 'data/tianjiArena.ts', what: '每段满星数' },
  { symbol: 'ARENA_MAX_RANK', definer: 'data/tianjiArena.ts', what: '最高段下标' },
  { symbol: 'ARENA_MIN_MAJOR', definer: 'data/tianjiArena.ts', what: '擂台解锁境界' },
  { symbol: 'ARENA_PROMOTE_FAME', definer: 'data/tianjiArena.ts', what: '升段名声奖' },
  { symbol: 'ARENA_PROMOTE_STONE_N', definer: 'data/tianjiArena.ts', what: '升段灵石基数' },
  { symbol: 'arenaAnchorTier', definer: 'core/tianjiArena.ts', what: '敌影锚点阶' },
  { symbol: 'runArenaMatch', definer: 'core/tianjiArena.ts', what: '擂台解算' },
  { symbol: 'arenaFameOf', definer: 'core/tianjiArena.ts', what: '胜场名声折算' },
  { symbol: 'arenaStoneOf', definer: 'core/tianjiArena.ts', what: '胜场灵石折算' },
  { symbol: 'arenaPromoteReward', definer: 'core/tianjiArena.ts', what: '升段奖折算' },
  { symbol: 'fightArena', definer: 'stores/bosses.ts', what: '上台一战' },
  { symbol: 'arenaGate', definer: 'stores/bosses.ts', what: '擂台门禁' },
  { symbol: 'arenaRankDef', definer: 'stores/bosses.ts', what: '当前段位读数' },
  { symbol: 'arenaLeft', definer: 'stores/bosses.ts', what: '今日剩余次数' },
  // 灵兽合契(2026-10,借鉴参考游戏 heChongRateData「合宠率」表):
  // 印记/契痕表 → 成率与礼单内核 → player 分片(印记账,并入 petMods 出口)→
  // PetGrowthPanel 合契段,每一环都得真被引用。
  { symbol: 'FUSE_MARK_MAX', definer: 'data/petFusion.ts', what: '印记上限' },
  { symbol: 'FUSE_SCAR_MAX', definer: 'data/petFusion.ts', what: '契痕上限' },
  { symbol: 'FUSE_EGG_COST', definer: 'data/petFusion.ts', what: '合契兽卵数' },
  { symbol: 'FUSE_STONE_MULT', definer: 'data/petFusion.ts', what: '合契灵石倍数' },
  { symbol: 'FUSE_MARKS', definer: 'data/petFusion.ts', what: '印记词条表' },
  { symbol: 'FUSE_MARK_NOTES', definer: 'data/petFusion.ts', what: '印记释义' },
  { symbol: 'fuseMarkMods', definer: 'data/petFusion.ts', what: '印记词条取值' },
  { symbol: 'fuseRateOf', definer: 'data/petFusion.ts', what: '合契成率' },
  { symbol: 'fuseCost', definer: 'core/petFusion.ts', what: '合契礼单' },
  { symbol: 'fusePreview', definer: 'core/petFusion.ts', what: '面板预估成率' },
  { symbol: 'rollFuse', definer: 'core/petFusion.ts', what: '合契判定' },
  { symbol: 'fusePet', definer: 'stores/player.ts', what: '行合契之礼' },
  { symbol: 'petFuseInfo', definer: 'stores/player.ts', what: '合契读数' },
  // 藏书阁(2026-10,借鉴参考游戏「典籍收集 + 研读」长线读物):
  // 典籍表 → 研读判定/访取内核(唯一出口)→ meta 分片(收集/研读账,词条并入 metaProviderMods
  // 唯一合并出口)→ 首领掉落(core/loot)→ 面板,每一环都得真被引用。
  { symbol: 'SCRIPTURES', definer: 'data/scriptures.ts', what: '典籍数据表' },
  { symbol: 'scripturesAtTier', definer: 'data/scriptures.ts', what: '典籍出处闸(按区域阶)' },
  { symbol: 'studiedModsOf', definer: 'core/scriptures.ts', what: '研读合计词条(并入唯一出口)' },
  { symbol: 'studyCheck', definer: 'core/scriptures.ts', what: '研读唯一判定' },
  { symbol: 'copyPriceOf', definer: 'core/scriptures.ts', what: '誊抄价(走 stoneByTier)' },
  { symbol: 'collectScripture', definer: 'stores/meta.ts', what: '典籍收集(首领掉落落账)' },
  { symbol: 'copyScripture', definer: 'stores/meta.ts', what: '典籍誊抄(灵石消耗点)' },
  { symbol: 'ScripturePanel', definer: 'components/ScripturePanel.vue', what: '藏书阁面板' },
  // 古宝(2026-10,借鉴参考游戏 gubao 系列:本体/套装/升级/额外属性):
  // 古宝表 → 唯一结算内核(本体×养炼 + 额外属性 + 套装档)→ gubao 分片(收集/供奉/养炼账,
  // 词条经 player 注入位进面板)→ 首领掉落(core/loot)→ 面板,每一环都得真被引用。
  { symbol: 'GUBAO', definer: 'data/gubao.ts', what: '古宝数据表' },
  { symbol: 'GUBAO_SETS', definer: 'data/gubao.ts', what: '古宝套装表' },
  { symbol: 'gubaoAtTier', definer: 'data/gubao.ts', what: '古宝出处闸(按区域阶)' },
  { symbol: 'gubaoModsOf', definer: 'core/gubao.ts', what: '古宝合计词条(唯一结算口径)' },
  { symbol: 'gubaoRefineCost', definer: 'core/gubao.ts', what: '养炼价(走 stoneByTier)' },
  { symbol: 'gubaoSetRows', definer: 'core/gubao.ts', what: '套装收集/供奉进度' },
  { symbol: 'obtain', definer: 'stores/gubao.ts', what: '古宝收集(首领掉落落账)' },
  { symbol: 'refineGubao', definer: 'stores/gubao.ts', what: '古宝养炼(灵石消耗点)' },
  { symbol: 'registerGubaoModsProvider', definer: 'stores/player.ts', what: '古宝加成注入位' },
  { symbol: 'GubaoPanel', definer: 'components/GubaoPanel.vue', what: '古宝面板' },
  // 神台·神通(2026-10,借鉴参考游戏 shentai 系列:神通升级 + 组合):
  // 神通表/组合表 → 唯一结算内核(本体×升级 + 组合档)→ shentai 分片(收集/安台/升级账,
  // 词条经 player 注入位进面板)→ 首领掉落(core/loot)→ 面板,每一环都得真被引用。
  { symbol: 'SHENTONG', definer: 'data/shentai.ts', what: '神通数据表' },
  { symbol: 'SHENTAI_COMBOS', definer: 'data/shentai.ts', what: '神台组合表' },
  { symbol: 'shentongAtTier', definer: 'data/shentai.ts', what: '神通出处闸(按区域阶)' },
  { symbol: 'shentaiModsOf', definer: 'core/shentai.ts', what: '神台合计词条(唯一结算口径)' },
  { symbol: 'shentongItemMods', definer: 'core/shentai.ts', what: '神通本体+升级词条' },
  { symbol: 'shentongUpgradeCost', definer: 'core/shentai.ts', what: '神通升级价(走 stoneByTier)' },
  { symbol: 'shentaiComboRows', definer: 'core/shentai.ts', what: '组合达成读数' },
  { symbol: 'obtain', definer: 'stores/shentai.ts', what: '神通收集(首领掉落落账)' },
  { symbol: 'upgrade', definer: 'stores/shentai.ts', what: '神通升级(灵石消耗点)' },
  { symbol: 'registerShentaiModsProvider', definer: 'stores/player.ts', what: '神台加成注入位' },
  { symbol: 'ShentaiPanel', definer: 'components/ShentaiPanel.vue', what: '神台面板' },
  // 时装外观(2026-10,借鉴参考游戏 shizhuang 系列:多槽位外观 + 小额常驻词条):
  // 外观表/槽位 → 唯一结算内核(添置价 + 合计词条)→ shizhuang 分片(添置/穿戴账,
  // 词条经 player 注入位进面板)→ 面板,每一环都得真被引用。
  { symbol: 'SHIZHUANG', definer: 'data/shizhuang.ts', what: '时装数据表' },
  { symbol: 'SHIZHUANG_SLOTS', definer: 'data/shizhuang.ts', what: '时装槽位表' },
  { symbol: 'shizhuangInSlot', definer: 'data/shizhuang.ts', what: '按槽取外观' },
  { symbol: 'shizhuangCost', definer: 'core/shizhuang.ts', what: '添置价(走 stoneByTier)' },
  { symbol: 'shizhuangModsOf', definer: 'core/shizhuang.ts', what: '时装合计词条(唯一结算口径)' },
  { symbol: 'shizhuangRows', definer: 'core/shizhuang.ts', what: '逐槽在着读数' },
  { symbol: 'wornOf', definer: 'core/shizhuang.ts', what: '在着清单归一(同槽一件)' },
  { symbol: 'buyOutfit', definer: 'stores/shizhuang.ts', what: '时装添置(灵石消耗点)' },
  { symbol: 'wearOutfit', definer: 'stores/shizhuang.ts', what: '时装穿戴(同槽自动替旧)' },
  { symbol: 'registerShizhuangModsProvider', definer: 'stores/player.ts', what: '时装加成注入位' },
  { symbol: 'ShizhuangPanel', definer: 'components/ShizhuangPanel.vue', what: '时装面板' },
  // 心愿(2026-10,借鉴参考游戏 xuYuan 系列:许愿池 / 目标兑现):
  // 心愿表 → 唯一结算内核(许愿价 + 达成判定 + 还愿词条)→ xuyuan 分片(许愿/还愿账,
  // 词条经 player 注入位进面板)→ 面板,每一环都得真被引用。
  { symbol: 'XUYUAN', definer: 'data/xuYuan.ts', what: '心愿数据表' },
  { symbol: 'xuYuanCost', definer: 'core/xuYuan.ts', what: '许愿价(走 stoneByTier)' },
  { symbol: 'xuYuanDone', definer: 'core/xuYuan.ts', what: '愿望达成判定' },
  { symbol: 'xuYuanModsOf', definer: 'core/xuYuan.ts', what: '还愿词条合计(唯一结算口径)' },
  { symbol: 'xuYuanRows', definer: 'core/xuYuan.ts', what: '逐愿进度读数' },
  { symbol: 'makeWish', definer: 'stores/xuYuan.ts', what: '许愿(灵石消耗点)' },
  { symbol: 'claimWish', definer: 'stores/xuYuan.ts', what: '还愿(兑现词条)' },
  { symbol: 'registerXuYuanModsProvider', definer: 'stores/player.ts', what: '心愿加成注入位' },
  { symbol: 'XuYuanPanel', definer: 'components/XuYuanPanel.vue', what: '心愿面板' },
  // 洞天福地(2026-10,借鉴参考游戏 小世界/仙府/洞天 系列:开辟一方洞天、安入府中):
  // 洞天表/府位上限 → 唯一结算内核(开辟价 + 合计词条)→ dongtian 分片(开辟/安府账,
  // 词条经 player 注入位进面板)→ 面板,每一环都得真被引用。
  { symbol: 'DONGTIAN', definer: 'data/dongtian.ts', what: '洞天数据表' },
  { symbol: 'DONGTIAN_SLOT_MAX', definer: 'data/dongtian.ts', what: '府位上限' },
  { symbol: 'dongtianCost', definer: 'core/dongtian.ts', what: '开辟价(走 stoneByTier)' },
  { symbol: 'dongtianModsOf', definer: 'core/dongtian.ts', what: '洞天合计词条(唯一结算口径)' },
  { symbol: 'dongtianRows', definer: 'core/dongtian.ts', what: '逐洞读数' },
  { symbol: 'housedOf', definer: 'core/dongtian.ts', what: '安府清单归一(不超府位)' },
  { symbol: 'openDongtian', definer: 'stores/dongtian.ts', what: '洞天开辟(灵石消耗点)' },
  { symbol: 'houseBest', definer: 'stores/dongtian.ts', what: '一键安府' },
  { symbol: 'registerDongtianModsProvider', definer: 'stores/player.ts', what: '洞天加成注入位' },
  { symbol: 'DongtianPanel', definer: 'components/DongtianPanel.vue', what: '洞天面板' }
]

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) sourceFiles(p, out)
    else if (/\.(ts|vue)$/.test(name)) out.push(p)
  }
  return out
}

describe('机制骨架:定义了就必须有人调(源码扫描守卫)', () => {
  const srcRoot = resolve(process.cwd(), 'src')
  const files = sourceFiles(srcRoot)

  it('每条 definer 路径都真实存在(防守卫自身写错)', () => {
    for (const { symbol, definer } of MUST_BE_CONSUMED) {
      expect(existsSync(join(srcRoot, definer)), `${symbol} 的 definer 不存在:${definer}`).toBe(true)
    }
  })

  it('每根骨架都至少被一处生产代码引用(非本文件、非 spec、且不靠一条导入充数)', () => {
    const missing: string[] = []
    for (const { symbol, definer, what } of MUST_BE_CONSUMED) {
      const re = new RegExp(`(?<![\\w$])${symbol}(?![\\w$])`)
      const consumers = files.filter((f) => {
        const rel = relative(srcRoot, f).replace(/\\/g, '/')
        if (rel === definer) return false
        if (/\.(spec|test)\.ts$/.test(rel)) return false
        // 剥掉注释与 import 语句再判:只在注释/导入里出现不算「接上」——
        // 空导入、把调用注释掉,都骗不过这道守卫
        const body = readFileSync(f, 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/(?<!:)\/\/[^\n]*/g, '')
          .replace(/import[\s\S]*?from\s+['"][^'"]+['"];?/g, '')
        return re.test(body)
      })
      if (consumers.length === 0) missing.push(`${symbol}(${what})`)
    }
    expect(missing, `以下机制骨架无人调用,玩法静默失效:${missing.join('、')}`).toEqual([])
  })
})

// ============================================================================
// 秘境阵容编排(2026-10,借鉴参考游戏 MiJingFormationPanel / ZuDuiShouLingPanel 的信息架构):
// 预设只是**出战名单的存档**。上面那条扫描只证明符号有人用;这里再走一遍真链路 ——
// 遍历**道侣全表**与**灵兽全表**,逐位上阵/随行 → 存预设 → 下阵/遣返 → 切回来,
// 断言名单真的变回原样。链条有一环断(存不下 / 切不回),这条就红。
// ============================================================================

describe('秘境阵容:预设全表可达(存 → 切 → 名单真变化)', () => {
  beforeEach(() => freshStores())

  it('遍历道侣全表:每一位激活后都存得进预设、切得回来', () => {
    newChar()
    const comp = useCompanions()
    expect(DAOISTS.length).toBeGreaterThan(FORMATION_PRESET_MAX)

    for (const d of DAOISTS) {
      // 每轮补足本档人物卡(最贵的极品档要 120 张);激活门槛交给 activateDaoist 本身去证
      comp.addCards(d.quality, 200)
      comp.addSoul(d.id, 1)
      expect(comp.activateDaoist(d.id).ok, `${d.name} 激活不成`).toBe(true)
      expect(comp.deployCompanion(d.id, true).ok, `${d.name} 上阵不成`).toBe(true)

      const saved = comp.saveFormationPreset(d.name)
      expect(saved.ok, `${d.name} 存预设不成:${saved.reason}`).toBe(true)
      expect(comp.currentFormationId, `${d.name} 存后未认作当前预设`).toBe(saved.id)

      // 打乱名单:下阵 → 名单里没有他,也不再命中预设
      expect(comp.deployCompanion(d.id, false).ok).toBe(true)
      expect(comp.deployed).not.toContain(d.id)
      expect(comp.currentFormationId).toBe('')

      // 切回预设:名单复原
      expect(comp.applyFormationPreset(saved.id).ok, `${d.name} 切预设不成`).toBe(true)
      expect(comp.deployed, `${d.name} 切回后不在阵中`).toContain(d.id)
      expect(comp.currentFormationId).toBe(saved.id)

      expect(comp.removeFormationPreset(saved.id)).toBe(true)
      // 清场:不带进下一轮,免得卡住「最多上阵 2 位」
      comp.deployed = []
    }
    expect(comp.formationPresets).toHaveLength(0)
  })

  it('遍历灵兽全表:每一只收服后都存得进预设、切得回来', () => {
    newChar()
    const player = usePlayer()
    const comp = useCompanions()
    expect(PETS.length).toBeGreaterThan(FORMATION_PRESET_MAX)

    for (const p of PETS) {
      expect(player.acquirePet(p.id), `${p.name} 收服不成`).toBe(true)
      expect(player.setPet(p.id), `${p.name} 随行不成`).toBe(true)

      const saved = comp.saveFormationPreset(p.name)
      expect(saved.ok, `${p.name} 存预设不成:${saved.reason}`).toBe(true)

      // 遣返 → 切回预设,兽又随行
      player.setPet('')
      expect(player.petId).toBe('')
      expect(comp.applyFormationPreset(saved.id).ok, `${p.name} 切预设不成`).toBe(true)
      expect(player.petId, `${p.name} 切回后未随行`).toBe(p.id)

      expect(comp.removeFormationPreset(saved.id)).toBe(true)
    }
  })

  it('条数被上限截住:超出上限的存不进,且给出原因', () => {
    newChar()
    const comp = useCompanions()
    for (let i = 0; i < FORMATION_PRESET_MAX; i++) {
      expect(comp.saveFormationPreset(`阵${i}`).ok, `第 ${i + 1} 套存不成`).toBe(true)
    }
    const over = comp.saveFormationPreset('多余')
    expect(over.ok).toBe(false)
    expect(over.reason).toContain(String(FORMATION_PRESET_MAX))
    expect(comp.formationPresets).toHaveLength(FORMATION_PRESET_MAX)
  })

  it('战力排序与 store 求和同源:逐位 warriorPower 加起来就是 warriorPowerOf', () => {
    newChar()
    const comp = useCompanions()
    let expectSum = 0
    for (const d of DAOISTS) {
      comp.addCards(d.quality, 200)
      comp.addSoul(d.id, 1)
      expect(comp.activateDaoist(d.id).ok).toBe(true)
      // 只有战神形态计入战力(女神只借面板之力)
      expect(comp.setDaoistMode(d.id, 'warrior').ok).toBe(true)
      expectSum += warriorPower(d, comp.daoistStateOf(d.id)!)
    }
    // 界面里的候选排序用的正是同一处 warriorPower —— 不存在第二套战力口径
    expect(comp.warriorPowerOf()).toBe(expectSum)
  })

  it('预设自愈:假道侣 / 假灵兽 / 重复 id / 超限条数都被清掉,旧档零迁移', () => {
    newChar()
    const comp = useCompanions()
    const d = DAOISTS[0]
    comp.addCards(d.quality, 200)
    comp.addSoul(d.id, 1)
    expect(comp.activateDaoist(d.id).ok).toBe(true)

    comp.formationPresets = [
      { id: 'fp_1', name: '  好阵  ', daoistIds: [d.id, 'd_nope'], petId: 'pet_nope' },
      { id: 'fp_1', name: '', daoistIds: [], petId: '' },          // id 重复 → 去重
      { id: 'fp_2', name: '二', daoistIds: [], petId: 'pet_fox' },  // 合法灵兽 → 留存
      { id: 'fp_3', name: '   ', daoistIds: [], petId: '' },        // 空名 → 兜底
      { id: 'fp_4', name: '四', daoistIds: [], petId: '' },
      { id: 'fp_5', name: '五', daoistIds: [], petId: '' }          // 超出上限 → 截掉
    ] as never
    comp.sanitize()
    expect(comp.formationPresets).toHaveLength(FORMATION_PRESET_MAX)
    expect(comp.formationPresets[0].id).toBe('fp_1')
    expect(comp.formationPresets[0].name).toBe('好阵')       // 去首尾空格
    expect(comp.formationPresets[0].daoistIds).toEqual([d.id]) // 假道侣剔除
    expect(comp.formationPresets[0].petId).toBe('')           // 假灵兽清空
    expect(comp.formationPresets[1].petId).toBe('pet_fox')    // 合法灵兽留存
    expect(comp.formationPresets[2].name).toBe('阵容')        // 空名兜底

    // 旧档根本没这个字段 → 归空数组,不炸(零迁移)
    comp.formationPresets = undefined as never
    comp.sanitize()
    expect(comp.formationPresets).toEqual([])
  })
})

// ============================================================================
// 广告:开屏(插屏)与激励视频接线守卫:
//   · 广告位 ID 一旦被清空,对应入口会**静默消失**(ads 内留空即按不可用处理),
//     于是「激励视频/开屏广告」在真机上永远不出现也没人报错 —— 这里把非空钉死。
//   · 开屏只写在 App.vue:视觉开屏结束那一拍与「本次不放开屏」的启动那一拍各触发一次。
//     既守住「别把广告位填错成应用 ID」,也守住「别在重构 App.vue 时把开屏丢掉」。
// ============================================================================

describe('广告:开屏与激励视频接线守卫', () => {
  it('激励视频与插屏的广告位都已配置(留空 = 入口静默消失)', () => {
    expect(AD_UNITS.rewarded, '激励视频广告位未配置,离线翻倍/日常翻倍入口会消失').toBeTruthy()
    expect(AD_UNITS.interstitial, '插屏广告位未配置,开屏广告不会出现').toBeTruthy()
  })

  it('App.vue 真的发起开屏广告(开屏结束一拍 + 不放开屏的启动一拍)', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/App.vue'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(?<!:)\/\/[^\n]*/g, '')
    expect(src, 'App.vue 未接入广告内核(showInterstitial)').toMatch(/from\s+['"]@\/core\/ads['"]/)
    expect(src, 'App.vue 未调用 showInterstitial').toContain('showInterstitial(')
    // 视觉开屏走完即弹:onSplashDone 里必须真的把开屏广告放出去
    expect(src, '视觉开屏结束后未触发开屏广告').toMatch(/function onSplashDone\(\)[\s\S]*?showLaunchAd\(\)/)
    // 本次会话不放开屏时,启动那一拍也要弹(否则第二次进游戏就再也见不到开屏广告)
    expect(src, '不放开屏时启动未触发开屏广告').toMatch(/if\s*\(!showSplash\.value\)\s*showLaunchAd\(\)/)
  })
})

// ============================================================================
// 文会三雅:全表可达审计(2026-10)
// 三张表(灯谜 / 对句 / 签)不是「定义了就算接上」——出卷内核得真能把池子里的
// 每一条抽出来,否则玩家永远见不到某些题。这里遍历足够多日,把「漏抽」变成红灯。
// ============================================================================

describe('文会三雅:全表可达(出卷真能抽到每一条)', () => {
  const RIDDLE_SALT = 0x71d3
  const COUPLET_SALT = 0x3c9b

  it('灯谜全表:遍历多日,每一谜至少被抽中一次', () => {
    const seen = new Set<string>()
    for (let d = 1; d <= 500; d++) {
      for (const qi of dailyPaperOrder(RIDDLES.length, d, RIDDLE_SALT)) seen.add(RIDDLES[qi].id)
    }
    expect(seen.size).toBe(RIDDLES.length)
  })

  it('对句全表:同理,每一句至少被抽中一次', () => {
    const seen = new Set<string>()
    for (let d = 1; d <= 500; d++) {
      for (const qi of dailyPaperOrder(COUPLETS.length, d, COUPLET_SALT)) seen.add(COUPLETS[qi].id)
    }
    expect(seen.size).toBe(COUPLETS.length)
  })

  it('签全表:遍历多日,每一签都出过(一日一签,故范围要够宽)', () => {
    const seen = new Set<string>()
    for (let d = 1; d <= 500; d++) {
      const f = fortuneOf(d, FORTUNES.length)
      if (f) seen.add(f.id)
    }
    expect(seen.size).toBe(FORTUNES.length)
  })

  it('每张表条目自洽:正解不在干扰项里,干扰项互不相同', () => {
    for (const e of [...RIDDLES, ...COUPLETS]) {
      expect(e.distractors, `${e.id} 干扰项缺失`).toHaveLength(3)
      expect(new Set(e.distractors).size, `${e.id} 干扰项重复`).toBe(3)
      expect(e.distractors, `${e.id} 干扰项含正解`).not.toContain(e.answer)
      expect(e.answer.length, `${e.id} 无正解`).toBeGreaterThan(0)
    }
    for (const f of FORTUNES) {
      expect(f.verse, `${f.id} 签诗应为两句`).toHaveLength(2)
      expect(f.explain.length, `${f.id} 无解签`).toBeGreaterThan(0)
    }
  })
})
