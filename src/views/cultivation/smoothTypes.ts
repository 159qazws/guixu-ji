/**
 * 平滑读数的形状(仅供拆分后的子组件声明 props 用,不含任何逻辑)。
 *
 * 读数由外壳 CultivationView 用 composables/useSmoothNumber 起一次,再传给子组件 ——
 * 保证「同一份派生数据只在一处算」(docs/ROADMAP §5.1 拆分纪律),
 * 不会出现两个组件各自缓动、同一屏读数不一致。
 */
export type SmoothValues = {
  readonly shown: { readonly value: number }
  readonly changed: { readonly value: boolean }
}
