// design 站接入 PaintSkills 说明书的路由检查（真实点击）：有说明书的技能不再整页跳走，
// 而是在站内嵌入它的交互说明书（侧栏、搜索、地址都留在站内）。
// 用本机 Chrome 无头 + DevTools 协议做真实输入（驱动在 scripts/paint-cdp-lib.mjs，零依赖），
// 按 file:// 打开站点——即「双击本地 index.html」的使用方式，所以同时验证了离线打开。
// 用法：node scripts/paint-check.mjs [截图输出目录]
//   截图默认存到 E:/my/paintskills-upgrade-plan/.sdd/staging/t4.2-shots/
// 全部通过退出码 0；任何一项失败退出码 1。
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch } from './paint-cdp-lib.mjs';

const SITE = resolve(import.meta.dirname, '..');
const SHOTS = process.argv[2] || 'E:/my/paintskills-upgrade-plan/.sdd/staging/t4.2-shots';
mkdirSync(SHOTS, { recursive: true });
// 站点里已接入说明书的技能数：T4.2 的 2 个 + 已通过自动验收的 W5 技能；再接入技能时同步更新
// （W5 全部完成后是 30 = 2 + 28）
const EXPECTED_PAINT_PAGES = 30;

const results = [];
const report = (n, name, ok, detail) => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} [${n}/8] ${name}${detail ? ` — ${detail}` : ''}`);
};

const HEVD = 'leonxlnx-taste-skill-high-end-visual-design';
const FED = 'anthropics-skills-frontend-design';
// 当前嵌入的说明书（站点视图里的 iframe）
const frame = `document.querySelector('iframe[data-paint]')`;
const embeddedTab = (tab) => `(() => { const f = ${frame}; return f && f.contentDocument.querySelector('[data-tab="tab-${tab}"]') ? f.contentDocument.querySelector('[data-tab="tab-${tab}"]').getAttribute('aria-selected') : null; })()`;

const b = await launch({ width: 1280, height: 1600 });
// 站点 CSS 是 html { scroll-behavior: smooth }：scrollIntoView 会变成动画，驱动库按
// 「滚动前坐标」派发鼠标事件就会点偏。检查期间把它临时关掉（只影响这次检查的页面实例，
// 不改站点代码），保证下面的都是真实且命中的鼠标点击。
const noSmooth = () => b.ev("document.documentElement.style.scrollBehavior = 'auto'");
// 视图切换有 360ms 的入场动画：等它结束再量点击目标
const settle = async () => { await b.sleep(500); await noSmooth(); await b.sleep(150); };
try {
  // ---- 1 首页打开无控制台异常；带 paintPage 的技能恰好 EXPECTED_PAINT_PAGES 个，文件都在，链接都是站内锚点
  await b.open(join(SITE, 'index.html'));
  await settle();
  const consoleIssues = b.issues();
  const paintSkills = await b.ev(`(() => {
    const out = [];
    for (const g of (window.ATLAS_DATA.groups || [])) for (const s of (g.skills || [])) if (s.paintPage) out.push({ id: s.id, href: s.paintPage.href });
    return out;
  })()`);
  const missingFiles = paintSkills.filter((p) => !existsSync(join(SITE, p.href)));
  report(
    1,
    `首页无控制台异常，paintPage 技能恰好 ${EXPECTED_PAINT_PAGES} 个、文件都在`,
    consoleIssues.length === 0 && paintSkills.length === EXPECTED_PAINT_PAGES && missingFiles.length === 0,
    `paintPage=${paintSkills.length} [${paintSkills.map((p) => p.id).join(', ')}]，缺文件=${missingFiles.length}，控制台异常=${consoleIssues.length}`
  );

  // 侧栏展开 taste 分组的公共步骤
  const expandTaste = async () => {
    const i = await b.ev(`[...document.querySelectorAll('#side .sg')].findIndex((li) => li.dataset.g === 'taste')`);
    await b.click('#side .sg-toggle', i);
    await settle();
  };

  // ---- 2 侧栏点 high-end-visual-design：留在站内，说明书嵌入显示（不整页跳转）
  await b.open(join(SITE, 'index.html'));
  await settle();
  await expandTaste();
  const leIdx = await b.ev(`[...document.querySelectorAll('#side .sl')].findIndex((a) => (a.getAttribute('href') || '').endsWith('#taste/${HEVD}'))`);
  await b.click('#side .sl', leIdx);
  await b.sleep(3500);
  const s2 = await b.ev(`(() => ({
    hash: location.hash,
    embedded: Boolean(document.querySelector('iframe[data-paint="${HEVD}"]')),
    side: Boolean(document.getElementById('side')),
    active: (document.querySelector('#side .sl.active') || {}).getAttribute ? (document.querySelector('#side .sl.active') || {}).getAttribute('href') : null
  }))()`);
  report(
    2,
    '侧栏进说明书：留在站内（地址 #taste/<id>）、侧栏仍在、说明书嵌入显示',
    s2.hash === `#taste/${HEVD}` && s2.embedded && s2.side && s2.active === `#taste/${HEVD}`,
    `地址=${s2.hash}，嵌入=${s2.embedded}，侧栏=${s2.side}，高亮=${s2.active}`
  );
  await b.shot(join(SHOTS, 'paint-embedded-overview.png'));

  // ---- 3 嵌入的说明书：自己的顶栏收起、页签保留；嵌入框高度随页签变化
  await b.sleep(1200);
  const inner = await b.ev(`(() => { const d = ${frame}.contentDocument; const ht = d.querySelector('.header-top'); return { css: Boolean(d.getElementById('atlas-embed-css')), headerTop: ht ? getComputedStyle(ht).display : null, tabs: d.querySelectorAll('.main-tab:not([hidden])').length }; })()`);
  const h1 = await b.ev(`Math.round(${frame}.getBoundingClientRect().height)`);
  await b.ev(`${frame}.contentDocument.querySelector('[data-tab="tab-case"]').click()`);
  await b.sleep(2500);
  const h2 = await b.ev(`Math.round(${frame}.getBoundingClientRect().height)`);
  await b.ev(`${frame}.contentDocument.querySelector('[data-tab="tab-overview"]').click()`);
  await b.sleep(2000);
  const h3 = await b.ev(`Math.round(${frame}.getBoundingClientRect().height)`);
  report(
    3,
    '说明书自己的顶栏收起、页签保留；嵌入框高度随内容变化',
    inner.css && inner.headerTop === 'none' && inner.tabs >= 5 && h1 > 400 && h2 > 400 && h1 !== h2 && h1 === h3,
    `顶栏=${inner.headerTop}，页签=${inner.tabs}，高度 概览=${h1} 实战=${h2} 回概览=${h3}`
  );

  // ---- 4 分组页 taste 的技能行有「交互说明书」与「直看实战 →」；点它站内切到实战页签
  await b.ev("location.hash = '#taste'");
  await settle();
  const rowInfo = await b.ev(`(() => {
    const row = document.getElementById('${HEVD}');
    if (!row) return null;
    const badge = Array.from(row.querySelectorAll('.badge')).some((x) => x.textContent.trim() === '交互说明书');
    const link = Array.from(row.querySelectorAll('.srow-paint a')).find((x) => x.textContent.trim() === '直看实战 →');
    return { badge, linkHref: link ? link.getAttribute('href') : null, tab: link ? link.getAttribute('data-skill-tab') : null };
  })()`);
  await b.shot(join(SHOTS, 'paint-group-taste.png'));
  const directIdx = await b.ev(`[...document.querySelectorAll('.srow-paint a')].findIndex((a) => a.textContent.trim() === '直看实战 →' && a.closest('.srow') && a.closest('.srow').id === '${HEVD}')`);
  // 先确认目标确实在点击点上（入场动画或平滑滚动会让坐标偏到别的链接上）
  await b.ev(`(() => { const a = document.querySelectorAll('.srow-paint a')[${directIdx}]; a.scrollIntoView({ block: 'center', behavior: 'instant' }); })()`);
  await settle();
  await b.click('.srow-paint a', directIdx);
  await b.sleep(3500);
  const s4 = await b.ev(`({ hash: location.hash, tab: ${embeddedTab('case')} })`);
  report(
    4,
    '分组页行上有「交互说明书」与「直看实战 →」，点它留在站内并切到实战页签',
    Boolean(rowInfo && rowInfo.badge && rowInfo.linkHref === `#taste/${HEVD}` && rowInfo.tab === 'case') && s4.hash === `#taste/${HEVD}/case` && s4.tab === 'true',
    `徽标=${Boolean(rowInfo && rowInfo.badge)}，链接="${rowInfo && rowInfo.linkHref}"，地址=${s4.hash}，实战页签=${s4.tab}`
  );
  await b.shot(join(SHOTS, 'paint-embedded-case.png'));

  // ---- 5 面包屑上的页签链接（「概览」）切回概览，不重载页面
  await b.ev(`document.querySelector('[data-skill-tab="overview"]').click()`);
  await b.sleep(900);
  const ovTab = await b.ev(embeddedTab('overview'));
  const hash5 = await b.ev('location.hash');
  report(5, '面包屑上的「概览」切回概览页签', ovTab === 'true' && hash5 === `#taste/${HEVD}/overview`, `概览选中=${ovTab}，地址=${hash5}`);

  // ---- 6 搜索 frontend-design 回车：留在站内并嵌入它的说明书
  await b.open(join(SITE, 'index.html'));
  await settle();
  await b.click('#q');
  await b.type('frontend-design');
  await b.sleep(500);
  const firstHref = await b.ev(`document.querySelector('#sr .sr-item') ? document.querySelector('#sr .sr-item').getAttribute('href') : ''`);
  await b.key('Enter');
  await b.sleep(3000);
  const s6 = await b.ev(`({ hash: location.hash, embedded: Boolean(document.querySelector('iframe[data-paint="${FED}"]')) })`);
  report(
    6,
    '搜索 frontend-design 回车：留在站内并嵌入说明书',
    firstHref === `#web/${FED}` && s6.hash === `#web/${FED}` && s6.embedded,
    `第一条="${firstHref}"，地址=${s6.hash}，嵌入=${s6.embedded}`
  );

  // ---- 7 浏览器后退回到上一视图，说明书视图随之卸载
  await b.ev('history.back()');
  await b.sleep(1200);
  const s7 = await b.ev(`({ hash: location.hash, home: Boolean(document.querySelector('.hero')), embedded: Boolean(${frame}) })`);
  report(7, '浏览器后退回到上一视图（首页），说明书视图卸载', s7.home && !s7.embedded, JSON.stringify(s7));

  // ---- 8 没有说明书的核心技能仍打开原内置详情页（#<group>/<id>），不嵌入
  const plain = await b.ev(`(() => { for (const g of window.ATLAS_DATA.groups || []) { const s = (g.skills || []).find((x) => x.tier === 'core' && !x.paintPage); if (s) return { id: s.id, group: g.id }; } return null; })()`);
  let s8 = null;
  if (plain) {
    await b.ev(`location.hash = '#${plain.group}/${plain.id}'`);
    await settle();
    s8 = await b.ev(`({ hash: location.hash, old: Boolean(document.querySelector('.skill-page')), embedded: Boolean(${frame}) })`);
  }
  report(
    8,
    '没有说明书的核心技能仍打开原内置详情页',
    Boolean(s8 && s8.old && !s8.embedded),
    `${plain ? plain.id : '（站内没有不带说明书的 core 技能）'} ${JSON.stringify(s8)}`
  );

  const lateIssues = b.issues();
  if (lateIssues.length) console.log(`NOTE 全程控制台输出 ${lateIssues.length} 条：\n` + lateIssues.slice(0, 5).join('\n'));
} finally {
  await b.close();
}

const failed = results.filter((r) => !r).length;
console.log(`\n结果：${results.length - failed}/${results.length} 项通过`);
process.exit(failed ? 1 : 0);
