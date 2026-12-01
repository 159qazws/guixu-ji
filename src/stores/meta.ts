import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { newMail } from '@/core/mail/mailbox'
import { ERAS } from '@/data/metagrowth'
import {
  metaProviderMods, readMetaView, type CollectionInputs, type MetaStateInputs, type MetaView
} from '@/core/metagrowth'
import { SCRIPTURES, scriptureDef } from '@/data/scriptures'
import { copyPriceOf, studyScripture as coreStudy } from '@/core/scriptures'
import { usePlayer } from './player'
import { useGame } from './game'
import { useEndgame } from './endgame'
import { useCultivation } from './cultivation'
import { useSeason } from './season'
import { useMail } from './mail'
import { useResources } from './resources'

// P3 长线成长的分片(修行簿 / 传承 / 收集总目标 / 里程碑纪元)。
//
// 定位:账号经验、等级、传承阶、完成度**全部派生自既有跨世资产**,不新存一份真值
// (避免与 counters/endgame 双记账漂移);本分片只落**纪元领奖记录**。
//   · provider 注入走 core/metagrowth 的唯一合并出口(metaProviderMods),方向 meta → player 单向;
//   · 纪元奖励经既有一封本地邮件投递(复用邮件领取出口,不新造发奖路径);
//   · 存档零迁移:字段可选,sanitize 自愈一次。

export const useMeta = defineStore('meta', () => {
  /** 已领取的纪元 id(唯一落盘的真值) */
  const claimedEras = ref<string[]>([])
  /** 藏书阁:已收集的典籍 id(跨世保留) */
  const scriptures = ref<string[]>([])
  /** 藏书阁:已研读的典籍 id(词条并入长线加成唯一出口) */
  const studiedScriptures = ref<string[]>([])

  /** 从各分片拼出长线状态输入(不新增任何写入点,纯读) */
  const inputs = computed<MetaStateInputs>(() => {
    const player = usePlayer()
    const game = useGame()
    const eg = useEndgame()
    const cult = useCultivation()
    const season = useSeason()
    const trialClears = Object.values(eg.trialRecords).reduce(
      (sum, r) => sum + (Number.isFinite(r?.clears) ? Math.max(0, r.clears) : 0), 0)
    const collection: CollectionInputs = {
      pet: Array.isArray(player.ownedPetIds) ? player.ownedPetIds.length : 0,
      gongfa: Object.keys(cult.learned ?? {}).length,
      artifact: Array.isArray(eg.artifacts) ? eg.artifacts.length : 0,
      ending: Array.isArray(game.endingsSeen) ? game.endingsSeen.length : 0,
      mark: Array.isArray(eg.marks) ? eg.marks.length : 0,
      scripture: scriptures.value.length
    }
    return {
      counters: { ...game.counters },
      lives: player.reincarnation?.count ?? 0,
      fruit: player.reincarnation?.daoFruit ?? 0,
      worldClears: eg.worldClears ?? {},
      trialClears,
      finaleCleared: !!eg.finaleCleared,
      seasonExp: season.exp ?? 0,
      collection,
      // 藏书阁研读词条:并入 metaProviderMods 的唯一合并出口(不另开注入路径)
      studiedScriptures: studiedScriptures.value,
      // 破境长线纪录:本世连渡/连败取 player 现值,生涯最高取只增不减的纪录字段。
      // 纯读、不动 player —— 展示侧与玩家实际读数同源(不另存一份真值)。
      records: {
        curWin: player.btWinStreak ?? 0,
        bestWin: player.btBestWinStreak ?? 0,
        curFail: player.btFailStreak ?? 0,
        bestFail: player.btBestFailStreak ?? 0,
        // 道基铭刻:最近一次渡劫的四字评语(纯身份记录,不挂加成)
        epitaph: player.tribEpitaph ?? ''
      },
      // 破境谱:走过的境界(跨世保留),词条并进 metaProviderMods 唯一出口
      btCodex: player.btCodexRealms ?? []
    }
  })

  /** 界面视图(唯一出口现算,不自算落地) */
  const view = computed<MetaView>(() => readMetaView(inputs.value, claimedEras.value))

  // 把长线的合计注入 player 的面板 —— 方向 meta → player(单向)。
  // 反过来(player 读 meta)会形成运行时环,取到未初始化的模块。
  usePlayer().registerMetaModsProvider(() => metaProviderMods(inputs.value))

  /** 领一纪元的结算奖励:判定 + 经一封本地邮件投递(复用邮件领取出口) */
  function claimEra(id: string): { ok: boolean; reason: string } {
    const era = ERAS.find((e) => e.id === id)
    if (!era) return { ok: false, reason: '无此纪元' }
    if (claimedEras.value.includes(id)) return { ok: false, reason: '该纪元已领取' }
    const reached = view.value.eras.find((r) => r.era.id === id)?.reached ?? false
    if (!reached) return { ok: false, reason: '本纪元尚未达成' }
    const built = newMail(
      {
        title: `纪元结算 · ${era.name}`,
        body: `道友行至「${era.name}」—— ${era.goal.name}既成,谨奉结算之礼,请点领取入袋。`,
        attachments: era.reward
      },
      { now: Date.now(), id: `meta_era_${era.id}` }
    )
    if (!built.ok) return { ok: false, reason: built.reason }
    claimedEras.value = [...claimedEras.value, id]
    useMail().pushLocalMail(built.mail)
    return { ok: true, reason: '' }
  }

  /** 坏档自愈:领奖记录归一(去重 + 只留真实纪元 id) */
  function sanitize() {
    if (!Array.isArray(claimedEras.value)) claimedEras.value = []
    const known = new Set(ERAS.map((e) => e.id))
    claimedEras.value = [...new Set(claimedEras.value.filter((id) => typeof id === 'string' && known.has(id)))]
    // 藏书阁:典籍 id 归一(去重 + 只留真实典);研读须「先收集」,悬空研读项剔除
    const knownSc = new Set(SCRIPTURES.map((s) => s.id))
    const cleanIds = (v: unknown): string[] =>
      Array.isArray(v) ? [...new Set(v.filter((id) => typeof id === 'string' && knownSc.has(id)))] : []
    scriptures.value = cleanIds(scriptures.value)
    studiedScriptures.value = cleanIds(studiedScriptures.value).filter((id) => scriptures.value.includes(id))
  }

  // ---------- 藏书阁:收集 / 誊抄 / 研读 ----------

  /** 收下一部典籍(去重;未知 id 不收)。返回是否为新得 */
  function collectScripture(id: string): boolean {
    if (!scriptureDef(id)) return false
    if (scriptures.value.includes(id)) return false
    scriptures.value = [...scriptures.value, id]
    return true
  }

  /** 研读一部典籍:判定走 core/scriptures 唯一出口;成功则记入已研读 */
  function studyScripture(id: string): { ok: boolean; reason: string } {
    const r = coreStudy(id, {
      major: usePlayer().major,
      owned: scriptures.value,
      studied: studiedScriptures.value
    })
    if (!r.ok) return r
    studiedScriptures.value = [...studiedScriptures.value, id]
    return { ok: true, reason: '' }
  }

  /** 誊抄一部典籍:以灵石买一份(唯一尺度 stoneByTier);已收集则不收一分钱 */
  function copyScripture(id: string): { ok: boolean; reason: string } {
    const def = scriptureDef(id)
    if (!def) return { ok: false, reason: '无此典籍' }
    if (scriptures.value.includes(id)) return { ok: false, reason: '此典已在阁中' }
    if (!useResources().spendStone(copyPriceOf(def))) return { ok: false, reason: '灵石不足' }
    scriptures.value = [...scriptures.value, id]
    return { ok: true, reason: '' }
  }

  return {
    claimedEras, scriptures, studiedScriptures,
    inputs, view, claimEra,
    collectScripture, studyScripture, copyScripture,
    sanitize
  }
}, {
  persist: {
    ...persistConfig('meta'),
    afterHydrate: () => useMeta().sanitize()
  }
})
