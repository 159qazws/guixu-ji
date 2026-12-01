<script setup lang="ts">
/**
 * 器物槽位:一枚方形的「格」,里面放该器物的图形。
 *
 * 为什么要有它:行囊里的装备、材料、丹药此前都只是一行文字 + 一枚品质色签,
 * 扫读时全靠读字。加一枚固定的图形锚点后,眼睛先认出「这是什么类的东西」,
 * 再用颜色读出「多好」,最后才落到名字 —— 三条信息各走一条视觉通道,不互相挤。
 *
 * 图形从哪来(刻意不新造素材):
 *   · 装备:八个槽位本来就有线描图标(键名与 EquipSlot 对齐,见 data/glyphs)
 *   · 法宝 / 古宝 / 材料 / 丹药:用类别徽记(talisman / gem / leaf / sprout)
 * 这样「图形化」落在接线与版式上,不必再产一套器物立绘 —— 也对得上
 * docs/UI_KIT.md 的立场:UI 要的是精确与可重复,不是有机与不可预期。
 *
 * 配色:边框与外发光取品质色(与 QualityTag 同源),图形本身走 currentColor,
 * 所以同一枚图标在五个品阶下各有各的气色,而不是五套图。
 */
import { computed } from 'vue'
import GlyphIcon from './GlyphIcon.vue'
import type { GlyphName } from '@/data/glyphs'
import { qualityByRank } from '@/data/qualities'

const props = withDefaults(defineProps<{
  /** 槽位/类别图标 */
  icon: GlyphName
  /** 品质档位 1..5;越界或未给则走中性色 */
  rank?: number
  /** 尺寸档:行内小格 24 / 列表格 32 / 大格 40 */
  size?: 'sm' | 'md' | 'lg'
  /** 该器物是否已锁(锁定的器物在角落挂一枚小锁) */
  locked?: boolean
  /** 该器物是否已记器铭(纯视觉留痕,不参与任何数值) */
  inscribed?: boolean
}>(), { size: 'sm' })

const q = computed(() => (props.rank && props.rank >= 1 ? qualityByRank(props.rank) : null))
const box = computed(() => ({ '--slot-color': q.value?.color ?? '#7f8ea8' }))
/** 图标边长按格取,别让 24px 的格里塞一枚 18px 的图 —— 会顶到边线 */
const iconSize = computed(() => ({ sm: 13, md: 17, lg: 21 }[props.size]))
</script>

<template>
  <span class="ilv-slot" :class="`ilv-slot--${size}`" :style="box" :title="undefined" aria-hidden="true">
    <GlyphIcon :name="icon" :size="iconSize" />
    <i v-if="locked" class="ilv-slot-lock">·</i>
    <i v-if="inscribed" class="ilv-slot-ink" data-item-inscription-mark="1">铭</i>
  </span>
</template>
