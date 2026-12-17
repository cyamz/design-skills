// T4.2 六项真实点击检查：design 站接入 PaintSkills 独立页后的混合渐进路由。
// 用本机 Chrome 无头 + DevTools 协议做真实输入（驱动在 scripts/paint-cdp-lib.mjs，零依赖）。
// 用法：node scripts/paint-check.mjs [截图输出目录]
//   截图默认存到 E:/my/paintskills-upgrade-plan/.sdd/staging/t4.2-shots/
// 全部通过退出码 0；任何一项失败退出码 1。
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch } from './paint-cdp-lib.mjs';

const SITE = resolve(import.meta.dirname, '..');
const SHOTS = process.argv[2] || 'E:/my/paintskills-upgrade-plan/.sdd/staging/t4.2-shots';
mkdirSync(SHOTS, { recursive: true });

const results = [];
const report = (n, name, ok, detail) => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} [${n}/6] ${name}${detail ? ` — ${detail}` : ''}`);
};

const PAINT_HIGH_END = 'skills/leonxlnx-taste-skill-high-end-visual-design/index.html';
const PAINT_FRONTEND = 'skills/anthropics-skills-frontend-design/index.html';

const b = await launch({ width: 1280, height: 1600 });
// 站点 CSS 是 html { scroll-behavior: smooth }：scrollIntoView 会变成动画，驱动库按
// 「滚动前坐标」派发鼠标事件就会点偏。检查期间把它临时关掉（只影响这次检查的页面实例，
// 不改站点代码），保证下面的都是真实且命中的鼠标点击。
const noSmooth = () => b.ev("document.documentElement.style.scrollBehavior = 'auto'");
try {
  // ---- 1 首页打开无控制台异常；带 paintPage 的技能恰好 2 个，href 指向的文件都存在
  await b.open(join(SITE, 'index.html'));
  await noSmooth();
  const consoleIssues = b.issues();
  const paintSkills = await b.ev(`(() => {
    const out = [];
    for (const g of (window.ATLAS_DATA.groups || [])) for (const s of (g.skills || [])) if (s.paintPage) out.push({ id: s.id, href: s.paintPage.href });
    return out;
  })()`);
  const missingFiles = paintSkills.filter((p) => !existsSync(join(SITE, p.href)));
  report(
    1,
    '首页无控制台异常，paintPage 技能恰好 2 个且文件都在',
    consoleIssues.length === 0 && paintSkills.length === 2 && missingFiles.length === 0,
    `paintPage=${paintSkills.length} [${paintSkills.map((p) => p.id).join(', ')}]，缺文件=${missingFiles.length}，控制台异常=${consoleIssues.length}`
  );

  // 侧栏展开 taste 分组的公共步骤
  const expandTaste = async () => {
    const i = await b.ev(`[...document.querySelectorAll('#side .sg')].findIndex((li) => li.dataset.g === 'taste')`);
    await b.click('#side .sg-toggle', i);
  };

  // ---- 2 侧栏点 high-end-visual-design → 独立页；返回按钮文案与链接；点它回到 #taste
  await b.open(join(SITE, 'index.html'));
  await noSmooth();
  await expandTaste();
  const leIdx = await b.ev(`[...document.querySelectorAll('#side .sl')].findIndex((a) => (a.getAttribute('href') || '').includes('leonxlnx-taste-skill-high-end-visual-design'))`);
  await b.click('#side .sl', leIdx);
  await b.sleep(800);
  let url = await b.ev('location.href');
  const onPaintPage = new RegExp(`${PAINT_HIGH_END.replace(/\//g, '\\/')}$`).test(url);
  const backText = await b.ev(`(document.getElementById('homeBtn') || {}).textContent ? document.getElementById('homeBtn').textContent.trim() : ''`);
  const backHref = await b.ev(`document.getElementById('homeBtn') ? document.getElementById('homeBtn').getAttribute('href') : ''`);
  await b.click('#homeBtn');
  await b.sleep(900);
  await noSmooth();
  url = await b.ev('location.href');
  const backHome = /index\.html#taste$/.test(url);
  report(
    2,
    '侧栏进独立页、返回按钮「← 返回「品味与原则」」/ ../../index.html#taste、点它回到 #taste',
    onPaintPage && backText === '← 返回「品味与原则」' && backHref === '../../index.html#taste' && backHome,
    `落地=${onPaintPage}，按钮文案="${backText}"，href="${backHref}"，返回后=${backHome}`
  );

  // ---- 3 分组页 taste 的技能行有「交互说明书」与「直看实战 →」，点它落到独立页 #tab=case
  //（上一步已回到 index.html#taste）
  await b.sleep(400);
  const rowInfo = await b.ev(`(() => {
    const row = document.getElementById('leonxlnx-taste-skill-high-end-visual-design');
    if (!row) return null;
    const badge = Array.from(row.querySelectorAll('.badge')).some((x) => x.textContent.trim() === '交互说明书');
    const link = Array.from(row.querySelectorAll('.srow-paint a')).find((x) => x.textContent.trim() === '直看实战 →');
    return { badge, linkHref: link ? link.getAttribute('href') : null };
  })()`);
  await b.shot(join(SHOTS, 't42-group-taste.png'));
  const directIdx = await b.ev(`[...document.querySelectorAll('.srow-paint a')].findIndex((a) => a.textContent.trim() === '直看实战 →')`);
  await b.click('.srow-paint a', directIdx);
  await b.sleep(900);
  url = await b.ev('location.href');
  const onCaseTab = new RegExp(`${PAINT_HIGH_END.replace(/\//g, '\\/')}#tab=case$`).test(url);
  report(
    3,
    '分组页行上有「交互说明书」与「直看实战 →」，点它落到独立页 #tab=case',
    Boolean(rowInfo && rowInfo.badge && rowInfo.linkHref && onCaseTab),
    `徽标=${Boolean(rowInfo && rowInfo.badge)}，链接="${rowInfo && rowInfo.linkHref}"，落地=${onCaseTab}`
  );

  // ---- 4 搜索 frontend-design 回车 → 整页跳到独立页
  await b.open(join(SITE, 'index.html'));
  await noSmooth();
  await b.click('#q');
  await b.type('frontend-design');
  await b.sleep(500);
  const firstHref = await b.ev(`document.querySelector('#sr .sr-item') ? document.querySelector('#sr .sr-item').getAttribute('href') : ''`);
  await b.key('Enter');
  await b.sleep(900);
  url = await b.ev('location.href');
  const navFrontend = new RegExp(`${PAINT_FRONTEND.replace(/\//g, '\\/')}$`).test(url);
  report(
    4,
    '搜索 frontend-design 回车整页跳到独立页',
    firstHref === PAINT_FRONTEND && navFrontend,
    `第一条="${firstHref}"，落地=${navFrontend}`
  );

  // ---- 5 未接入的核心技能仍打开原内置详情页（#<group>/<id>）
  await b.open(join(SITE, 'index.html'));
  await noSmooth();
  await expandTaste();
  const uIdx = await b.ev(`[...document.querySelectorAll('#side .sl')].findIndex((a) => (a.getAttribute('href') || '').endsWith('#taste/uizze-sh-ui-taste'))`);
  await b.click('#side .sl', uIdx);
  await b.sleep(700);
  url = await b.ev('location.href');
  const builtin = /index\.html#taste\/uizze-sh-ui-taste$/.test(url);
  const detailRendered = await b.ev(`Boolean(document.querySelector('.skill-page'))`);
  report(5, '未接入的核心技能仍打开原内置详情页', builtin && detailRendered, `地址锚点=${builtin}，详情视图=${detailRendered}`);

  // ---- 6 独立页 #tab=case 的外置资源能加载（iframe 存在且高 > 200），并截图
  await b.open(join(SITE, PAINT_HIGH_END), '#tab=case');
  await b.sleep(3000);
  const frame = await b.ev(`(() => {
    const f = document.querySelector('iframe');
    if (!f) return null;
    const r = f.getBoundingClientRect();
    return { h: Math.round(r.height), w: Math.round(r.width), src: (f.getAttribute('src') || f.getAttribute('srcdoc') || '').slice(0, 80) };
  })()`);
  await b.shot(join(SHOTS, 't42-paint-case.png'));
  report(6, '独立页实战页签的外置 iframe 已加载（高 > 200）', Boolean(frame && frame.h > 200), `iframe=${JSON.stringify(frame)}；截图已存 ${SHOTS}`);

  // 全程顺带看一眼控制台（不作为判定项）
  const lateIssues = b.issues();
  if (lateIssues.length) console.log(`NOTE 全程控制台输出 ${lateIssues.length} 条：\n` + lateIssues.slice(0, 5).join('\n'));
} finally {
  await b.close();
}

const failed = results.filter((r) => !r).length;
console.log(`\n结果：${results.length - failed}/${results.length} 项通过`);
process.exit(failed ? 1 : 0);
