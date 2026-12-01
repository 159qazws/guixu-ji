import type { EquipmentInstance, SignInscription, SignState, StatMods } from '@/types'
import {
  SIGN_CRYSTAL_FROM_RANK, SIGN_LEVEL_MODS, SIGN_MAX_LEVEL, SIGN_TEXT_MAX_LEN,
  signTributeOffer
} from '@/data/sign'

// ============================================================
// 签名纯函数层(仙品专属)。
//
// 铁律(需求锁定):
//   ① 仅仙品(rank5)可签 —— canSign 校验;
//   ② 签名一经添加**不可修改**:text 由创建时定死,后续只在 level 上递增;
//   ③ **不可移除**:无 unsign;器件被销毁/转世外物散去时签名自然随件消失,但拆不出来;
//   ④ 等级封顶 +30。
//
// 签名属性经装备 mods 唯一出口进战(见 stores/inventory.equipMods)。
// ============================================================

/** 清洗自定义签名文字:去空白、截断到上限,空文字回落到默认「无名」 */
export function cleanSignText(text: string): string {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, SIGN_TEXT_MAX_LEN)
  return t || '无名'
}

/**
 * 器铭只认「签名门土贡」的真实地域;地域不在地脉土贡表、或那味不是落签料,
 * 一律丢弃。它没有数值,不需要连累整条签名。
 */
export function sanitizeInscription(x: unknown): SignInscription | undefined {
  if (typeof x !== 'object' || x === null) return undefined
  const raw = x as Partial<SignInscription>
  if (typeof raw.regionId !== 'string' || typeof raw.materialId !== 'string') return undefined
  const offer = signTributeOffer(raw.regionId)
  if (!offer || offer.materialId !== raw.materialId) return undefined
  return { regionId: offer.regionId, materialId: offer.materialId }
}

/** 新签名(创建即 level 1);器铭仅在合法时随签名落盘 */
export function makeSign(text: string, inscription?: SignInscription): SignState {
  const out: SignState = { text: cleanSignText(text), level: 1 }
  const ins = sanitizeInscription(inscription)
  if (ins) out.inscription = ins
  return out
}

/** 升一阶(封顶 SIGN_MAX_LEVEL) */
export function levelUp(state: SignState): SignState {
  return { ...state, level: Math.min(SIGN_MAX_LEVEL, Math.max(1, Math.floor(state.level)) + 1) }
}

/** 签名已满级 */
export function signMaxed(state?: SignState): boolean {
  return !!state && state.level >= SIGN_MAX_LEVEL
}

/** 该件是否可落签(仅仙品、且尚无签名) */
export function canSign(item: EquipmentInstance): boolean {
  return item.qualityRank >= SIGN_CRYSTAL_FROM_RANK + 1 && !item.sign
}

/**
 * 单件签名按等级折算的 mods。
 *
 * `mult` 是「铭纹」技艺的产出倍率(与强化读「锻打」同一条纪律):
 * 签名基础数值固定(每级三维 +1%),技艺只在此基础上等比放大,零级恒为 ×1(完全中性)。
 */
export function signBaseMods(state: SignState, mult = 1): StatMods {
  const lvl = Math.max(0, Math.min(SIGN_MAX_LEVEL, Math.floor(state.level)))
  const m = Number.isFinite(mult) && mult > 0 ? mult : 1
  const out: StatMods = {}
  for (const [k, v] of Object.entries(SIGN_LEVEL_MODS)) {
    out[k as keyof StatMods] = (v ?? 0) * lvl * m
  }
  return out
}

/** 已穿各件的签名总加成 —— 并入装备 mods 唯一出口;`mult` 见 signBaseMods */
export function signModsOfItems(items: EquipmentInstance[], mult = 1): StatMods {
  const out: StatMods = {}
  for (const it of items) {
    if (!it.sign) continue
    for (const [k, v] of Object.entries(signBaseMods(it.sign, mult))) {
      const key = k as keyof StatMods
      out[key] = (out[key] ?? 0) + (v ?? 0)
    }
  }
  return out
}

/**
 * 分解产出的混元天晶:仅极品(rank4)可得 —— 于是升签的料只在中期极品洪流里出,
 * 仙品本身不给(要留着签)。与旧「非稀有红装」口径等价(旧红装=极品那一档)。
 */
export function crystalsFromSalvage(item: EquipmentInstance): number {
  return item.qualityRank === SIGN_CRYSTAL_FROM_RANK ? 1 : 0
}

/**
 * 坏档自愈:把存盘里的 sign 洗成合法结构,洗不动就返回 undefined(抹掉,
 * 不连累整件 —— 与 setId / sockets 同一条「能救则救」的纪律)。
 * 旧模型(档位/星级/attrs)结构对不上,一律返回 undefined。
 */
export function sanitizeSign(x: unknown): SignState | undefined {
  if (typeof x !== 'object' || x === null) return undefined
  const s = x as Partial<SignState>
  if (typeof s.text !== 'string') return undefined
  if (typeof s.level !== 'number' || !Number.isFinite(s.level)) return undefined
  const level = Math.max(1, Math.min(SIGN_MAX_LEVEL, Math.floor(s.level)))
  const out: SignState = { text: cleanSignText(s.text), level }
  const ins = sanitizeInscription((s as Partial<SignState>).inscription)
  if (ins) out.inscription = ins
  return out
}
