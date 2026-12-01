<script setup lang="ts">
/**
 * 品质标识:品名 + 色阶词 + 顶阶角标(红装/真稀有) + 签名星。
 *
 * 全站器物共用这一枚 —— 只靠名字的颜色分不清「道器 / 神品 / 签名件」,
 * 而这三样恰恰是最该一眼认出来的:红装分解出混元天晶、真稀有是顶点、
 * 签名件是同阶最强单件(见 data/sign、data/qualities)。
 */
import { computed } from 'vue'
import { qualityByRank, qualityHue, qualityMark } from '@/data/qualities'

const props = defineProps<{
  rank: number
  /** 签名状态(EquipmentInstance.sign);有 level 才落角标 */
  sign?: { text?: string; level?: number } | null
  /** 紧凑模式:省掉品名,只留色阶词(给窄行用) */
  compact?: boolean
}>()

const q = computed(() => qualityByRank(props.rank))
const hue = computed(() => qualityHue(props.rank))
const mark = computed(() => qualityMark(props.rank))
const signLevel = computed(() => props.sign?.level ?? 0)

const chipStyle = computed(() => ({
  color: q.value.color,
  borderColor: `${q.value.color}66`,
  background: `${q.value.color}1a`
}))
const markStyle = computed(() => ({
  color: q.value.color,
  borderColor: `${q.value.color}99`
}))
</script>

<template>
  <span class="inline-flex items-center gap-0.5 whitespace-nowrap align-middle">
    <!-- 品质印章:一枚色阶小章,让「多好」先由图形说出来,再交给文字确认。
         素材(ui_seal_1..5)早就画好了,但此前全站零调用 —— 品质名一多,玩家得逐字读
         颜色才分得清道器与神品;一枚章比一个字快。超出 1..5 档时不画,免得挂一枚空框。 -->
    <i v-if="rank >= 1 && rank <= 5" class="seal" :data-rank="rank" aria-hidden="true" />
    <span
      class="rounded border px-1 text-[9px] leading-[14px]"
      :style="chipStyle" :data-quality="rank"
    ><template v-if="!compact">{{ q.name }}</template><span :class="!compact && 'ml-0.5'" class="opacity-80">{{ hue }}</span></span>
    <span
      v-if="mark"
      class="rounded border px-1 text-[9px] leading-[14px]"
      :style="markStyle" :data-mark="mark"
    >{{ mark }}</span>
    <span
      v-if="signLevel > 0"
      class="rounded border border-sunset-soft/50 px-1 text-[9px] leading-[14px] text-sunset-soft"
      data-sign-tag="1"
    >签+{{ signLevel }}</span>
  </span>
</template>
