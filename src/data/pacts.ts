import type { PactDef } from '@/types'

// 契约:踏上远征前立的誓。**越苛刻的誓,道源越多**(sourceMult)。
// 这是唯一的「经济调节器」——它的职责是改收益倍数,不是改战术(改战术是八门的事)。

export const PACTS: PactDef[] = [
  {
    id: 'xue', name: '血契', seal: '血',
    desc: '立誓不疗伤。', ruleText: '一切回复无效',
    rules: { healMult: 0 }, sourceMult: 2.2
  },
  {
    id: 'can', name: '天残契', seal: '残',
    desc: '立誓带伤上阵。', ruleText: '开场仅余七成气血',
    rules: { playerStartHpPct: 0.7 }, sourceMult: 1.7
  },
  {
    id: 'ji', name: '疾战契', seal: '疾',
    desc: '立誓速决。', ruleText: '回合上限压至 25',
    rules: { maxRounds: 25 }, sourceMult: 2.0
  },
  {
    id: 'gu', name: '孤剑契', seal: '孤',
    desc: '立誓不借外物。', ruleText: '全程只许一件法宝生效',
    special: 'soloArtifact', sourceMult: 1.6
  },
  {
    id: 'wushang', name: '无伤契', seal: '完',
    desc: '立誓只求全胜之姿。', ruleText: '每场结束须留八成气血,否则誓破',
    special: 'endHp80', sourceMult: 3.0
  },
  {
    id: 'ni', name: '逆命契', seal: '逆',
    desc: '立誓自封本源。', ruleText: '主流派核心词条尽数封禁',
    special: 'sealCore', sourceMult: 4.0
  }
]

export function pactDef(id: string): PactDef | undefined {
  return PACTS.find((p) => p.id === id)
}
