// 破境气象:大关渡成时,天地为之一变的那一句。
//
// 只是文案表 —— 不含任何数值、不接任何加成,纯粹给破境这一刻一个「身份感」。
// 全表按 REALMS_SPEC 的 id 覆盖(缺一不可,reachability 审计会拦):每个境界一句,
// 说的是「踏入此境,天与地各是什么模样」,不是属性说明。

export type PhenomenaTone = 'mortal' | 'tribulation' | 'immortal'

export interface RealmPhenomenon {
  /** 气象之名(短,作抬头) */
  name: string
  /** 一句气象描述(定音层展示) */
  line: string
  tone: PhenomenaTone
}

const P: Record<string, RealmPhenomenon> = {
  lianqi: { name: '引气入体', tone: 'mortal', line: '四野灵气如水初涨,顺着毛孔往骨血里钻。' },
  zhuji: { name: '立基之象', tone: 'mortal', line: '脚下石台无风自裂,细纹如根,扎进三丈地脉。' },
  jindan: { name: '金丹凝辉', tone: 'mortal', line: '丹田一点金光透体而出,照得林中飞鸟齐齐落地。' },
  yuanying: { name: '婴啼撼谷', tone: 'mortal', line: '一声婴啼自识海响起,满谷山岚倒卷而回。' },
  huashen: { name: '神游太虚', tone: 'mortal', line: '元神脱体一线,掠过云头三千里,又稳稳落回肩上。' },
  lianxu: { name: '墟中窥道', tone: 'mortal', line: '眼前虚无处裂开一道细缝,缝里透着不属于此世的光。' },
  heti: { name: '天人合契', tone: 'mortal', line: '血肉与道纹相融,举手投足皆有风雷应和。' },
  dacheng: { name: '大乘气象', tone: 'mortal', line: '天地四极一同低鸣,似在为一个凡人之巅让路。' },
  dujie: { name: '雷池立命', tone: 'tribulation', line: '劫云压城,雷池绕身不散 —— 此身自此半人半天。' },
  xianren: { name: '仙骨初成', tone: 'immortal', line: '凡尘自脚下褪去,一步踏出,已在另一重天地。' },
  tianxian: { name: '天光加身', tone: 'immortal', line: '九天垂下万道光华,尽数落在此身,再无人可遮。' },
  zhenxian: { name: '真境无相', tone: 'immortal', line: '身在处即是道,一呼一吸都与这一方天地的开合同拍。' }
}

/** 取某境界的破境气象;未开放/未知 id 归 null */
export function realmPhenomenonOf(realmId: string): RealmPhenomenon | null {
  return P[realmId] ?? null
}

/** 全表(审计用:须覆盖 REALMS_SPEC 全部 id) */
export const REALM_PHENOMENA: Record<string, RealmPhenomenon> = P
