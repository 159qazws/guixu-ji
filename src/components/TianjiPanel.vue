<script setup lang="ts">
import { computed } from 'vue'
import { useNowTick } from '@/composables/useNowTick'
import { useBosses } from '@/stores/bosses'
import { useCultivation } from '@/stores/cultivation'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { TIANJI_DAILY_EXCHANGE_LIMIT, TIANJI_EXCHANGE_FAME_COST } from '@/data/bossTypes'
import { SKILL_BOOKS, SKILL_BOOK_PHASES, skillBookById, skillBookName } from '@/data/skillBooks'
import { skillById } from '@/data/tables/skills'
import { fmtG } from '@/utils/format'
import { gnValue } from '@/utils/gnum'

/**
 * 天机阁(§12 / §12.2):天机值(名声)换技能书 → 书架参悟 → 装到技能位。
 *
 * 这一整条链路原先挂在 BOSS 页的「天机榜」二级页里(BossDetailPage),现按归属搬进坊市:
 * 「换」走 stores/bosses.exchangeTianji,「悟」与「上场」走 stores/cultivation ——
 * 本组件只把两边的事实摆出来 + 递一次点击,不另记账(每日名额与扣费仍由 store 各管一手)。
 * 「天机榜」那场战斗仍在 战斗 · BOSS 页,与本阁互不影响。
 */
const bosses = useBosses()
const cult = useCultivation()
const res = useResources()
const ui = useUi()

/** 每秒对一次时:跨零点后今日兑换名额要自己重开(与其余日课同一口径) */
const nowTick = useNowTick()

const fameValue = computed(() => gnValue(res.fame))
const exchangesLeft = computed(() => {
  bosses.ensure(nowTick.value)
  return Math.max(0, TIANJI_DAILY_EXCHANGE_LIMIT - bosses.tianjiExchanges)
})

/** 一招的数值摘要(数值全取自 skills 表,此处只做排版) */
function skillSummary(skillId: string): string {
  const s = skillById(skillId)
  if (!s) return ''
  const parts = [`伤害 ×${s.damageCoef}`]
  if (s.subHits && s.subHits > 1) parts.push(`${s.subHits} 段`)
  if (s.controlType) parts.push(`${s.controlType} ${s.controlValue}`)
  if (s.sealHealChance) parts.push('封回血')
  return parts.join(' · ')
}

const bookRows = computed(() =>
  SKILL_BOOKS.map((b) => ({
    def: b,
    name: skillBookName(b),
    phase: SKILL_BOOK_PHASES[b.phase],
    summary: skillSummary(b.skillId),
    owned: (cult.skillBooks[b.id] ?? 0) > 0,
    learned: cult.learnedSkills.includes(b.skillId),
    canExchange: bosses.tianjiUnlocked() && exchangesLeft.value > 0 && fameValue.value >= TIANJI_EXCHANGE_FAME_COST
  }))
)

/** 书架:换来了还没读的书 */
const shelfRows = computed(() =>
  Object.entries(cult.skillBooks)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => {
      const b = skillBookById(id)
      return { id, n, name: b ? skillBookName(b) : id, desc: b?.desc ?? '' }
    })
)

function doExchange(bookId: string) {
  const r = bosses.exchangeTianji(Date.now(), bookId)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`换得《${skillBookName(skillBookById(bookId)!)}》技能书,入我书架`, 'good')
}

function doRead(bookId: string) {
  const r = cult.readSkillBook(bookId)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`参悟《${skillById(r.skillId!)?.name ?? ''}》,此式归我`, 'good')
}
</script>

<template>
  <div class="space-y-3">
    <section class="card" data-tianji-books="1">
      <div class="flex items-center justify-between gap-2">
        <h3 class="card-title">天机书阁 · 换书</h3>
        <span class="shrink-0 text-[10px] text-ink/40">
          名声 {{ fmtG(res.fame) }} · 今日可换 {{ exchangesLeft }}/{{ TIANJI_DAILY_EXCHANGE_LIMIT }}
        </span>
      </div>
      <p class="text-[10px] leading-relaxed text-ink/40">
        天机值换的是技能书(§12)。换一部、读一页,招式便归你 —— 悟得的招式在「人物 · 功法」的技能位上场出战。
      </p>
      <div
        v-for="r in bookRows" :key="r.def.id"
        class="rounded border border-hairline px-2 py-1.5" :class="r.learned && 'opacity-60'"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="min-w-0 truncate text-xs">《{{ r.name }}》
            <small class="ml-1 text-[10px] text-ink/40">{{ r.phase }}</small>
          </span>
          <span class="flex shrink-0 items-center gap-2">
            <span v-if="r.learned" class="text-[10px] text-sunset-soft">已悟</span>
            <span v-else-if="r.owned" class="text-[10px] text-sunset-soft/80">已在书架</span>
            <button v-else class="btn btn-xs" :disabled="!r.canExchange" @click="doExchange(r.def.id)">换</button>
          </span>
        </div>
        <div class="text-[10px] text-ink/45">{{ r.summary }} · 耗名声 {{ TIANJI_EXCHANGE_FAME_COST }}</div>
        <div class="text-[10px] text-ink/35">{{ r.def.desc }}</div>
      </div>
      <div v-if="!bosses.tianjiUnlocked()" class="text-[10px] text-sunset-soft/70">金丹期方可问天机。</div>
    </section>

    <section v-if="shelfRows.length" class="card" data-tianji-shelf="1">
      <h3 class="card-title">书架</h3>
      <div
        v-for="s in shelfRows" :key="s.id"
        class="flex items-center justify-between gap-2 rounded border border-hairline px-2 py-1.5"
      >
        <span class="min-w-0 truncate text-xs">《{{ s.name }}》技能书 ×{{ s.n }}
          <small class="ml-1 text-[10px] text-ink/40">{{ s.desc }}</small>
        </span>
        <button class="btn btn-xs shrink-0" data-read="1" @click="doRead(s.id)">参悟</button>
      </div>
    </section>

    <!-- 技能位已并入「人物 · 功法」(与功法/秘术同屏,才是玩家直觉的装配处);此处只留一句指路 -->
    <section class="card" data-tianji-slots-link="1">
      <h3 class="card-title">技能位</h3>
      <p class="text-[10px] leading-relaxed text-ink/45">
        上场招式(技能书悟得 / 法宝寻获)的装配已移至
        <span class="text-sunset-soft">人物 · 功法 · 技能位</span> —— 与功法起手式、已悟秘术同屏查看。
      </p>
    </section>
  </div>
</template>
