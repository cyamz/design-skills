# design-skills · 设计审美技能图谱

把设计类 Agent Skills 按审美维度分成 11 组，每个技能一页完整介绍：它是什么、`SKILL.md` 原文怎么说、按它真实执行一次的产出长什么样。

## 打开

零构建静态页，直接打开 `index.html`，或用任意静态服务器托管仓库根目录：

```bash
npx serve .
```

## 目录

- `index.html` · 入口页
- `app/` · 路由、渲染、搜索、交互脚本
- `styles/` · tokens / base / components / views 四层样式
- `data/` · `skills.js` 站点数据、`paintskills-manifest.json` 说明书清单，与 `docs/`、`guides/`、`src/` 原始抓取内容
- `skills/` · 30 个技能的交互说明书页（PaintSkills 引擎的编译产物，每个技能一个目录：`index.html` 与 `assets/`）
- `assets/`、`examples/` · 案例成图与可播放示例
- `scripts/build.mjs`、`scripts/fetch-docs.mjs` · 数据构建与原文抓取脚本
- `scripts/paint-check.mjs`、`scripts/paint-cdp-lib.mjs` · 说明书嵌入的路由检查（真实点击，按 `file://` 打开站点）

## 文档

- [设计类Skills全景清单.md](设计类Skills全景清单.md)
- [设计审美技能图谱-设计方案.md](设计审美技能图谱-设计方案.md)
- [续接实现指南-设计审美技能图谱.md](续接实现指南-设计审美技能图谱.md)

数据来自 [skills.sh](https://skills.sh/)，快照 2026-12-08。

## 交互说明书（PaintSkills）

41 个核心技能里有 30 个带「交互说明书」：在站内打开这样的技能时，详情页的位置直接嵌入说明书（同源 iframe），侧栏、搜索与地址都留在站内，不整页跳走。

- 站内地址形如 `#<group>/<id>[/<tab>]`，`<tab>` 可选：`overview` / `flow` / `rules` / `presets` / `case` / `disclosure`；同一个说明书里切页签只改地址，不重载页面。
- 说明书页加载后由 `app/paint-embed.js` 向站点回报内容高度，嵌入框随之伸缩；站点同时注入嵌入样式（收起说明书自己的顶栏）。
- 说明书页本身在 `skills/<id>/index.html`，单独打开也能用。哪些技能有说明书由 `data/paintskills-manifest.json` 决定：`scripts/build.mjs` 读它，给命中的技能注入 `paintPage`；清单里没有的技能仍用站内原来的详情页。
- 说明书页与清单由 PaintSkills 引擎的 `build-batch` 产出（引擎仓：[PaintSkills](https://github.com/cyamz/PaintSkills)）。改动路由或接入新技能后跑 `node scripts/paint-check.mjs`（11 项真实点击检查，需要本机 Chrome；截图默认写到系统临时目录）。
