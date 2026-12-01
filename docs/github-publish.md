# 开源发布清单

这份清单假设仓库已经在本机 `main` 分支上，且没有远程。命令都在仓库根目录执行。

## 0. 发布前最后一次自检

```bash
npm ci
npm run check          # 类型 + 3442 项测试
npm run build:h5       # 产出 归墟纪/index.html（单文件，约 7.5 MB）
```

打开 `归墟纪/index.html`，确认能进标题页、能建号、能进「荒驿灯火」。
`npm run build` 的 `dist/` 是网页版（外链 assets），与单文件版**不是一回事**，别弄混。

## 1. 设定提交身份并提交

仓库如果没有配置 `user.name` / `user.email`，先设（换成你自己的）：

```bash
git config user.name "Your Name"
git config user.email "you@example.com"

git add -A
git commit -m "chore: 开源发布 v0.1.0（README / 许可 / CI / 截图）"
git log --oneline -1
```

`.gitignore` 已排除 `node_modules/`、`dist/`、`dist-h5/`、`归墟纪/`、`*.zip`、日志与 `docs/screenshots/raw/`；`PokeIdle-main.zip`（592 MB）不会进仓库。

## 2. 在 GitHub 建仓库并推送

网页建仓更快：New repository → 名称建议 `guixu-ji` 或 `gui-xu-ji` → **Public** → 不要勾 README / .gitignore / license（本地已有）→ Create。

```bash
git remote add origin https://github.com/<your-name>/<repo>.git
git branch -M main
git push -u origin main
```

用 SSH 就把地址换成 `git@github.com:<your-name>/<repo>.git`。

> 用账号密码推送已经不被支持，需要 Personal Access Token（Classic，`repo` 权限）或 SSH key。

## 3. 仓库门面设置（About 区）

| 项 | 建议值 |
| --- | --- |
| Description | 山海经水墨风的 Vue 3 修仙放置 RPG：无头内核 + 数据驱动 + 可离线单文件 |
| Website | Pages 地址（第 5 步产出）或现有 CloudBase 试玩地址 |
| Topics | `vue3` `typescript` `vite` `idle-game` `rpg` `game-dev` `pinia` `vitest` `h5-game` `chinese-mythology` `shanhaijing` |
| Social preview | 上传 `docs/screenshots/hero.jpg`（Settings → General → Social preview） |
| Features | Issues 开、Discussions 开（可选）、Wiki 关、Projects 关 |

Topics 会直接影响被搜到的概率，值得一次填满十来个。

## 4. 标签与首次 Release

Issues → Labels 里补 `bug` / `enhancement` / `documentation` / `good first issue`。
模板已经放在 `.github/ISSUE_TEMPLATE/`，`bug` 与 `enhancement` 两个 label 需要存在，否则建 Issue 时会丢标签。

Releases → Draft a new release：

- Tag: `v0.1.0`
- Title: `归墟纪 v0.1.0 · 开源首发`
- 附件：`归墟纪-taptap-h5.zip`（约 7.8 MB，可直接投 TapTap 小游戏）
- 正文：三条要点 + 六张截图（直接把 `docs/screenshots/*.jpg` 拖进去）

## 5. GitHub Pages 在线试玩

`.github/workflows/pages.yml` 会在 `main` 每次推送时构建 `dist-h5` 并部署。

Settings → Pages → Build and deployment → Source 选 **GitHub Actions**（不要选 Deploy from a branch）。
第一次跑完，地址形如 `https://<your-name>.github.io/<repo>/`。
`vite.config.ts` 的 `base` 是 `'./'`，放在仓库子路径下也能正确加载资源。

## 6. 推送后确认

- 仓库首页：hero、徽章、六图两列、GIF 都出得来；mermaid 图能渲染（需要 Public 或对匿名可见）。
- Actions 两个 workflow 都绿：`CI`（check + build）与 `Pages`（部署）。
- 点开 Pages 地址，手机竖屏能玩；单文件包与网页版行为一致。

## 7. 之后每次发版

```bash
npm run check
npm run build:h5
git add -A
git commit -m "feat: …"
git tag v0.1.1
git push origin main --tags
```

再到 Releases 里把 `归墟纪-taptap-h5.zip` 传上去。产物体积随内容增长，接近 100 MB 时就要考虑拆分资源或改 CDN 了。
