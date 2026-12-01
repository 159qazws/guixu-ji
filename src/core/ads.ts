/*
 * TapTap 小游戏广告接入 —— 激励视频 / 插屏 / Banner。
 *
 * ── 运行环境 ──
 * TapTap 小游戏的运行时是一个绑了若干方法的 JS VM,官方原文:
 *   「不同于浏览器,**这个运行环境没有 BOM 和 DOM API**,只有 tap 系列 API。」
 * 三个广告接口都挂在全局 `tap` 上:
 *   tap.createRewardedVideoAd({ adUnitId })    → 激励视频(全屏,看完发奖)
 *   tap.createInterstitialAd({ adUnitId })     → 插屏(自然间隙弹)
 *   tap.createBannerAd({ adUnitId, style })    → Banner(常驻,浮在网页之上)
 *
 * ── 降级纪律(本模块的第一原则)──
 * 本地 dev / 普通浏览器 / Electron / Capacitor / 未注入 tap 的 WebView 里**没有** `tap`。
 * 这些环境下全部按「不可用」处理:不请求、不抛错、不白屏,UI 据此隐藏广告入口。
 * 判定只有一条 —— globalThis.tap 存在,且要调的那个方法是个函数。
 * 所以广告接得再好,本地跑起来也看不出差别;要看效果必须真机进 TapTap 容器。
 *
 * ── 广告位 ID ──
 * 在 TapADN(Dirichlet,https://ssp.dirichlet.cn)后台建「媒体 → 推广位」后拿到。
 * 留空 = 该位尚未配置,同样按不可用处理 —— 宁可没有广告,也不要拿空 id 去请求
 * (空 id 会被平台拒,在审核期还可能被记为「空白广告位」)。
 */
import { tapGlobal } from './tapHost'

/**
 * 广告位 ID。留空即视为未配置,对应入口会自动消失。
 *
 * 值由 TapTap 服务端下发(check_ads_status 查当前应用的竖屏广告位),**不要**手工填 ——
 * 曾经这里填的是应用 ID(952567)当广告位,真机上请求必被平台拒:
 * 应用 ID 与广告位 ID 是两套编号,填错等于没配。现在的 1054324 是该应用竖屏位。
 * 同一竖屏广告位同时供激励视频与插屏使用(平台口径:横/竖屏各一个位,不分广告形态)。
 *
 * 当前启用**激励视频 + 插屏**;Banner 留空 = 关闭(不再创建实例)。
 * 日后要开 Banner,把 ID 填回来即可,其余代码不用动。
 */
export const AD_UNITS = {
  /** 激励视频:离线收益翻倍 / 日常任务翻倍用 */
  rewarded: '1054324',
  /** 插屏:开屏(冷启动)与历练结算后的自然间隙 */
  interstitial: '1054324',
  /** Banner:底部常驻(留空 = 关闭) */
  banner: ''
}

/** Banner 逻辑高度。TapTap 审核规范要求 ≤ 屏幕 10%,50 是竖屏下的稳妥值。 */
export const BANNER_HEIGHT = 50

/** 兜底标签栏高度(逻辑像素):测不到 .bottom-nav 时用它,免得 Banner 压住标签 */
const FALLBACK_NAV_HEIGHT = 52

/** 两次插屏的最小间隔。平台最佳实践要求 ≥2-3 分钟,取下限 2 分钟。 */
const INTERSTITIAL_MIN_MS = 120_000

// ── 平台的广告对象(官方未提供 TS 类型,这里按三个平台通用的形态声明最小面) ──
// 方法一律标可选:老内核可能少给某个 offXxx / onXxx,调用点用 ?. 兜住。

interface RewardedVideoAd {
  show(): Promise<void> | void
  load?(): Promise<void> | void
  onLoad(cb: () => void): void
  onError(cb: (err: unknown) => void): void
  /** res.isEnded 为 true 才是「完整看完」,奖励只认它 */
  onClose(cb: (res?: { isEnded?: boolean }) => void): void
  offError?(cb: (err: unknown) => void): void
  offClose?(cb: (res?: { isEnded?: boolean }) => void): void
  destroy?(): void
}

interface InterstitialAd {
  show(): Promise<void> | void
  load(): Promise<void> | void
  onError?(cb: (err: unknown) => void): void
  onClose?(cb: () => void): void
  destroy?(): void
}

interface BannerStyle {
  left?: number
  top?: number
  width?: number
  height?: number
  /** 平台按素材比例缩放后的真实尺寸(只读) */
  realWidth?: number
  realHeight?: number
}

interface BannerAd {
  show(): Promise<void> | void
  hide(): void
  destroy(): void
  onLoad?(cb: () => void): void
  onError?(cb: (err: unknown) => void): void
  onResize?(cb: (size: { width: number; height: number }) => void): void
  style?: BannerStyle
}

interface TapHost {
  createRewardedVideoAd?: (o: { adUnitId: string }) => RewardedVideoAd
  createInterstitialAd?: (o: { adUnitId: string }) => InterstitialAd
  createBannerAd?: (o: { adUnitId: string; style?: BannerStyle }) => BannerAd
  getSystemInfoSync?: () => {
    screenWidth?: number
    screenHeight?: number
    windowWidth?: number
    windowHeight?: number
    pixelRatio?: number
  }
}

/**
 * 取全局 tap;不在 TapTap 容器里就是 undefined,不抛错。
 * 探测本身收敛在 core/tapHost(登录那边也用它),这里只把它收窄成广告用的形状。
 */
function tapHost(): TapHost | null {
  return tapGlobal() as unknown as TapHost | null
}

/**
 * 环境自检:给「设置 → 广告」那一行用。
 * 返回的是**事实**,不是猜测 —— 便于在真机上判断到底是「容器没注入 tap」
 * 还是「注入了但广告位没生效」,两种情况要查的地方完全不同。
 */
export function adEnvironment(): {
  inTapTap: boolean
  /** 内核给了 tap,但连广告工厂方法都没有(内核版本旧/未开广告能力) */
  hostHasAdApi: boolean
  forms: string[]
  globalNames: string[]
} {
  const h = tapHost()
  const g = globalThis as unknown as Record<string, unknown>
  // 顺手探一遍同类小游戏运行时的全局名:有别的没 tap,说明跑错了容器
  const globalNames = ['tap', 'tt', 'wx', 'qq', 'ks', 'my', 'swan']
    .filter((n) => {
      const v = g[n]
      return v && (typeof v === 'object' || typeof v === 'function')
    })
  const forms: string[] = []
  if (rewardedSupported()) forms.push('激励视频')
  if (interstitialSupported()) forms.push('插屏')
  if (bannerSupported()) forms.push('横幅')
  return {
    inTapTap: h !== null,
    hostHasAdApi: !!(
      h?.createRewardedVideoAd || h?.createInterstitialAd || h?.createBannerAd
    ),
    forms,
    globalNames
  }
}

/** 视口尺寸。用 globalThis 而不是 window —— 小游戏 VM 里没有 window,直接读会抛。 */
function viewport(): { w: number; h: number } {
  const g = globalThis as unknown as { innerWidth?: number; innerHeight?: number }
  return { w: g.innerWidth ?? 375, h: g.innerHeight ?? 667 }
}

export function rewardedSupported(): boolean {
  return !!tapHost()?.createRewardedVideoAd && !!AD_UNITS.rewarded
}

export function interstitialSupported(): boolean {
  return !!tapHost()?.createInterstitialAd && !!AD_UNITS.interstitial
}

export function bannerSupported(): boolean {
  return !!tapHost()?.createBannerAd && !!AD_UNITS.banner
}

/** 是否运行在 TapTap 容器里(不管广告位配没配全) */
export function inTapTapHost(): boolean {
  return tapHost() !== null
}

/** 激励视频实例。官方实现是「**只创建一次**、回调只绑一次、启动时预加载」——
 *  同一个 adUnitId 反复 create 会让回调叠层、show 行为不确定,所以这里也走常驻单例。 */
let rewardedAd: RewardedVideoAd | null = null

/** 本次播放的结果出口。同一时刻只允许一次播放,否则两次 onClose 会把奖励发两遍 */
let settleReward: ((ok: boolean) => void) | null = null

function settleRewardOnce(ok: boolean) {
  const done = settleReward
  settleReward = null
  done?.(ok)
}

/** 取 (或首次创建) 激励视频实例。环境不支持 / 未配广告位时回 null。 */
function ensureRewardedAd(): RewardedVideoAd | null {
  if (rewardedAd) return rewardedAd
  const h = tapHost()
  if (!h?.createRewardedVideoAd || !AD_UNITS.rewarded) return null
  try {
    const ad = h.createRewardedVideoAd({ adUnitId: AD_UNITS.rewarded })
    if (!ad) return null
    ad.onClose((res) => settleRewardOnce(!!res?.isEnded))
    ad.onError((err) => {
      // 真机上没有别的抓手:errCode/errMsg 能在 vConsole 里看到,才算「可排查」
      const e = err as { errCode?: number; errMsg?: string } | undefined
      console.warn('[ad] 激励视频错误:', e?.errCode ?? '未知', e?.errMsg ?? '未知')
      settleRewardOnce(false)
    })
    rewardedAd = ad
    try {
      // 预加载。省掉这一步,真机上点下去就是一段「没反应」的空白,show 还得再兜一次
      Promise.resolve(ad.load?.()).catch(() => {
        /* 预加载失败不打扰:show 失败时还会 load + 重试一次 */
      })
    } catch {
      /* 老内核没有 load:交给 show 的失败重试路径 */
    }
    return ad
  } catch {
    return null
  }
}

/**
 * 预热激励视频(官方建议启动时预加载)。
 *
 * 等到用户点下按钮那一刻才 create + load 就晚了 —— 素材得现下,真机上表现为
 * 「点了没反应」。所以在应用外壳挂载时就建好并 load 起来。非容器环境什么都不做。
 */
export function warmUpRewardedAd() {
  ensureRewardedAd()
}

/**
 * 播放激励视频。
 *
 * 返回 true = 用户**完整看完**,可以发奖;false = 中途退出 / 加载失败 / 环境不支持 / 重入。
 * 永不 reject —— 调用方只判真假,不必写 try/catch,也不会把广告失败传染给玩法。
 */
export function showRewardedVideo(): Promise<boolean> {
  const ad = ensureRewardedAd()
  if (!ad) return Promise.resolve(false)
  if (settleReward) return Promise.resolve(false)

  return new Promise<boolean>((resolve) => {
    settleReward = resolve
    // show 失败(无填充/限流)不是终点:按平台建议手动 load 一次再试,仍失败才判否
    const tryShow = () => {
      let shown: unknown
      try {
        shown = ad.show()
      } catch {
        settleRewardOnce(false)
        return
      }
      Promise.resolve(shown).catch(() => {
        let loaded: unknown
        try {
          loaded = ad.load?.()
        } catch {
          settleRewardOnce(false)
          return
        }
        Promise.resolve(loaded)
          .then(() => {
            try {
              Promise.resolve(ad.show()).catch(() => settleRewardOnce(false))
            } catch {
              settleRewardOnce(false)
            }
          })
          .catch(() => settleRewardOnce(false))
      })
    }
    tryShow()
  })
}

/** 上次发起插屏的时间戳,用于限频 */
let lastInterstitialAt = 0

/**
 * 展示插屏广告。两个调用点:**开屏**(冷启动,视觉开屏动画走完即弹)
 * 与**历练结算**后的自然间隙。
 *
 * 返回是否真的**发起**了展示 —— 被两条闸门拦下就返回 false:
 *   ① 环境不支持 / 广告位未配置;② 距上次不足 2 分钟。
 * 失败一律静默:插屏是「顺带多赚一点」,不该让任何异常冒到玩法里。
 * 两个调用点共用这一道 2 分钟闸门 —— 开屏弹过,紧接着的历练结算就不会再弹。
 */
export function showInterstitial(): boolean {
  const h = tapHost()
  if (!h?.createInterstitialAd || !AD_UNITS.interstitial) return false

  const now = Date.now()
  if (now - lastInterstitialAt < INTERSTITIAL_MIN_MS) return false
  lastInterstitialAt = now

  try {
    const ad = h.createInterstitialAd({ adUnitId: AD_UNITS.interstitial })
    if (!ad) return false
    ad.onError?.(() => {
      /* 无填充/限流是常态,静默 */
    })
    Promise.resolve(ad.show()).catch(() => {
      /* 同上 */
    })
    return true
  } catch {
    return false
  }
}

let banner: BannerAd | null = null

/**
 * 显示底部 Banner。
 *
 * bottomOffsetPx 传「底部标签栏的实际高度」(含安全区),Banner 会被钉在标签栏**上方** ——
 * 审核规范要求它位于边缘且不遮挡操作按钮,标签栏正是那一排按钮,不能压。
 *
 * 返回是否真的创建并发起了展示。
 */
export function showBanner(bottomOffsetPx = FALLBACK_NAV_HEIGHT): boolean {
  const h = tapHost()
  if (!h?.createBannerAd || !AD_UNITS.banner) return false
  if (banner) return true // 已有一实例:平台一个就够了,重复创建只会漏监听器

  const info = h.getSystemInfoSync?.()
  const vp = viewport()
  const screenW = info?.screenWidth ?? vp.w
  const screenH = info?.screenHeight ?? vp.h
  const nav = bottomOffsetPx > 0 ? bottomOffsetPx : FALLBACK_NAV_HEIGHT
  // 与应用外壳同宽(style.css 里 .app-shell 已铺满视口),故横幅也取满屏宽
  const width = Math.max(1, Math.round(screenW))
  const bottom = () => screenH - nav - BANNER_HEIGHT

  try {
    const ad = h.createBannerAd({
      adUnitId: AD_UNITS.banner,
      style: { left: Math.max(0, (screenW - width) / 2), top: bottom(), width }
    })
    if (!ad) return false
    banner = ad
    ad.onError?.(() => {
      /* 无填充:静默,页面照常 */
    })
    ad.onResize?.((size) => {
      // 平台会按素材比例缩放,真实高度未必等于我们要的 50 —— 拿到后重钉一次底边,
      // 否则太高会压住标签栏、太矮会露出缝。(在回调里改 style 是官方示例的做法。)
      try {
        if (banner?.style) banner.style.top = screenH - nav - (size?.height || BANNER_HEIGHT)
      } catch {
        /* style 只读:保持平台默认位置 */
      }
    })
    Promise.resolve(ad.show()).catch(() => {
      /* 同上 */
    })
    return true
  } catch {
    return false
  }
}

/** 隐藏(如离开游戏外壳),保留实例 —— 再回来直接 show 即可 */
export function hideBanner() {
  try {
    banner?.hide()
  } catch {
    /* 实例已失效:忽略 */
  }
}

/** 销毁并置空。组件卸载时用它,免得监听器泄漏 */
export function destroyBanner() {
  try {
    banner?.destroy()
  } catch {
    /* 同上 */
  }
  banner = null
}
