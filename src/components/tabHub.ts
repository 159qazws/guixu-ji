import type { Component } from 'vue'
import type { GlyphName } from '@/data/glyphs'

/**
 * 一级 tab 内的二级页签定义(供 TabHub.vue 与各承载页共用)。
 *
 * 7-tab 骨架里,「主页」「伙伴」这类一级 tab 要把若干既有页面收进来
 * (修炼/人物/日常…或道侣/师承/器魂…)。既有页面各有自己的滚动与状态,
 * 不做搬家,只由承载页声明这份清单,交给 TabHub 铺一条二级页签栏并原样挂载。
 * comp 用 defineAsyncComponent 传入,保持既有路由级的按需加载不被合并成一个大包。
 *
 * comp 也可**省略**:此时 TabHub 只铺页签栏,内容由承载页用默认插槽渲染
 * (插槽作用域暴露 `active` 当前页签 key)。用于「内容全在一个视图里、按页签
 * v-if 切换」的场景(洞府/行囊等),免得为分页硬拆出一堆小组件。
 */
export interface HubTab {
  key: string
  label: string
  /**
   * 页签图标(可选)。**有图标就画,没有就只画字** —— 不是每个页签都值得占一枚图,
   * 中途加页签的人也不该被强制配图。图标一律取 data/glyphs 的水墨矢量集,
   * 颜色跟 currentColor(与底部一级页签同一套图形语言),不额外出一份位图。
   */
  icon?: GlyphName
  comp?: Component
  props?: Record<string, unknown>
  /**
   * 该二级页签上是否挂红点。**由承载页现算传入**(口径在 core/tabDots),
   * TabHub 只负责画那一枚朱砂点,不自作判定。
   * 与底部一级点同源:一级点恒等于其二级点们的或,不存在第二份口径。
   */
  dot?: boolean
}
