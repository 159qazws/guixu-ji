<div align="center">

<img src="docs/screenshots/hero.jpg" alt="归墟纪 · 一念归墟，一念开天" width="100%" />

<h1>归墟纪 · Guixu Ji</h1>

<p><b>一念归墟，一念开天。</b><br/>
一款可以在浏览器里离线游玩的文字修仙放置游戏：纯前端、纯函数内核、全部内容数据驱动。</p>

<p>
<a href="https://github.com/159qazws/guixu-ji/actions/workflows/ci.yml"><img src="https://github.com/159qazws/guixu-ji/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
<a href="https://159qazws.github.io/guixu-ji/"><img src="https://img.shields.io/badge/Pages-live-2f855a?style=flat-square" alt="GitHub Pages" /></a>
<img src="https://img.shields.io/badge/license-MIT-e8b04b?style=flat-square" alt="License MIT" />
<img src="https://img.shields.io/badge/Vue-3.5-42b883?style=flat-square&logo=vue.js&logoColor=white" alt="Vue 3" />
<img src="https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
<img src="https://img.shields.io/badge/Vite-6-646cff?style=flat-square&logo=vite&logoColor=white" alt="Vite 6" />
<img src="https://img.shields.io/badge/tests-3442%20passed-2f855a?style=flat-square" alt="3442 tests passed" />
<img src="https://img.shields.io/badge/single--file-7.5%20MB-4a5568?style=flat-square" alt="single file 7.5 MB" />
</p>

<p>
<a href="https://159qazws.github.io/guixu-ji/"><b>在线试玩（GitHub Pages）</b></a>
·
<a href="https://qd13-d3gwliybs538d7c1e-1311776961.tcloudbaseapp.com/"><b>腾讯云镜像</b></a>
·
<a href="#快速开始">本地跑起来</a>
·

·
<a href="server/README.md">服务端</a>
·
<a href="CONTRIBUTING.md">参与贡献</a>
</p>

</div>

---

## 这是什么

**归墟纪** 是把「放置修仙」那套骨架重新实现一遍的独立项目：两界十二境、天劫突破、无头回合战斗、派遣式历练、离线结算、轮回转世、洞府经营、坊市交易，以及一整片可以走格子的「诸域」地图。

它有三个刻意保留的取向：

- **逻辑无头** —— 战斗、突破、离线结算、掉落在 `src/core/` 里是纯函数，UI 只读快照、只播日志，因此 3442 条测试可以毫秒级钉住数值行为。
- **数据驱动** —— 境界、区域、敌人、功法、词条、际遇、丹药、建筑、剧情全部是 `src/data/` 的表；加内容不改引擎。
- **可离线** —— 默认单机，进度只存本机，打开这一拍零网络请求；联网只用于「上传云存档」与「仙友聊天」两条通道。

## 看一眼

<table>
<tr>
<td width="50%"><img src="docs/screenshots/01-cultivation.jpg" alt="修炼主页" width="100%" /></td>
<td width="50%"><img src="docs/screenshots/02-character.jpg" alt="人物与灵根" width="100%" /></td>
</tr>
<tr>
<td align="center"><sub>修炼主页 · 境界、战力、寿元与今日可做</sub></td>
<td align="center"><sub>人物页 · 灵根五行、道体四维、逐项可溯源</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/03-adventure.jpg" alt="诸域剧情章节" width="100%" /></td>
<td width="50%"><img src="docs/screenshots/04-lamp-entry.jpg" alt="荒驿灯火入口" width="100%" /></td>
</tr>
<tr>
<td align="center"><sub>诸域 · 剧情章节、秘境、挂机地、塔与 BOSS</sub></td>
<td align="center"><sub>荒驿灯火 · 四夜灯录的入口与进度提示</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/05-pixel-rain.jpg" alt="雨夜听漏" width="100%" /></td>
<td width="50%"><img src="docs/screenshots/06-lamp-record.jpg" alt="灯录" width="100%" /></td>
</tr>
<tr>
<td align="center"><sub>第四梦「雨夜听漏」· 走格子、积水、第二阵</sub></td>
<td align="center"><sub>灯录 · 只记梦，不取物；点亮三盏，只差雨灯</sub></td>
</tr>
</table>

## 玩法循环

```mermaid
flowchart LR
  A[打坐修炼] --> B[积累修为 / 灵石]
  B --> C[突破小境界]
  C --> D[渡天劫 · 大境界]
  D -->|成| E[解锁新区域 / 新功法]
  D -->|败| F[受伤 · 道行折损]
  E --> G[诸域走格子 · 历练]
  G --> H[回合战斗回放]
  H --> I[装备 / 词条 / 丹药 / 古宝]
  I --> A
  A -.离线.-> J[离线结算归来]
  J --> A
  D --> K[轮回转世]
  K -->|带走认知 / 道果 / 天赋| A
```

## 机制纪律

这些是项目里最难改、也最值得开源的部分：

- **一条曲线管三张嘴** —— 玩家、装备、敌人共享同一 `powerScale(tier)`；想加强度轴先改曲线，不许在业务代码里藏倍率。
- **一把经验尺** —— 丹药、事件、战斗奖励全部经 `expFromSecs` 结算，一颗丹药不许跳境。
- **预览即结算** —— 渡劫成功率静态预估与真实突破走同一个 `traceTribulation`，同面板同 seed 逐波一致。
- **离线 = 在线函数跑更久** —— `settleOffline` 复用 `produce` / `cultPerSec` / `sampleWinRate`，寿元按真实时间流逝，在途会话不被丢弃。
- **大关皆劫** —— 每个大境界突破必渡一波天劫，劫型由境界固定导出，没有「免劫」捷径。
- **转世只带走认知** —— 道果与天赋随魂走，灵石、装备、功法、洞府、地图进度随皮囊散去。
- **面板可溯源** —— `finalStats` 是唯一真值，`breakdown` 让每个数字都能回答「从哪来」。

## 与同类作品的边界

| 维度 | 同类文字修仙放置作品 | 本项目 |
| --- | --- | --- |
| 界域 | 四界 21 境 | 两界 12 境（骨架完整，加界只是添表） |
| 战斗 | 法宝 / 器魂 / 组合技 / 流派 | 无头回合链：闪避 / 暴击 / 护盾 / 吸血 / 反震 / 连击 / 震慑 / 首领阶段 |
| 终局 | 道途 / 天界远征 / 天道熔炉 | 未复刻，列在路线图 |
| 星命卦象 / 道侣师承 | 有 | 未复刻（风味系统，不碰效率链） |
| 数值 | 官方调平衡后的曲线 | 同形状的自调曲线，全部可测可回溯 |

复刻的边界是「核心可玩循环 + 让它可信的数值与状态机纪律」，不是 1:1 搬运内容。

## 荒驿灯火：一个纯表现层的像素小样

在「诸域」的荒驿地标里，藏着一块和主线数值完全解耦的像素叙事：三件物、一盏灯、四场梦（渡口灯 / 雪灯 / 风雪灯 / 雨灯）。它不发奖励、不扣体力、不写任何玩法字段，只把「灯录」记在 `settings.lampSeen`。

这块小样也是本项目工程质量的一次集中展示：

| 细节 | 做法 |
| --- | --- |
| 雨夜氛围 | 雨丝、积水打湿灯油、站上干处烘干、手里没油再踩水触发「第二阵」 |
| 雨声 | WebAudio 现场合成 3 秒粉噪声循环，highpass 420 / lowpass 5200，**零音频文件** |
| 灯火三声 | 拾取 / 烘干 / 点灯各一枚短音（最长 0.46s、峰值 ≤0.28），一次动作只响一下 |
| 灯录 | 封页、题记、四盏旧事、进度副标题、重开复位；320×568 一屏放满 |
| 交互 | 首屏不滚、入口「还差哪一夜」提示、未点亮时挂「新」角标 |
| 验收 | 生产包 + `file://` 离线双跑，截图与 JSON 落在 `docs/qa/visual/` |

<p align="center">
  <img src="docs/screenshots/07-lamp-walk.gif" alt="雨夜听漏：点格移动，脚下积水会打湿灯油" width="260" />
  <br />
  <sub>雨夜听漏：点格移动，踩进积水会打湿灯油，走干处会被夜风吹干（实机录屏，无声）</sub>
</p>

## 技术架构

```mermaid
flowchart TB
  subgraph UI[表现层 Vue 3]
    V[views 七个一级 tab] --> C[components 战斗回放 / 突破 / 际遇 / 灯录]
    C --> S[stores Pinia 持久化]
  end
  subgraph CORE[纯函数内核 src/core]
    F[formulas 曲线] --> SC[statsCalc]
    SC --> CB[combat 无头回合]
    CB --> TB[tribulation 天劫]
    TB --> OF[offline 离线结算]
    OF --> RE[reincarnation 转世]
  end
  D[(src/data 内容表)] --> CORE
  S -->|快照| UI
  CORE -->|结果 + 日志| S
```

- **前端**：Vue 3 + Vite 6 + TypeScript + Pinia（持久化）+ Tailwind，hash 路由，天然适配静态托管与单文件包。
- **内核**：`src/core/` 全部纯函数，无 DOM、无 store 依赖，输入快照输出结果与战斗日志。
- **服务端（可选）**：`server/` 一份业务语义，本地 Node 与 CloudBase 云函数两种形态；默认单机模式下不参与。
- **运营后台（可选）**：仓库根 `admin/index.html`，零依赖静态页，不进游戏包。

## 快速开始

需要 Node.js 20 及以上。

```bash
npm install
npm run dev        # 开发服务器
npm run check      # 类型检查 + 全量 3442 项测试
npm run build      # 常规产物 → dist/
npm run build:h5   # 单文件产物 → dist-h5/ + 归墟纪/index.html
npm run build:all  # 两种产物都出
```

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 本地开发（0.0.0.0，便于手机同网调试） |
| `npm run check` | `vue-tsc -b` + `vitest run`，提交前必过 |
| `npm run build` | 常规多文件产物，图片走原图 |
| `npm run build:h5` | 单文件 H5，图片内联并压成 WebP |
| `npm run build:server` | 打包 CloudBase 云函数 |
| `npm run server` | 本地起后端（可选） |

### 两个产物，别弄混

`build` 出 `dist/`（常规多文件），`build:h5` 出 `dist-h5/` 并额外写出一份**单文件** `归墟纪/index.html`。

单文件包当前约 **7.5 MB**，其中约四分之三是内联图片：`scripts/single-file.mjs` 会把图重压为 WebP 960/q46，于是「一个 HTML 就是整个游戏」，可以直接丢进 TapTap、网盘或任何静态托管。

> `vite preview` 服务的是 `dist/`：只跑 `build:h5` 时浏览器看到的仍是上一次 `build` 的旧包；要验证改动请用 `build:all`，且每次重建后重启 preview。

## 目录

```
src/
  core/      引擎与系统:formulas · statsCalc · combat · tribulation · breakthrough
             equipGen · eventEngine · loot · exploration · offline · engine · reincarnation
  data/      内容表:境界/区域/敌人/装备/词条/功法/丹药/际遇/建筑/剧情/灯录
  stores/    Pinia 分片:player · resources · cultivation · inventory · dongfu · adventure · game · ui · settings
  views/     修炼 · 历练 · 背包 · 洞府 · 门派 · 坊市 · 人物 · 设置
  components/战斗回放 · 离线归来 · 突破 · 死亡转世 · 际遇弹窗 · 荒驿灯火 · 灯录
  assets/    原创美术（AI 辅助生成后人工收编为 WebP）
docs/
  qa/visual/ 每个版本的验收截图与 JSON（生产 + 离线双跑）
  content/   内容志：每次更新的「玩家看到什么」
  pixel-rpg-taskbook-2026-11-30.md  荒驿灯火的任务书
server/      可选后端（Node / CloudBase）
admin/       可选运营后台（静态页）
scripts/     单文件打包、TapTap 打包、桥接构建
```

## 质量标准

- **3442 项测试 / 293 个测试文件**，覆盖内核、stores、渲染与「源码扫描守卫」（定义了就必须有人调）。
- **数据完整性守卫**：`dataIntegrity.spec.ts` 拦住悬空 id、越界数值、重复键。
- **视觉验收**：每个版本在生产包与 `file://` 离线包各跑一遍，截图和数据留在 `docs/qa/visual/`。
- **声学纪律**：开关关着时不创建任何 audio 上下文；所有合成音峰值 ≤0.4、全长 ≤0.6s、进出走包络防爆音。

## 单机、云存档与后台

默认**单机**：打开即玩，进度只存本机。联网只开两条通道，口径集中在 `src/core/netPolicy.ts`：

- **上传云存档** —— 设置页手动上传，云端仅作备份，**永不回写本机**；
- **仙友聊天** —— 世界频道 / 好友 / 私聊 / 赠礼，打开弹窗时才拉数据。

不登录也能完整单机游玩。心跳、后台自动上云、服务端裁定、排行榜、赛季快照、世界 BOSS 在单机模式下一律停用。要恢复「服务端唯一真源」的在线链路，构建时设 `VITE_GAME_MODE=online`。

## 参与贡献

欢迎 Issue 与 PR。开始之前请读 [CONTRIBUTING.md](CONTRIBUTING.md)，其中写了：

- 改动必须过 `npm run check`；
- 新增玩法数据要配 `dataIntegrity` 与至少一条行为测试；
- 数值改动要说明「改的是曲线还是业务倍率」；
- 提交信息用 `feat:` / `fix:` / `docs:` / `test:` / `chore:` 前缀。

适合新手的入口：`docs/qa/visual/` 里的已知取舍、`good first issue` 标签、文案与错别字、移动端适配细节。要把这份仓库推上 GitHub（建仓、Topics、Pages、首发 Release），照 [docs/github-publish.md](docs/github-publish.md) 的七步走。

## 路线图

- **已完成**：荒驿灯火四夜（渡口灯 / 雪灯 / 风雪灯 / 雨灯）与「灯下旧事」灯录
- **近期**：更多独立短梦；底噪独立开关；移动端安全区与短屏适配
- **中期**：终局内容（道途 / 远征）；装备流派与器魂
- **长期**：社区可编辑的剧情与地图工坊

## 许可与声明

- **代码**：MIT，见 [LICENSE](LICENSE)。
- **美术与文案**：随仓库提供以便运行与展示；单独商用或再分发需获得作者许可。

<div align="center"><sub>归墟之上，仍有一盏灯。</sub></div>
