import { describe, it, expect } from 'vitest'
import { COMPANION_CHAINS, COMPANION_LORE_EVENTS } from './companionLore'
import { COMPANIONS } from './companions'
import { CHAINS, CHAIN_EVENTS, chainDef } from './chains'
import { eventDef } from './events'
import { TITLES, isTitleUnlocked, titleReqText } from './titles'
import { pendingChainStages } from '@/core/eventEngine'
import { MAX_MAJOR } from '@/data/realms'

// 同游者个人线(P1-2)的守卫。
//
// 这一块最容易出的问题不是文案好不好,而是「写了没人看得见」:
// 链没进 CHAINS、事件没进 CHAIN_EVENTS、称号条件写错 —— 三种都会安静地不生效。
// 所以这里逐条对账:人 → 链 → 事件 → 称号,任何一环断了都红。

const BUFF_IDS = new Set(['insight', 'blessed', 'focus', 'injury'])

describe('同游者个人线:结构对账', () => {
  it('每个同游者恰有一条个人线,且指向真实的人', () => {
    const ids = new Set(COMPANIONS.map((c) => c.id))
    for (const c of COMPANION_CHAINS) {
      expect(ids.has(c.companion), `链「${c.name}」挂在一个不存在的同游者 ${c.companion} 上`).toBe(true)
    }
    for (const c of COMPANIONS) {
      const mine = COMPANION_CHAINS.filter((x) => x.companion === c.id)
      expect(mine.length, `${c.name} 的个人线有 ${mine.length} 条`).toBe(1)
    }
  })

  it('每条线恰三程:起 / 承 / 合', () => {
    for (const c of COMPANION_CHAINS) {
      expect(c.stages.length, `${c.name} 的个人线只有 ${c.stages.length} 程`).toBe(3)
      expect(new Set(c.stages).size, `${c.name} 的 stages 有重复 id`).toBe(3)
    }
    const all = COMPANION_CHAINS.flatMap((c) => c.stages)
    expect(new Set(all).size, '不同人的个人线共用了同一个事件 id').toBe(all.length)
  })

  it('链与事件都已经并进运行时表(否则写了也抽不到)', () => {
    for (const c of COMPANION_CHAINS) {
      const live = chainDef(c.id)
      expect(live, `链 ${c.id} 不在 CHAINS 里`).toBeTruthy()
      expect(live!.companion, `链 ${c.id} 的 companion 门没带上`).toBe(c.companion)
      for (const id of c.stages) {
        expect(CHAIN_EVENTS.some((e) => e.id === id), `事件 ${id} 不在 CHAIN_EVENTS 里`).toBe(true)
        expect(eventDef(id), `事件 ${id} 不在 EVENTS 里`).toBeTruthy()
        expect(CHAINS.some((x) => x.id === c.id), `链 ${c.id} 没进 CHAINS`).toBe(true)
      }
    }
    // 世界奇缘不能被个人线挤掉
    expect(CHAINS.length).toBeGreaterThan(COMPANION_CHAINS.length)
  })

  it('正文够长、无换行,且每程都有可读的场面', () => {
    for (const e of COMPANION_LORE_EVENTS) {
      const len = e.text.trim().length
      expect(len, `${e.id} 正文只有 ${len} 字`).toBeGreaterThanOrEqual(60)
      expect(len, `${e.id} 正文 ${len} 字,弹窗里会变成一块`).toBeLessThanOrEqual(200)
      expect(e.text.includes('\n'), `${e.id} 正文里有换行`).toBe(false)
      expect(e.title.length, `${e.id} 没有标题`).toBeGreaterThan(0)
    }
  })

  it('每程至少两个选项、恰一个默认项,且效果型合法', () => {
    for (const e of COMPANION_LORE_EVENTS) {
      expect(e.choices.length, `${e.id} 只有 ${e.choices.length} 个选项`).toBeGreaterThanOrEqual(2)
      const defaults = e.choices.filter((c) => c.isDefault)
      expect(defaults.length, `${e.id} 的默认项有 ${defaults.length} 个`).toBe(1)
      for (const ch of e.choices) {
        expect(ch.label.length, `${e.id} 有选项没写 label`).toBeGreaterThan(0)
        for (const o of ch.outcomes) {
          expect(o.weight, `${e.id} 的结果权重必须为正`).toBeGreaterThan(0)
          for (const ef of o.effects) {
            if (ef.type === 'buff') {
              expect(BUFF_IDS.has(ef.id), `${e.id} 引用了不存在的 buff「${ef.id}」`).toBe(true)
            }
            // 个人线不塞装备/功法:那是成长型收益,与「情谊不转数值」相冲
            expect(ef.type === 'equipment' || ef.type === 'gongfa', `${e.id} 给了成长型掉落`).toBe(false)
          }
        }
      }
    }
  })

  it('每条线都留得下断缘(全程至少一个出口)', () => {
    // 不要求每一程都有断缘 —— 「承」是把往事说出口的那一段,中途走开等于话没听完。
    // 但一条线从头到尾都必须留一个「不走了」的选择,否则它就成了强迫。
    for (const c of COMPANION_CHAINS) {
      const cuts = c.stages
        .flatMap((id) => COMPANION_LORE_EVENTS.find((x) => x.id === id)!.choices)
        .filter((ch) => ch.endsChain)
      expect(cuts.length, `${c.name} 全程都没有断缘选项`).toBeGreaterThanOrEqual(1)
    }
  })

  it('链尾可达:三程门槛只升不降,且都在境界上限内', () => {
    for (const c of COMPANION_CHAINS) {
      const stages = c.stages.map((id) => COMPANION_LORE_EVENTS.find((x) => x.id === id)!)
      const majors = stages.map((e) => e.minMajor ?? 0)
      expect(majors[0], `${c.name} 第一程门槛比第二程高`).toBeLessThanOrEqual(majors[1])
      expect(majors[1], `${c.name} 第二程门槛比第三程高`).toBeLessThanOrEqual(majors[2])
      expect(majors[2], `${c.name} 的链尾在境界上限之外,永远走不到`).toBeLessThanOrEqual(MAX_MAJOR)
      // 第一程不该比「遇见这个人」晚太多,否则链开得了门、却要等很久才走得动
      const who = COMPANIONS.find((x) => x.id === c.companion)!
      expect(majors[0], `${c.name} 第一程比相遇门槛晚了 ${majors[0] - who.minMajor} 个境界`)
        .toBeLessThanOrEqual(who.minMajor + 2)
    }
  })

  it('每段都有收尾台词,链尾给的是话不是东西', () => {
    for (const c of COMPANION_CHAINS) {
      expect(c.closing.trim().length, `${c.name} 没有收尾台词`).toBeGreaterThan(10)
      expect(c.closing.length, `${c.name} 的收尾台词太长,卡片放不下`).toBeLessThanOrEqual(80)
    }
  })

  it('个人线不会混进普通际遇池(必须带 chain 标签)', () => {
    for (const e of COMPANION_LORE_EVENTS) {
      expect(e.tags.includes('chain'), `${e.id} 没带 chain 标签`).toBe(true)
      expect(e.chain, `${e.id} 没记 chain`).toBeTruthy()
    }
  })
})

describe('同游者个人线:开门条件', () => {
  it('没见过的人,个人线不进待走池', () => {
    const all = pendingChainStages(99, {}, [])
    expect(all.some((e) => e.chain?.startsWith('cc_')), '没传 metCompanions 却漏出了个人线').toBe(false)
    // 世界奇缘仍然在
    expect(all.some((e) => e.chain && !e.chain.startsWith('cc_'))).toBe(true)
  })

  it('见过谁,谁的第一程才出现;别人的不出现', () => {
    const seen = ['c_yunlang']
    const all = pendingChainStages(99, {}, seen)
    const mine = all.filter((e) => e.chain?.startsWith('cc_'))
    expect(mine.length).toBe(1)
    expect(mine[0].id).toBe(COMPANION_CHAINS[0].stages[0])
    expect(mine[0].chain).toBe('cc_yunlang')
  })

  it('走完的链不再出现在待走池', () => {
    const chainId = COMPANION_CHAINS[0].id
    const done = { [chainId]: 3 }
    const all = pendingChainStages(99, done, [COMPANION_CHAINS[0].companion])
    expect(all.some((e) => e.chain === chainId)).toBe(false)
  })
})

describe('同游者个人线:称号是身份不是数值', () => {
  const titleOf = (chainId: string) => TITLES.find((t) => t.req.chain === chainId)

  it('每条线都有且只有一条专属称号', () => {
    for (const c of COMPANION_CHAINS) {
      const ts = TITLES.filter((t) => t.req.chain === c.id)
      expect(ts.length, `「${c.name}」的专属称号有 ${ts.length} 条`).toBe(1)
    }
    const chainTitles = TITLES.filter((t) => t.req.chain)
    expect(chainTitles.length).toBe(COMPANION_CHAINS.length)
    for (const t of chainTitles) {
      expect(chainDef(t.req.chain!), `称号 ${t.id} 指向了不存在的链 ${t.req.chain}`).toBeTruthy()
    }
  })

  it('称号不带任何属性 —— 把故事听完不该换来攻击力', () => {
    for (const t of TITLES.filter((x) => x.req.chain)) {
      expect(Object.keys(t.mods).length, `${t.name} 带了属性加成`).toBe(0)
    }
  })

  it('链没走完不解锁,走完才解锁,且进度文案说得出是哪条线', () => {
    const c = COMPANION_CHAINS[0]
    const t = titleOf(c.id)!
    const base = { counters: {}, major: 99, cleared: 0 }
    expect(isTitleUnlocked(t, { ...base, chainsDone: [] })).toBe(false)
    expect(isTitleUnlocked(t, { ...base, chainsDone: [c.id] })).toBe(true)
    const text = titleReqText(t, { ...base, chainsDone: [] })
    expect(text).toContain(c.name)
    expect(titleReqText(t, { ...base, chainsDone: [c.id] })).toContain('已走完')
  })
})
