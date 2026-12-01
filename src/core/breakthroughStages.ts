// 破境进度节点:把「卡在哪一步」从一句 reason 摊成一条看得见的路。
//
// 纯函数、零 store 依赖(风格对齐 core/hints.ts):状态快照由 core/breakthrough 组装,
// 判定顺序**逐字复刻** breakthrough.ts 的 if-else 链(身死 → 界尽头 → 修为 → 灵气 →
// 仙元力 → 兽关),否则 peakBeast.spec「资源提示优先于兽关」会翻。强不变量(见 spec):
//   stages.every(s => s.state !== 'current')  ⇔  info.can === true

export type StageState = 'done' | 'current' | 'pending' | 'optional'
export type StageKey = 'alive' | 'realm' | 'exp' | 'qi' | 'yuan' | 'beast' | 'decision'

export interface BreakthroughStage {
  key: StageKey
  /** 节点名(达成态的描述) */
  label: string
  state: StageState
  /** 未达成时还差多少(人话;已达成/可选为空) */
  gap: string
  /** 未达成时去哪补(去处提示;已达成/可选为空) */
  to: string
}

export interface StageSnapshot {
  dead: boolean
  atMaxRealm: boolean
  expFull: boolean
  qi: number
  qiCost: number
  /** 仙界大关的仙元力门槛(=0 表示本关不设) */
  yuanCost: number
  yuan: number
  majorStep: boolean
  beastSlain: boolean
  beastName: string
  /** 大关:有劫型可渡(据决定是否列出「接劫姿态」这一可选节点) */
  hasTribulation: boolean
}

interface Gate {
  key: StageKey
  label: string
  passed: boolean
  applicable: boolean
  gap: string
  to: string
}

/** 前置节点清单:不入流的「未达成」= current,其后的一律 pending */
export function breakthroughStages(s: StageSnapshot): BreakthroughStage[] {
  const gates: Gate[] = [
    { key: 'alive', label: '心神在体', passed: !s.dead, applicable: true, gap: '身死道消', to: '转世重修' },
    { key: 'realm', label: '犹有路可进', passed: !s.atMaxRealm, applicable: true, gap: '已至此界尽头', to: '此界已无更高处' },
    { key: 'exp', label: '修为盈满', passed: s.expFull, applicable: true, gap: '修为未盈', to: '闭关挂机' },
    {
      key: 'qi', label: `灵气 ≥ ${Math.ceil(s.qiCost)}`, passed: s.qi >= s.qiCost, applicable: true,
      gap: `还差 ${Math.max(0, Math.ceil(s.qiCost - s.qi))} 灵气`, to: '灵气页 / 挂机回灵'
    },
    {
      key: 'yuan', label: `仙元力 ≥ ${s.yuanCost}`, passed: s.yuan >= s.yuanCost, applicable: s.yuanCost > 0,
      gap: `还差 ${Math.max(0, Math.ceil(s.yuanCost - s.yuan))} 仙元力`, to: '灵泉台凝聚'
    },
    {
      key: 'beast', label: `已斩「${s.beastName}」`, passed: s.beastSlain, applicable: s.majorStep && !s.atMaxRealm,
      gap: `须先斩「${s.beastName}」`, to: '历练提升战力'
    }
  ]

  const stages: BreakthroughStage[] = []
  let foundCurrent = false
  for (const g of gates) {
    if (!g.applicable) continue
    let state: StageState
    if (g.passed) state = 'done'
    else if (!foundCurrent) { state = 'current'; foundCurrent = true }
    else state = 'pending'
    stages.push({
      key: g.key, label: g.label, state,
      gap: state === 'done' ? '' : g.gap,
      to: state === 'done' ? '' : g.to
    })
  }
  // 接劫姿态:仅大关有,且它是**可选项**不是前置 —— 永远 optional,不参与 can 判定
  if (s.hasTribulation) {
    stages.push({ key: 'decision', label: '接劫姿态(可选)', state: 'optional', gap: '', to: '' })
  }
  return stages
}
