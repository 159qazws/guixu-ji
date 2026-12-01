import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Godot Web 导出收口:把核心桥塞进导出目录,并保证它在引擎主脚本之前加载。
 *
 * 顺序是硬要求:Godot 首帧就会走 CoreBridge._ready() 取 `GuixuBridge`,
 * 桥还没执行就等于「接口不存在」,界面会停在占位文字上。
 *
 * 缓存:注入的 `<script>` 带上 bundle 内容哈希(`?v=xxxx`)。
 * 不加哈希时,浏览器可能继续用上一次导出的旧桥(表现:Godot 侧调用
 * `screenJson` 之类的**新方法时报 not a function**,而 index.pck 已是新的),
 * 排查成本极高 —— Phase 2 实测踩过一次,固定在这里。
 *
 * Phase 7 追加两件事(都是为了压冷启动,不改任何数值/逻辑):
 *  1. 启动骨架(`#gx-boot`):内联样式 + 内联节点,在 1.15MB 桥与 280KB 引擎脚本
 *     解析之前就上屏,遮住「黑屏等 wasm 编译」的那一秒;由 Godot 首帧回敲
 *     `GuixuShell.firstFrame()` 收起,超时/引擎报错也收起,绝不挡住失败提示。
 *  2. Service Worker(`guixu-sw.js`):二访直接吃缓存,并让浏览器复用 V8 的
 *     wasm code cache(编译结果按 URL 缓存)。缓存名带本次构建哈希,换版本即换桶。
 *
 * 用法:
 *   node scripts/pack-godot-web.mjs [导出目录]
 * 默认导出目录 godot/build/web(Godot 编辑器里 Export → Web 的输出位置)。
 */

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const exportDir = resolve(root, process.argv[2] ?? join('godot', 'build', 'web'))
const bundle = join(root, 'godot', 'web', 'core.bundle.js')

function die(msg) {
  console.error(`[godot-web] ${msg}`)
  process.exit(1)
}

if (!existsSync(bundle)) {
  die(`缺少 ${bundle}\n先执行:npm run build:bridge`)
}
if (!existsSync(join(exportDir, 'index.html'))) {
  die(`导出目录里没有 index.html:${exportDir}\n先在 Godot 编辑器里完成一次 Web 导出`)
}

const bundleBytes = readFileSync(bundle)
const bundleHash = createHash('sha1').update(bundleBytes).digest('hex').slice(0, 10)
const TAG = `<script src="core.bundle.js?v=${bundleHash}"></script>`
const TAG_RE = /<script\s+src="core\.bundle\.js(?:\?v=[0-9a-z]+)?"><\/script>/i

/* ---------------------------------------------------------------- 启动骨架 */

const BOOT_STYLE = `<style id="gx-boot-style">
#gx-boot{position:fixed;inset:0;z-index:9;display:flex;flex-direction:column;align-items:center;justify-content:center;
gap:0;background:radial-gradient(ellipse 120% 60% at 50% 108%,rgba(90,130,160,.22),transparent 70%),#04060b;
color:#e7ecf5;font-family:'Noto Serif SC','Songti SC',serif;-webkit-user-select:none;user-select:none}
#gx-boot.gx-boot-out{opacity:0;pointer-events:none;transition:opacity .3s ease-out}
#gx-boot h1{margin:0;font-size:clamp(26px,5.6vw,44px);font-weight:400;letter-spacing:.34em;text-indent:.34em}
#gx-boot p{margin:.85em 0 0;font-size:clamp(10px,2.2vw,13px);letter-spacing:.3em;text-indent:.3em;color:rgba(231,236,245,.6)}
#gx-boot i{display:block;margin-top:1.9em;width:min(38vw,180px);height:1px;background:rgba(231,236,245,.16);overflow:hidden}
#gx-boot i b{display:block;width:38%;height:100%;background:rgba(206,230,250,.85);animation:gx-boot-run 1.15s ease-in-out infinite}
@keyframes gx-boot-run{0%{transform:translateX(-100%)}100%{transform:translateX(360%)}}
@media (prefers-reduced-motion:reduce){#gx-boot i b{animation:none;width:100%;opacity:.5}}
</style>`

const BOOT_HTML = `<div id="gx-boot" role="status" aria-live="polite">
	<h1>归墟纪</h1>
	<p>诸水皆归 · 一念开天</p>
	<i aria-hidden="true"><b></b></i>
</div>`

const BOOT_JS = `<script id="gx-boot-js">
(function () {
	var gone = false;
	function bootEl() { return document.getElementById('gx-boot'); }
	// Godot 第 3 帧回敲这里(见 CoreBridge.shell_first_frame)
	function hideBoot() {
		if (gone) { return; }
		var b = bootEl();
		if (!b) { return; }
		gone = true;
		b.className = 'gx-boot-out';
		setTimeout(function () { if (b.parentNode) { b.parentNode.removeChild(b); } }, 320);
	}
	window.GuixuShell = { firstFrame: hideBoot, hide: hideBoot };
	// 兜底:桥没接上/引擎起不来时也必须让位,否则会盖住 Godot 自己的失败提示
	setTimeout(hideBoot, 15000);
	document.addEventListener('DOMContentLoaded', function () {
		var notice = document.getElementById('status-notice');
		if (notice && 'MutationObserver' in window) {
			new MutationObserver(function () {
				if (notice.style.display === 'block' && (notice.textContent || '').trim()) { hideBoot(); }
			}).observe(notice, { attributes: true, attributeFilter: ['style'] });
		}
		if ('serviceWorker' in navigator && location.protocol !== 'file:') {
			navigator.serviceWorker.register('guixu-sw.js', { updateViaCache: 'none' }).catch(function (e) {
				console.warn('[guixu] service worker 未注册(不影响启动)', e);
			});
		}
	});
})();
</script>`

/* ------------------------------------------------------------ Service Worker */

const ENGINE_ASSETS = ['index.js', 'index.wasm', 'index.pck', 'index.png', 'core.bundle.js']

function swSource(version) {
  return `/* 由 scripts/pack-godot-web.mjs 生成,勿手改。版本 = 本次导出的引擎产物哈希。 */
const VERSION = '${version}';
const CACHE = 'guixu-engine-' + VERSION;
const ASSETS = ${JSON.stringify(ENGINE_ASSETS)};

self.addEventListener('install', function () {
	self.skipWaiting();
});

self.addEventListener('activate', function (event) {
	event.waitUntil(caches.keys().then(function (keys) {
		return Promise.all(keys.filter(function (k) {
			return k.indexOf('guixu-engine-') === 0 && k !== CACHE;
		}).map(function (k) { return caches.delete(k); }));
	}).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (event) {
	const req = event.request;
	if (req.method !== 'GET') { return; }
	let url;
	try { url = new URL(req.url); } catch (e) { return; }
	if (url.origin !== self.location.origin) { return; }
	const name = url.pathname.split('/').pop() || '';
	// index.html 永远走网络:换包当天就能拿到新的入口,不会被旧缓存钉住
	if (ASSETS.indexOf(name) < 0) { return; }
	event.respondWith(caches.open(CACHE).then(function (cache) {
		return cache.match(req).then(function (hit) {
			if (hit) { return hit; }
			return fetch(req).then(function (res) {
				if (res && res.ok) { cache.put(req, res.clone()); }
				return res;
			});
		});
	}));
});
`
}

/* ------------------------------------------------------------------ 注入 */

const htmlPath = join(exportDir, 'index.html')
let html = readFileSync(htmlPath, 'utf8')

// 1) 桥脚本(必须在引擎主脚本之前)
if (TAG_RE.test(html)) {
  // 重新导出后 index.html 会回到无桥状态;重复执行本脚本则只更新哈希
  html = html.replace(TAG_RE, TAG)
} else {
  // Godot 4 的 web 导出主脚本形如 <script src="index.js"></script>;
  // 找不到就退到 </body> 前 —— 早于引擎脚本执行即可。
  const anchor = /<script\s+src="index\.js"><\/script>/i
  if (anchor.test(html)) {
    html = html.replace(anchor, `${TAG}\n$&`)
  } else if (html.includes('</body>')) {
    html = html.replace('</body>', `${TAG}\n</body>`)
  } else {
    die('index.html 里找不到可插入的位置')
  }
}

// 2) 启动骨架:样式与脚本都进 head(骨架必须早于 1.15MB 的桥与引擎脚本先跑起来),
//    节点紧跟 <body> —— 纯 HTML + 内联样式,不需要等任何 JS 就能画出来。
if (!html.includes('id="gx-boot-style"')) {
  if (/<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `${BOOT_STYLE}\n${BOOT_JS}\n</head>`)
  } else {
    die('index.html 里找不到 </head>,无法注入启动骨架')
  }
}
if (!html.includes('id="gx-boot"')) {
  const bodyOpen = /<body[^>]*>/i
  if (!bodyOpen.test(html)) {
    die('index.html 里找不到 <body>,无法注入启动骨架')
  }
  html = html.replace(bodyOpen, (m) => `${m}\n${BOOT_HTML}`)
}

writeFileSync(htmlPath, html)

// 3) Service Worker:缓存名带本次构建哈希(桥先落盘,再参与哈希)
copyFileSync(bundle, join(exportDir, 'core.bundle.js'))

const engineParts = ENGINE_ASSETS.filter((f) => existsSync(join(exportDir, f)))
const h = createHash('sha1')
for (const f of engineParts) {
  const p = join(exportDir, f)
  h.update(f)
  h.update(String(statSync(p).size))
  h.update(readFileSync(p))
}
for (const f of ['index.html']) {
  h.update(readFileSync(join(exportDir, f)))
}
const buildVersion = h.digest('hex').slice(0, 10)
writeFileSync(join(exportDir, 'guixu-sw.js'), swSource(buildVersion), 'utf8')

console.log(`[godot-web] 已注入核心桥 v=${bundleHash}、启动骨架、SW v=${buildVersion}:${htmlPath}`)
console.log(`[godot-web] 产物就绪:${exportDir}`)
