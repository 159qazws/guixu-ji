/*
 * TapTap 小游戏容器的全局 `tap` 探测 —— 全项目唯一入口。
 *
 * 为什么单独抽一个文件:广告(core/ads)与一键登录(core/tapLogin)都要问同一个问题
 * 「现在在不在 TapTap 容器里,内核给没给某个方法」,各写一份判定迟早会漂移。
 *
 * 运行环境:官方原文「不同于浏览器,**这个运行环境没有 BOM 和 DOM API**,只有 tap 系列 API」。
 * 所以在本地 dev / 普通浏览器 / 未注入 tap 的 WebView 里,本函数一律返回 null ——
 * 调用方据此走降级,不请求、不抛错、不白屏。
 *
 * 只认「对象」会漏掉另一种注入形态:内核有时把 tap 挂成带静态方法的**函数**。
 * 两种都收 —— 拿到后由调用方逐个用 typeof 确认方法在不在,
 * 放宽判定不会把「不可用」误判成「可用」,只会少漏一次机会。
 */
export function tapGlobal(): Record<string, unknown> | null {
  const g = globalThis as unknown as { tap?: unknown }
  const t = g?.tap
  if (!t) return null
  return typeof t === 'object' || typeof t === 'function' ? (t as Record<string, unknown>) : null
}
