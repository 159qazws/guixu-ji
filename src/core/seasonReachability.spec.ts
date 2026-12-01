import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { ACTIVITY_SLOTS } from '@/data/activityPool'
import { SEASON_EXP_BY_ACTION } from '@/data/season'
import { SEASON_TASKS, SEASON_DAILY_TASKS, SEASON_WEEKLY_TASKS } from '@/data/seasonTasks'

// P1 运营系统的**可达性审计**:把「登记了却点不到 / 经验来源没有真实动作」变成红灯。
//
// 三条口径:
//   ① 每个活动位的 outlet 必须是一个**既有出口符号**,真的出现在某处生产代码里
//      (不是声明在表里就算数 —— 那等于活动挂着一扇没人开的门);
//   ② 赛季经验表的每个 key 必须落在服务端动作白名单(server/actions.mjs)里,
//      否则这个动作永不发生,经验是死的;
//   ③ 战令任务(借鉴参考游戏战令任务面板的 IA)逐条遍历:计数名必须有真实 track() 产出源、
//      折算动作必须在唯一的经验来源表内 —— 任一环断开,任务就是一张永远领不到的纸。

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) sourceFiles(p, out)
    else if (/\.(ts|vue)$/.test(name)) out.push(p)
  }
  return out
}

describe('活动池:每个活动位都有一扇真能开的门(outlet 可达)', () => {
  const srcRoot = resolve(process.cwd(), 'src')
  const files = sourceFiles(srcRoot).filter((f) => !/\.(spec|test)\.ts$/.test(f))

  it('outlet 是既有出口符号,在生产代码里确有其调用', () => {
    const missing: string[] = []
    for (const a of ACTIVITY_SLOTS) {
      const re = new RegExp(`(?<![\\w$])${a.outlet}(?![\\w$])`)
      const hit = files.some((f) => {
        const body = readFileSync(f, 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/(?<!:)\/\/[^\n]*/g, '')
          .replace(/import[\s\S]*?from\s+['"][^'"]+['"];?/g, '')
        return re.test(body)
      })
      if (!hit) missing.push(`${a.id} → ${a.outlet}`)
    }
    expect(missing, `以下活动位的出口符号在生产代码里找不到:${missing.join('、')}`).toEqual([])
  })

  it('活动位 id 唯一', () => {
    expect(new Set(ACTIVITY_SLOTS.map((a) => a.id)).size).toBe(ACTIVITY_SLOTS.length)
  })

  it('活动池界面给的是「前往」入口,不把内部符号名漏给玩家', () => {
    const panel = readFileSync(join(srcRoot, 'components', 'ActivityPoolPanel.vue'), 'utf8')
    // 每个活动都必须点得进去:按钮吃表里的 `to`,而不是只显示 outlet 名字
    expect(panel.includes('@click="go('), '活动池未接跳转').toBe(true)
    expect(panel.includes('a.to') && panel.includes('rotateDef.to') || panel.includes('a.to'), '活动池未读表里的 to').toBe(true)
    // 模板里绝不能出现 outlet 字段 —— 那是给审计看的,不是给人看的
    const template = panel.slice(panel.indexOf('<template>'))
    expect(template.includes('.outlet'), '活动池把内部出口符号名渲染给玩家了').toBe(false)
  })
})

describe('赛季面板:本地视图兜底(服务端取不到也看得见进度)', () => {
  it('先用 readSeasonView 成形,再用云端快照校正', () => {
    // 之前只 await cloud.getSeason():请求失败 / 未登录 / mock 无此路由时返回 null,
    // 面板就空成「暂无进行中的赛季」—— 玩家明明在赛季里,却什么都看不到。
    const panel = readFileSync(join(resolve(process.cwd(), 'src'), 'components', 'SeasonPanel.vue'), 'utf8')
    expect(panel.includes('readSeasonView'), '赛季面板未读本地进度').toBe(true)
    const localAt = panel.indexOf('readSeasonView(now.value)')
    const remoteAt = panel.indexOf('cloud.getSeason()')
    expect(localAt).toBeGreaterThan(-1)
    expect(remoteAt).toBeGreaterThan(-1)
    expect(localAt, '本地视图必须排在云端请求之前成形').toBeLessThan(remoteAt)
  })
})

describe('赛季经验:每个动作 key 都在服务端白名单内', () => {
  const actionsPath = resolve(process.cwd(), 'server', 'actions.mjs')

  it('经验来源表的 key 均为真实动作(否则经验永不发生)', () => {
    const src = readFileSync(actionsPath, 'utf8')
    const missing = Object.keys(SEASON_EXP_BY_ACTION).filter(
      (action) => !src.includes(`'${action}'`) && !src.includes(`"${action}"`)
    )
    expect(missing, `以下动作不在服务端白名单内,赛季经验是死的:${missing.join('、')}`).toEqual([])
  })

  it('相对路径可读(防审计自身写错)', () => {
    expect(relative(process.cwd(), actionsPath)).toContain('actions.mjs')
  })
})

describe('战令任务:逐条遍历全表(计数有产出源 / 经验有唯一出口 / 入口与领奖可达)', () => {
  const root = process.cwd()
  const actionsPath = resolve(root, 'server', 'actions.mjs')
  const actionsSrc = readFileSync(actionsPath, 'utf8')

  /** 真实 track('xxx') 计数名全集 —— 扫描面与 dataIntegrity 的日常审计同宽(核心 + 界面 + 服务端) */
  const trackedCounters = (() => {
    const dirs = ['src/core', 'src/stores', 'src/views', 'src/components', 'server']
    const text = dirs
      .flatMap((dir) =>
        readdirSync(join(root, dir), { recursive: true })
          .filter((f) => {
            const name = String(f)
            if (name.endsWith('.spec.ts') || name.endsWith('.test.mjs')) return false
            return dir === 'server' ? name.endsWith('.mjs') : name.endsWith('.ts') || name.endsWith('.vue')
          })
          .map((f) => readFileSync(join(root, dir, String(f)), 'utf8')))
      .join('\n')
    return new Set([...text.matchAll(/track\(\s*'([A-Za-z_]+)'/g)].map((m) => m[1]))
  })()

  it('每个计数名都真有 track() 产出点(否则该任务进度恒 0、永远领不了)', () => {
    expect(trackedCounters.size).toBeGreaterThan(5) // 正则失效会得空集,下面断言就假通过
    const missing = SEASON_TASKS
      .filter((t) => !trackedCounters.has(t.counter))
      .map((t) => `${t.id}:${t.counter}`)
    expect(missing, `这些战令任务的计数名没有 track() 调用点:${missing.join(', ')}`).toEqual([])
  })

  it('每条任务的折算动作都在唯一的经验来源表内,且真有经验(不另立第二套发经验路径)', () => {
    const missing = SEASON_TASKS
      .filter((t) => !(SEASON_EXP_BY_ACTION[t.action] > 0))
      .map((t) => `${t.id}:${t.action}`)
    expect(missing, `这些战令任务的折算动作不在 SEASON_EXP_BY_ACTION 内:${missing.join(', ')}`).toEqual([])
  })

  it('每条任务的折算动作也在服务端白名单内(否则该动作永不发生)', () => {
    const missing = SEASON_TASKS
      .filter((t) => !actionsSrc.includes(`'${t.action}'`))
      .map((t) => `${t.id}:${t.action}`)
    expect(missing, `这些动作不在服务端白名单内:${missing.join(', ')}`).toEqual([])
  })

  it('表本身站得住:id 唯一、两栏都非空、目标为正、栏位合计等于全表', () => {
    expect(new Set(SEASON_TASKS.map((t) => t.id)).size).toBe(SEASON_TASKS.length)
    expect(SEASON_DAILY_TASKS.length).toBeGreaterThan(0)
    expect(SEASON_WEEKLY_TASKS.length).toBeGreaterThan(0)
    expect(SEASON_DAILY_TASKS.length + SEASON_WEEKLY_TASKS.length).toBe(SEASON_TASKS.length)
    // 内容口径:战令任务已铺到 20 条(每日 10 + 每周 10);低于此数说明内容被削
    expect(SEASON_TASKS.length).toBeGreaterThanOrEqual(20)
    for (const t of SEASON_TASKS) {
      expect(t.target, `${t.id} 的目标非正`).toBeGreaterThan(0)
      expect(['daily', 'weekly']).toContain(t.cadence)
      expect(t.name.length).toBeGreaterThan(0)
      expect(t.requirement.length).toBeGreaterThan(0)
    }
    // 栏位归属不能写漏:每日表里不许混进 weekly,反之亦然
    expect(SEASON_DAILY_TASKS.every((t) => t.cadence === 'daily')).toBe(true)
    expect(SEASON_WEEKLY_TASKS.every((t) => t.cadence === 'weekly')).toBe(true)
  })

  it('入口可达:赛季面板铺出「战令任务」页签并挂载任务面板', () => {
    const panel = readFileSync(join(root, 'src', 'components', 'SeasonPanel.vue'), 'utf8')
    expect(panel.includes("key: 'tasks'"), 'SeasonPanel 未登记「战令任务」页签').toBe(true)
    expect(panel.includes('<SeasonTaskPanel'), 'SeasonPanel 未挂载 SeasonTaskPanel')
      .toBe(true)
  })

  it('领奖出口可达:任务面板 → cloud 动作 → 服务端白名单,三段都在', () => {
    const taskPanel = readFileSync(join(root, 'src', 'components', 'SeasonTaskPanel.vue'), 'utf8')
    expect(taskPanel.includes('claimSeasonTask'), '任务面板未接领取出口').toBe(true)
    const cloud = readFileSync(join(root, 'src', 'stores', 'cloud.ts'), 'utf8')
    expect(cloud.includes("'season.taskClaim'"), 'cloud 未登记 season.taskClaim 动作').toBe(true)
    expect(actionsSrc.includes("'season.taskClaim'"), '服务端白名单缺 season.taskClaim').toBe(true)
  })
})
