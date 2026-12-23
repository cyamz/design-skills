// design 站接入 PaintSkills 说明书的路由检查（真实点击）：有说明书的技能不再整页跳走，
// 而是在站内嵌入它的交互说明书（侧栏、搜索、地址都留在站内）。
// 用本机 Chrome 无头 + DevTools 协议做真实输入（驱动在 scripts/paint-cdp-lib.mjs，零依赖），
// 按 file:// 打开站点——即「双击本地 index.html」的使用方式，所以同时验证了离线打开。
// 用法：node scripts/paint-check.mjs [截图输出目录]
//   截图默认存到系统临时目录下的 design-skills-paint-check/（不往仓库里写）
// 第 9–11 项是 T5.2 的全量检查：全部嵌入视图逐个打开、零死链、每个说明书页单独打开；
//   这三项的截图存到 SHOTS_T52（给了截图目录时是它的 t52/ 子目录）。
// 全部通过退出码 0；任何一项失败退出码 1。
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { launch } from './paint-cdp-lib.mjs';

const SITE = resolve(import.meta.dirname, '..');
const SHOTS = process.argv[2] || join(tmpdir(), 'design-skills-paint-check', 'shots');
// T5.2 的三项全量检查（逐个打开 / 零死链 / 单独打开）的截图目录
const SHOTS_T52 = process.argv[2] ? join(process.argv[2], 't52') : join(tmpdir(), 'design-skills-paint-check', 't52');
mkdirSync(SHOTS, { recursive: true });
mkdirSync(SHOTS_T52, { recursive: true });
// 站点里已接入说明书的技能数：T4.2 的 2 个 + 已通过自动验收的 W5 技能；再接入技能时同步更新
// （W5 全部完成后是 30 = 2 + 28）
const EXPECTED_PAINT_PAGES = 30;
const TOTAL = 11;

const results = [];
const report = (n, name, ok, detail) => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} [${n}/${TOTAL}] ${name}${detail ? ` — ${detail}` : ''}`);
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
    for (const g of (window.ATLAS_DATA.groups || [])) for (const s of (g.skills || [])) if (s.paintPage) out.push({ id: s.id, href: s.paintPage.href, group: g.id });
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

  // ---- 3 嵌入的说明书：原生 #embed 隐藏品牌与返回首页、保留术语表与主题切换；嵌入框高度随页签变化
  await b.sleep(1200);
  const inner = await b.ev(`(() => { const d = ${frame}.contentDocument; const brand = d.querySelector('.header-top .brand'); const home = d.querySelector('#homeBtn'); const themes = d.querySelector('.theme-switcher'); return { embed: d.documentElement.classList.contains('is-embed'), brand: brand ? getComputedStyle(brand).display : null, home: home ? getComputedStyle(home).display : null, themes: themes ? getComputedStyle(themes).display : null, tabs: d.querySelectorAll('.main-tab:not([hidden])').length }; })()`);
  const h1 = await b.ev(`Math.round(${frame}.getBoundingClientRect().height)`);
  await b.ev(`${frame}.contentDocument.querySelector('[data-tab="tab-case"]').click()`);
  await b.sleep(2500);
  const h2 = await b.ev(`Math.round(${frame}.getBoundingClientRect().height)`);
  const hashCase = await b.ev('location.hash');
  await b.ev(`${frame}.contentDocument.querySelector('[data-tab="tab-overview"]').click()`);
  await b.sleep(2000);
  const h3 = await b.ev(`Math.round(${frame}.getBoundingClientRect().height)`);
  report(
    3,
    '说明书原生 #embed：隐藏品牌与返回键、保留主题切换与页签；高度自适应且同步父地址',
    inner.embed && inner.brand === 'none' && inner.home === 'none' && inner.themes !== 'none' && inner.tabs >= 5 && h1 > 400 && h2 > 400 && h1 !== h2 && h1 === h3 && hashCase === `#taste/${HEVD}/case`,
    `embed=${inner.embed}，品牌=${inner.brand}，返回=${inner.home}，主题=${inner.themes}，页签=${inner.tabs}，实战同步地址=${hashCase}，高度 概览=${h1} 实战=${h2} 回概览=${h3}`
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

  // ---- 5 在嵌入说明书内点击「一眼看懂」页签：切回概览并同步父地址（不重载页面）
  await b.ev(`${frame}.contentDocument.querySelector('[data-tab="tab-overview"]').click()`);
  await b.sleep(900);
  const ovTab = await b.ev(embeddedTab('overview'));
  const hash5 = await b.ev('location.hash');
  report(5, '嵌入说明书内切换页签同步更新父地址', ovTab === 'true' && hash5 === `#taste/${HEVD}/overview`, `概览选中=${ovTab}，地址=${hash5}`);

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

  // 等一个条件成立（最多 ms 毫秒），返回最后一次取到的值
  const until = async (js, ms = 10000) => {
    const t0 = Date.now();
    let v;
    do {
      v = await b.ev(js);
      if (v) return v;
      await b.sleep(250);
    } while (Date.now() - t0 < ms);
    return v;
  };
  // 页面侧的数据来自 manifest：以它为准（站点数据就是由它生成的）
  const manifest = JSON.parse(readFileSync(join(SITE, 'data', 'paintskills-manifest.json'), 'utf8')).skills;

  // ---- 9 全部嵌入视图逐个打开（按分组走地址 #<group>/<id>）：地址正确、说明书嵌在站内且高度正常、侧栏仍在、没有新的控制台输出
  const byGroup = new Map();
  for (const p of paintSkills) {
    if (!byGroup.has(p.group)) byGroup.set(p.group, []);
    byGroup.get(p.group).push(p);
  }
  await b.open(join(SITE, 'index.html'));
  await settle();
  const embedBad = [];
  for (const [group, list] of byGroup) {
    for (const p of list) {
      const before = b.issues().length;
      await b.ev(`location.hash = '#${group}/${p.id}'`);
      await b.sleep(4000);
      const s9 = await b.ev(`(() => {
        const f = document.querySelector('iframe[data-paint="${p.id}"]');
        const d = f && f.contentDocument;
        return { hash: location.hash, h: f ? Math.round(f.getBoundingClientRect().height) : 0, side: Boolean(document.getElementById('side')), tabs: d ? d.querySelectorAll('.main-tab:not([hidden])').length : 0 };
      })()`);
      const extra = b.issues().slice(before);
      if (!(s9.hash === `#${group}/${p.id}` && s9.h > 400 && s9.side && s9.tabs >= 5) || extra.length) {
        embedBad.push(`${p.id}（地址=${s9.hash} 高度=${s9.h} 页签=${s9.tabs} 侧栏=${s9.side} 新控制台输出=${extra.length}）`);
      }
    }
  }
  report(
    9,
    `${paintSkills.length} 个嵌入视图逐个打开：都在站内、高度正常、侧栏仍在`,
    paintSkills.length === EXPECTED_PAINT_PAGES && embedBad.length === 0,
    `${[...byGroup.keys()].join(' / ')}；异常 ${embedBad.length} 个${embedBad.length ? `：${embedBad.join('；')}` : ''}`
  );

  // ---- 10 零死链：每页内嵌数据（window.__PAINTSKILLS_DATA__）里实战包引用的文件都在磁盘上；成品页、过程页与矢量图里的相对地址也都在（任务包里「templatesHref 不为 null 时文件也在」在这一项查）
  const assetRe = /\.(html?|png|jpe?g|gif|webp|avif|svg|mp4|webm|mov|m4v|pdf|json|css|m?js|ttf|otf|woff2?|ico|txt|csv)$/i;
  const external = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;
  const pageData = (file) => {
    const html = readFileSync(file, 'utf8');
    const at = html.indexOf('window.__PAINTSKILLS_DATA__ = ');
    if (at < 0) return null;
    const start = at + 'window.__PAINTSKILLS_DATA__ = '.length;
    let text = html.slice(start, html.indexOf('</script>', start)).trim();
    if (text.endsWith(';')) text = text.slice(0, -1);
    return JSON.parse(text);
  };
  const collect = (value, out) => {
    if (value == null) return;
    if (typeof value === 'string') {
      if (assetRe.test(value.split(/[?#]/)[0]) && !external.test(value)) out.push(value.split(/[?#]/)[0]);
      return;
    }
    if (Array.isArray(value)) {
      for (const v of value) collect(v, out);
      return;
    }
    for (const [k, v] of Object.entries(value)) collect(v, out);
  };
  // cases[].source 是给人看的案例版本说明，不是文件引用。豁免只认这一层（2026-12-20 之前是任意层级的 source 都跳过，
  // 曾放过两页里陈旧的 design 仓库路径）；其中若出现磁盘上不存在的文件名，作为 NOTE 留痕，不判死链。
  const sourceNotes = [];
  const dead = [];
  let refCount = 0;
  for (const [id, m] of Object.entries(manifest)) {
    const file = join(SITE, m.href);
    if (!existsSync(file)) dead.push(`${m.href}（文件不存在）`);
    if (m.templatesHref && !existsSync(join(SITE, m.templatesHref))) dead.push(`${m.templatesHref}（文件不存在）`);
    let data = null;
    try {
      data = pageData(file);
    } catch (e) {
      dead.push(`${id}（内嵌数据解析失败：${String(e.message).slice(0, 60)}）`);
    }
    const refs = [];
    if (data) {
      const { cases = [], ...rest } = data.liveCase || {};
      collect(rest, refs);
      for (const c of cases) {
        const { source, ...restCase } = c || {};
        collect(restCase, refs);
        const soft = [];
        collect(source, soft);
        for (const s of soft) sourceNotes.push(`${id} → ${s}`);
      }
    }
    for (const r of new Set(refs)) {
      refCount += 1;
      if (!existsSync(join(dirname(file), r))) dead.push(`${id} → ${r}`);
    }
    const assetsDir = join(dirname(file), 'assets');
    if (!existsSync(assetsDir)) continue;
    for (const name of readdirSync(assetsDir)) {
      if (!/\.(html?|svg)$/i.test(name)) continue;
      const text = readFileSync(join(assetsDir, name), 'utf8')
        .replace(/<script[\s\S]*?<\/script>/g, '')
        .replace(/<style[\s\S]*?<\/style>/g, '')
        .replace(/<!--[\s\S]*?-->/g, '');
      for (const hit of text.matchAll(/\b(?:src|href|poster|xlink:href)\s*=\s*["']([^"']+)["']/gi)) {
        const r = hit[1].trim().split(/[?#]/)[0];
        if (!r || external.test(r) || !assetRe.test(r)) continue;
        refCount += 1;
        if (!existsSync(resolve(assetsDir, r))) dead.push(`${id} → assets/${name} → ${r}`);
      }
    }
  }
  report(
    10,
    `${Object.keys(manifest).length} 个说明书页零死链：引用的文件都在磁盘上`,
    Object.keys(manifest).length === EXPECTED_PAINT_PAGES && refCount > 0 && dead.length === 0,
    `引用 ${refCount} 处；缺失 ${dead.length} 处${dead.length ? `：${dead.slice(0, 8).join('；')}` : ''}${dead.length > 8 ? `（完整清单见 ${join(SHOTS_T52, 'dead-links.txt')}）` : ''}`
  );
  if (dead.length > 8) {
    mkdirSync(SHOTS_T52, { recursive: true });
    writeFileSync(join(SHOTS_T52, 'dead-links.txt'), dead.join('\n') + '\n', 'utf8');
  }
  for (const s of sourceNotes) console.log(`NOTE ${s} 出现在 cases[].source 的说明文字里，磁盘上不存在`);

  // ---- 11 每个说明书页单独打开（不靠站点外壳，即双击文件）：没有新的控制台异常、页签齐、概览有内容；有实战的切到实战页签后有看得见的成品（内嵌页、图片或视频），图片没有加载失败的
  const aloneBad = [];
  let shotCount = 0;
  for (const [id, m] of Object.entries(manifest)) {
    // 单页加载或取值出错时记为这一页不达标，不让整份检查中断（2026-12-20 之前会抛未捕获异常）
    try {
    const before = b.issues().length;
    await b.open(join(SITE, m.href));
    const ready = await until(`document.querySelector('#tab-overview') !== null && document.querySelectorAll('.main-tab:not([hidden])').length >= 5 && document.querySelector('#tab-overview').innerText.trim().length > 200`);
    const a = await b.ev(`(() => ({ tabs: document.querySelectorAll('.main-tab:not([hidden])').length, title: document.title.trim(), sel: (document.querySelector('[data-tab="tab-overview"]') || {}).getAttribute ? document.querySelector('[data-tab="tab-overview"]').getAttribute('aria-selected') : null }))()`);
    let caseSel = null;
    let shown = [];
    let brokenImgs = 0;
    let caseText = 0;
    if (m.caseCount > 0) {
      await b.ev(`location.hash = '#tab=case'`);
      await b.sleep(3000);
      const c = await b.ev(`(() => {
        const size = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { w: r.width, h: r.height, shown: cs.display !== 'none' && cs.visibility !== 'hidden' }; };
        const panel = document.getElementById('tab-case');
        const media = [...panel.querySelectorAll('img, video, iframe, canvas, object, embed')].map((el) => ({ el, s: size(el) }));
        return {
          sel: (document.querySelector('[data-tab="tab-case"]') || {}).getAttribute ? document.querySelector('[data-tab="tab-case"]').getAttribute('aria-selected') : null,
          shown: [...new Set(media.filter(({ el, s }) => s.shown && s.w >= 400 && s.h >= 200).map(({ el }) => el.tagName.toLowerCase()))],
          broken: media.filter(({ el, s }) => el.tagName === 'IMG' && s.shown && s.w > 0 && el.complete && el.naturalWidth === 0).length,
          text: panel.innerText.trim().length
        };
      })()`);
      caseSel = c.sel;
      shown = c.shown;
      brokenImgs = c.broken;
      caseText = c.text;
      await b.shot(join(SHOTS_T52, `${id}-case.png`));
      shotCount += 1;
    }
    const extra = b.issues().slice(before);
    const ok = ready && extra.length === 0 && a.tabs >= 5 && a.title.length > 0 && a.sel === 'true' && brokenImgs === 0 && (m.caseCount === 0 || (caseSel === 'true' && shown.length > 0));
    if (!ok) {
      aloneBad.push(`${id}（页签=${a.tabs} 标题=${a.title || '空'} 概览选中=${a.sel}${m.caseCount > 0 ? ` 实战选中=${caseSel} 看得见的成品=${shown.join('/') || `无（面板文字 ${caseText} 字）`}` : ''}${brokenImgs ? ` 加载失败的图片=${brokenImgs}` : ''} 新控制台输出=${extra.length}）`);
    }
    } catch (e) {
      aloneBad.push(`${id}（页面加载或取值失败：${String(e.message).slice(0, 80)}）`);
    }
  }
  report(
    11,
    `${Object.keys(manifest).length} 个说明书页单独打开：无控制台异常、页签齐、有实战的成品看得见`,
    Object.keys(manifest).length === EXPECTED_PAINT_PAGES && aloneBad.length === 0,
    `${shotCount} 张实战页签截图在 ${SHOTS_T52}；异常 ${aloneBad.length} 个${aloneBad.length ? `：${aloneBad.join('；')}` : ''}`
  );

  const lateIssues = b.issues();
  if (lateIssues.length) console.log(`NOTE 全程控制台输出 ${lateIssues.length} 条：\n` + lateIssues.slice(0, 5).join('\n'));
} finally {
  await b.close();
}

const failed = results.filter((r) => !r).length;
console.log(`\n结果：${results.length - failed}/${results.length} 项通过`);
process.exit(failed ? 1 : 0);
