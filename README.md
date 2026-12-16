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
- `data/` · `skills.js` 站点数据与 `docs/`、`guides/`、`src/` 原始抓取内容
- `assets/`、`examples/` · 案例成图与可播放示例
- `scripts/build.mjs`、`scripts/fetch-docs.mjs` · 数据构建与原文抓取脚本

## 文档

- [设计类Skills全景清单.md](设计类Skills全景清单.md)
- [设计审美技能图谱-设计方案.md](设计审美技能图谱-设计方案.md)
- [续接实现指南-设计审美技能图谱.md](续接实现指南-设计审美技能图谱.md)

数据来自 [skills.sh](https://skills.sh/)，快照 2026-12-08。
