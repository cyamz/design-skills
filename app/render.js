// 渲染层：侧栏二级菜单、首页、分组页、技能详情页
window.Atlas = window.Atlas || {};
window.Atlas.render = (function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slugId = (slug) => slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  // 技能链接一律是站内地址：有 PaintSkills 独立页的技能由路由在详情页的位置嵌入说明书（不整页跳走）
  const skillHref = (s) => `#${s.group}/${s.id}`;
  const pad = (n) => String(n).padStart(2, '0');
  const TIER = { core: '核心', recommended: '推荐', longtail: '长尾' };
  const copyIcon =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="5" y="5" width="8" height="8" rx="1"/><path d="M3 11V4a1 1 0 0 1 1-1h7"/></svg>';

  let D = null;
  const byId = new Map();
  const groupById = new Map();

  function setData(d) {
    D = d;
    D.groups.forEach((g) => {
      groupById.set(g.id, g);
      g.skills.forEach((s) => {
        s.groupTitle = g.title;
        byId.set(s.id, s);
      });
    });
  }

  const tiers = (g) => ({
    core: g.skills.filter((s) => s.tier === 'core'),
    rec: g.skills.filter((s) => s.tier === 'recommended'),
    lt: g.skills.filter((s) => s.tier === 'longtail')
  });

  /* ---------- 工具 ---------- */
  function textOf(html) {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  }
  function docDigest(html) {
    const heads = [...String(html || '').matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/g)].map((m) => textOf(m[1])).filter(Boolean).slice(0, 10);
    const first = (String(html || '').match(/<p[^>]*>([\s\S]*?)<\/p>/) || [])[1];
    // 首段按句截断，避免切在半句
    let t = first ? textOf(first) : '';
    if (t.length > 260) { const cut = t.slice(0, 320); const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('。')); t = end > 120 ? cut.slice(0, end + 1) : cut.slice(0, 260) + '…'; }
    return { heads, first: t };
  }
  function fmtDate(iso) {
    if (!iso) return '';
    return String(iso).slice(0, 10).replace(/-/g, '.');
  }

  /* ---------- 侧栏二级菜单 ---------- */
  function sidebar(active) {
    const rows = D.groups.map((g) => {
      const t = tiers(g);
      const open = active.gid === g.id;
      const item = (s) =>
        `<li><a class="sl${active.sid === s.id ? ' active' : ''}" href="${skillHref(s)}"><b>${esc(s.name)}</b><em>${esc(s.installsText)}</em></a></li>`;
      return `<li class="sg${open ? ' open' : ''}" data-g="${g.id}">
        <div class="sg-row">
          <a class="sg-head${active.gid === g.id && !active.sid ? ' active' : ''}" href="#${g.id}"><i>${pad(g.index)}</i><span>${esc(g.title)}</span></a>
          <button class="sg-toggle" aria-label="${open ? '收起' : '展开'}${esc(g.title)}" aria-expanded="${open}">${open ? '−' : '+'}</button>
        </div>
        <ul class="sg-list">
          ${t.core.map(item).join('')}
          ${t.rec.length ? `<li class="sl-sub">推荐 ${t.rec.length}</li>${t.rec.map(item).join('')}` : ''}
        </ul>
        ${t.lt.length ? `<a class="sg-more" href="#${g.id}/longtail">长尾 ${t.lt.length} 个 →</a>` : ''}
      </li>`;
    });
    return `<p class="side-title">分组目录</p><ol class="side-groups">${rows.join('')}</ol>
      <p class="side-foot">按 <kbd>/</kbd> 搜索<br>链接形如 <code>#web/skill-id</code></p>`;
  }

  /* ---------- 首页 ---------- */
  function stats() {
    const st = D.stats;
    return [
      [String(D.groups.length), '个审美分组'],
      [String(st.total), '个技能'],
      [`${st.withExample}/${st.core}`, '核心技能真实案例'],
      [D.meta.snapshotDate.slice(0, 7).replace('-', '.'), '数据快照']
    ].map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('');
  }

  function home() {
    const cards = D.groups.map((g) => {
      const t = tiers(g);
      return `<a class="gcard" href="#${g.id}" style="--accent:${esc(g.accent)}">
        <i>${pad(g.index)}</i>
        <h3>${esc(g.title)}</h3>
        <p class="tagline">${esc(g.tagline)}</p>
        <p class="intro">${esc(g.intro)}</p>
        <span class="counts">核心 ${t.core.length} · 推荐 ${t.rec.length} · 长尾 ${t.lt.length}</span>
      </a>`;
    });
    return `<section class="hero">
        <p class="kicker">Agent Skills · 设计与审美 · 数据来自 skills.sh</p>
        <h1>设计审美<br>技能图谱</h1>
        <p class="lede">${esc(D.meta.subtitle)}</p>
        <div class="stats" aria-label="统计">${stats()}</div>
      </section>
      <section class="section" aria-labelledby="groups-title">
        <div class="section-head"><h2 id="groups-title">11 个审美分组</h2><p>先进分组看定位，再点进任意技能：它是什么、SKILL.md 原文怎么说、按它真实执行一次的产出长什么样。</p></div>
        <div class="ggrid">${cards.join('')}</div>
      </section>
      <section class="section" aria-labelledby="playlists-title">
        <div class="section-head"><h2 id="playlists-title">按场景挑一组</h2><p>不知道从哪开始时，直接按场景装一组，顺序就是使用顺序。</p></div>
        <div class="playlists">${D.playlists.map(playlist).join('')}</div>
      </section>
      <section class="section" aria-labelledby="howto-title">
        <div class="section-head"><h2 id="howto-title">怎么用</h2><p>一条命令装一个技能；装之前先看一眼技能页面。</p></div>
        ${howto(D.meta)}
      </section>
      <section class="section" aria-labelledby="about-title">${about()}</section>`;
  }

  function playlist(p) {
    return `<article class="playlist">
      <h3>${esc(p.title)}</h3><p class="scene">${esc(p.scene)}</p>
      <ol>${p.steps.map((s, i) => { const t = byId.get(s.id); return `<li><i>${pad(i + 1)}</i><div><a href="${t ? skillHref(t) : `#/${s.id}`}"><b>${esc(s.name)}</b></a><span>${esc(s.note)}</span></div></li>`; }).join('')}</ol>
      <button class="copy" data-copy="${esc(p.steps.map((s) => byId.get(s.id)?.install || '').filter(Boolean).join('\n'))}">${copyIcon}复制全部安装命令</button>
    </article>`;
  }

  function howto(meta) {
    return `<div class="prose">
      <p>安装命令的格式是 <code>${esc(meta.installTemplate)}</code>。其中 <code>-a pi</code> 表示安装到 pi；<code>--copy</code> 表示以真实目录（而不是符号链接）写进当前工作区的 <code>.agents/skills/</code>；<code>-y</code> 跳过确认提示。不建议用 <code>-g</code> 全局安装，它可能落到 agent 不读取的位置。</p>
      <h3>装之前先看三件事</h3>
      <ul>
        <li>打开 skills.sh 页面确认技能内容，部分技能需要外部 API Key、MCP 或命令行工具。</li>
        <li>看详情页的「依赖」与「真实案例」：案例里写明了执行环境与偏差，能帮你判断这个技能在你的环境里能不能跑通。</li>
        <li>同名 fork 只装一个，优先原仓库；生态里的同名技能多为同源或上下游关系，装一个即可。</li>
      </ul>
      <h3>更新与检查</h3>
      <pre><code>npx skills check\nnpx skills update</code></pre>
    </div>`;
  }

  function about() {
    // 推荐层里原文在 skills.sh 上不可得的个数（数据决定，不写死）
    const noDocRec = [...byId.values()].filter((s) => s.tier === 'recommended' && !s.doc).length;
    return `<div class="section-head"><h2 id="about-title">关于这份数据</h2></div>
      <div class="prose">
        <p>条目来自 2026 年 12 月 8 日对 skills.sh 的 19 组关键词检索（design、logo、poster、brand、figma、ui ux、mobile app、typography、color、slides、floor plan、illustration、design system、motion、landing page、wireframe、critique、image generation、interior），去掉了与视觉设计无关的条目，并把同名 fork 折叠到原仓库下。「安装量」是 skills.sh 的生态累计数，反映流行度，不等于质量。</p>
        <p>核心技能的「真实案例」是把该技能的 SKILL.md 当作操作手册、对一条具体需求真实执行后的产出，执行环境与偏差在每个案例下注明；推荐技能展示 SKILL.md 原文要点，未实跑${noDocRec ? `（其中 ${noDocRec} 个在 skills.sh 上已经没有原文，详情页只有摘要并注明原因）` : ''}；中文导读与分组说明为本页撰写。</p>
        <h3>Figma 相关的三条路线</h3>
        <div class="sources">
          <a href="https://www.figma.com/blog/config-2026-recap" target="_blank" rel="noopener">Figma Config 2026：代码层、Figma Motion、Shader、生成式插件与 agent</a>
          <a href="https://aimultiple.com/design-to-code" target="_blank" rel="noopener">AIMultiple：设计转代码工具对比（含 2026-02 Figma 与 Claude Code 双向集成）</a>
          <a href="https://smoothmojo.com/blog/google-stitch-vs-figma" target="_blank" rel="noopener">Smooth Mojo：Google Stitch 与 Figma 的分工</a>
        </div>
        <h3>维护</h3>
        <p>数据源在 <code>data/src/*.json</code>，SKILL.md 原文缓存在 <code>data/docs/</code>（<code>node scripts/fetch-docs.mjs</code> 抓取），案例在 <code>examples/</code>；改完运行 <code>node scripts/build.mjs</code> 重新生成 <code>data/skills.js</code>。</p>
      </div>`;
  }

  /* ---------- 分组页 ---------- */
  function group(g, r) {
    if (!g) return home();
    const t = tiers(g);
    const row = (s) => {
      const ex = s.example;
      const paint = s.paintPage;
      // PaintSkills 独立页的次要链接：独立锚点放在 .srow-main 之外（同 .srow-gh 的做法），
      // 不被整行主链接的点击区域吞掉；没有可放链接时整个容器不渲染
      const paintLinks = [];
      if (paint) {
        if (paint.caseCount > 0) paintLinks.push(`<a href="${skillHref(s)}" data-skill-tab="case">直看实战 →</a>`);
        if (paint.presetCount > 0) paintLinks.push(`<a href="${skillHref(s)}" data-skill-tab="presets">模板图鉴 (${paint.presetCount}) →</a>`);
      }
      return `<li class="srow ${s.tier}${paintLinks.length ? ' has-paint' : ''}" id="${s.id}">
        ${s.gh ? `<a class="srow-gh" href="${esc(s.gh)}" target="_blank" rel="noopener" title="在 GitHub 打开 ${esc(s.owner)} 仓库">GitHub ↗</a>` : ''}
        <a class="srow-main" href="${skillHref(s)}" data-skill="${esc(s.id)}">
          <div class="srow-top"><b>${esc(s.name)}</b><span class="installs">${esc(s.installsText)}</span><span class="badge tier-${s.tier}">${TIER[s.tier]}</span>${paint ? `<span class="badge" title="有 PaintSkills 独立交互说明书">交互说明书</span>` : ''}${(s.labels || []).map((l) => `<span class="badge label">${esc(l)}</span>`).join('')}</div>
          <p class="lead">${esc((s.guide && s.guide.lead) || s.summary)}</p>
          ${ex ? `<span class="ex-tag">真实案例 · ${ex.medium === 'image' ? '图像' : ex.medium === 'html' ? '可交互页面' : ex.medium}${ex.limits ? '（有未执行或替代的步骤）' : ''}</span>` : s.tier === 'recommended' ? `<span class="ex-tag muted">${s.doc ? '未实跑 · 含原文要点' : '未实跑 · 原文不可得'}</span>` : ''}
        </a>
        ${paintLinks.length ? `<span class="srow-paint${s.gh ? ' with-gh' : ''}">${paintLinks.join('')}</span>` : ''}
      </li>`;
    };
    return `<article class="group-page" style="--accent:${esc(g.accent)}">
      <nav class="crumb" aria-label="位置"><a href="#">首页</a><span>/</span><span>${esc(g.title)}</span></nav>
      <header class="g-head">
        <i class="idx">${pad(g.index)}</i>
        <div class="g-head-text">
          <h1>${esc(g.title)}</h1>
          <p class="tagline">${esc(g.tagline)}</p>
          <p class="intro">${esc(g.intro)}</p>
          <p class="g-counts">核心 ${t.core.length} · 推荐 ${t.rec.length} · 长尾 ${t.lt.length}</p>
        </div>
      </header>
      ${t.core.length ? `<h2 class="sub">核心技能 <span>每个都有真实执行案例</span></h2><ol class="skill-rows">${t.core.map(row).join('')}</ol>` : ''}
      ${t.rec.length ? `<h2 class="sub">推荐技能 <span>完整介绍与原文要点，未实跑</span></h2><ol class="skill-rows">${t.rec.map(row).join('')}</ol>` : ''}
      ${t.lt.length ? `<details class="longtail" id="longtail"${r.longtail ? ' open' : ''}><summary>长尾技能 ${t.lt.length} 个 · 安装量 &lt; 1K</summary>
        <table><tbody>${t.lt.map((s) => `<tr><td><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a><br><span class="lt-slug">${esc(s.slug)}</span>${s.gh ? ` <a class="lt-gh" href="${esc(s.gh)}" target="_blank" rel="noopener">GitHub ↗</a>` : ''}</td><td class="n">${esc(s.installsText)}</td><td>${esc(s.summary)}</td></tr>`).join('')}</tbody></table></details>` : ''}
    </article>`;
  }

  /* ---------- PaintSkills 说明书（嵌入视图） ---------- */
  /* 有独立页的技能不整页跳走：在详情页的位置嵌入它的 PaintSkills 交互说明书，
     侧栏、搜索、地址都留在站内。独立页自己的「返回」按钮由路由改成回分组页。 */
  function paintShell(s, tab) {
    const g = groupById.get(s.group);
    const standaloneHref = s.paintPage.href + (tab ? '#tab=' + encodeURIComponent(tab) : '');
    return `<article class="paint-page" style="--accent:${esc(g.accent)}" data-paint-skill="${esc(s.id)}">
      <nav class="crumb" aria-label="位置"><a href="#">首页</a><span>/</span><a href="#${g.id}">${esc(g.title)}</a><span>/</span><span>${esc(s.name)}</span></nav>
      <div class="paint-tools">
        <span class="paint-note">交互说明书 · <a href="${esc(standaloneHref)}" target="_blank" rel="noopener">独立页面打开 ↗</a>${s.paintPage.templatesHref ? `<a href="${esc(s.paintPage.templatesHref)}" target="_blank" rel="noopener">独立模板页 (${s.paintPage.presetCount}) ↗</a>` : ''}</span>
        <span class="paint-actions"><a href="${esc(s.url)}" target="_blank" rel="noopener">skills.sh 页面 ↗</a>${s.gh ? ` <a href="${esc(s.gh)}" target="_blank" rel="noopener">GitHub 仓库 ↗</a>` : ''}<button class="copy" data-copy="${esc(s.install)}">${copyIcon}复制安装命令</button></span>
      </div>
      <div class="paint-host" data-paint-host></div>
    </article>`;
  }

  /* ---------- 技能详情页 ---------- */
  function skill(s) {
    if (!s) return home();
    const g = groupById.get(s.group);
    const ex = s.example;
    const gd = s.guide || {};
    const dig = s.doc ? docDigest(s.doc.html) : { heads: [], first: '' };
    return `<article class="skill-page" style="--accent:${esc(g.accent)}">
      <nav class="crumb" aria-label="位置"><a href="#">首页</a><span>/</span><a href="#${g.id}">${esc(g.title)}</a><span>/</span><span>${esc(s.name)}</span></nav>
      <header class="s-head">
        <div class="s-head-main">
          <h1>${esc(s.name)}</h1>
          <p class="slug">${esc(s.slug)}</p>
          <p class="lead">${esc(gd.lead || s.summary)}</p>
          <div class="s-meta"><span class="installs">${esc(s.installsText)} 次安装</span><span class="badge tier-${s.tier}">${TIER[s.tier]}</span>${(s.labels || []).map((l) => `<span class="badge label">${esc(l)}</span>`).join('')}${(s.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
        </div>
        <div class="s-actions">
          <code class="install">${esc(s.install)}</code>
          <button class="copy" data-copy="${esc(s.install)}">${copyIcon}复制安装命令</button>
          <a class="link-out" href="${esc(s.url)}" target="_blank" rel="noopener">skills.sh 页面 ↗</a>
          ${s.gh ? `<a class="link-out" href="${esc(s.gh)}" target="_blank" rel="noopener">GitHub 仓库 ↗</a>` : ''}
        </div>
      </header>

      <section class="s-section">
        <h2>这是什么</h2>
        <p class="summary">${esc(s.summary)}</p>
        ${s.doc && s.doc.description ? `<p class="official">SKILL.md 官方描述：${esc(s.doc.description)}</p>` : ''}
        ${missingDocNotice(s)}
        ${gd.howItWorks ? `<ol class="how">${gd.howItWorks.map((h) => `<li>${esc(h)}</li>`).join('')}</ol>` : dig.heads.length ? `<div class="digest"><p class="digest-p">${esc(dig.first)}</p><p class="digest-h">原文结构：${dig.heads.map(esc).join(' → ')}</p></div>` : ''}
        ${gd.deps ? `<p class="deps"><b>依赖</b>${esc(gd.deps.replace(/^依赖\s*[:：]\s*/, ''))}</p>` : ''}
      </section>

      <section class="s-section" id="example">
        <h2>真实案例 <span class="h-sub">${ex ? (ex.limits ? '按 SKILL.md 真实执行 · 有未执行或替代的步骤' : '按 SKILL.md 真实执行') : '未实跑'}</span></h2>
        ${ex ? exampleBlock(s, ex) : `<div class="notice"><p>这个技能没有做真实执行。${s.doc ? '上面是它 SKILL.md 的要点；' : ''}想看同类技能真实跑出来是什么样，可以看本组的核心技能。</p></div>`}
      </section>

      <section class="s-section two-col">
        <div><h2>什么时候用</h2><ul class="when">${(s.whenToUse || []).map((w) => `<li>${esc(w)}</li>`).join('') || '<li class="muted">未整理</li>'}</ul></div>
        <div><h2>什么时候别用</h2><ul class="when not">${(gd.notFor || []).map((w) => `<li>${esc(w)}</li>`).join('') || '<li class="muted">未整理</li>'}</ul></div>
      </section>

      ${(s.related.length || s.forks.length) ? `<section class="s-section two-col">
        <div><h2>相关技能</h2><ul class="when">${s.related.map((r) => { const id = slugId(r); const t = byId.get(id); return t ? `<li><a href="${skillHref(t)}">${esc(t.name)}</a></li>` : `<li>${esc(r)}</li>`; }).join('') || '<li class="muted">无</li>'}</ul></div>
        <div><h2>同仓 / 同名 fork</h2><ul class="when">${s.forks.map((f) => `<li class="mono-li">${esc(f)}</li>`).join('') || '<li class="muted">无</li>'}</ul></div>
      </section>` : ''}

      ${s.doc ? `<details class="doc-box"><summary>SKILL.md 原文 <span>${esc(s.doc.title || s.name)} · 来自 skills.sh · 抓取于 ${fmtDate(s.doc.fetchedAt)}</span></summary><div class="doc">${s.doc.html}</div></details>` : ''}
      ${gd.quotes && gd.quotes.length ? `<blockquote class="quote">${gd.quotes.map((q) => `<p>${esc(q)}</p>`).join('')}</blockquote>` : ''}
      <nav class="pager"><a href="#${g.id}">← 返回「${esc(g.title)}」</a></nav>
    </article>`;
  }

  /* 原文在 skills.sh 上不可得时，转述页面自己给的原因（原话来自抓取缓存，页面只有清单里的摘要） */
  function missingDocNotice(s) {
    const m = s.docMissing;
    if (!m) return '';
    const quote = `页面原话：「${esc(m.status === 'not found' ? `${s.name} ${m.text}` : m.text)}」`;
    const why = m.status === 'not found'
      ? `skills.sh 上这个技能的页面已经显示它不在原仓库里，可能已被改名或移除，安装命令可能因此装不上。`
      : `skills.sh 的页面上没有它的 SKILL.md 原文。`;
    return `<div class="notice"><p>${why}所以这里只有清单里的摘要，没有原文要点。${quote}</p></div>`;
  }

  // 案例附带的 HTML 页面，以 iframe（srcdoc）嵌入
  function frameBlock(s, ex) {
    return `<div class="ex-tools"><button class="copy" data-ex-open="${s.id}">新窗口打开</button><button class="copy" data-ex-code="${s.id}">查看代码</button>${ex.files.map((f) => `<a class="copy" href="${esc(f.href)}" download>${esc(f.label)} 下载</a>`).join('')}</div>
      <div class="ex-media"><iframe class="ex-frame" data-ex="${s.id}" sandbox="allow-scripts allow-same-origin allow-popups allow-downloads" title="${esc(s.name)} 真实案例"></iframe></div>
      <div class="ex-more" data-ex-more="${s.id}" hidden><p class="ex-more-clip">案例页较长，这里先显示前面一部分。</p><p class="ex-more-locked">这个案例的版式会跟随窗口高度，页内只显示前面一部分。</p><button class="copy" data-ex-expand="${s.id}">在页内展开全部</button><button class="copy" data-ex-open="${s.id}">新窗口打开</button></div>
      <pre class="ex-code" data-ex-src="${s.id}" hidden>${esc(ex.html || '')}</pre>`;
  }

  function exampleBlock(s, ex) {
    const prompts = ex.prompts.length ? ex.prompts : [ex.prompt].filter(Boolean);
    // 图像案例：找不到图片的位置显示「待生成」，并如实提示；图片之后是执行说明页（选型、请求、执行记录）
    const pending = ex.medium === 'image' ? ex.images.filter((p) => !p).length : 0;
    const media =
      ex.medium === 'image'
        ? `<div class="ex-gallery" data-count="${ex.images.length}">${ex.images.map((src, i) => `<figure class="ex-figure${src ? '' : ' is-pending'}">
              ${src ? `<a href="${esc(src)}" target="_blank" rel="noopener" title="新窗口查看大图"><img class="ex-img" src="${esc(src)}" alt="${esc(s.name)} 案例图片，第 ${i + 1} 张" loading="lazy"></a>` : `<div class="ex-img ph">第 ${i + 1} 张 · 图片待生成</div>`}
              ${prompts[i] ? `<details class="prompt"><summary>第 ${i + 1} 张的提示词原文</summary><pre>${esc(prompts[i])}</pre></details>` : ''}
            </figure>`).join('')}</div>
           ${ex.html ? `<h3 class="ex-sub">执行说明页 <span>图片之外的过程记录</span></h3>${frameBlock(s, ex)}` : ''}`
        : frameBlock(s, ex);
    const notices = [
      ex.limits,
      pending ? `${pending} 张图片尚未生成：目前展示的是按 SKILL.md 写出的提示词与执行说明，不是出图结果。` : ''
    ].filter(Boolean);
    return `<div class="ex">
      ${notices.length ? `<div class="notice ex-limits">${notices.map((n) => `<p>${esc(n)}</p>`).join('')}</div>` : ''}
      <div class="ex-meta">
        <div class="ex-col"><h3>给技能的需求</h3><p class="brief">${esc(ex.brief)}</p></div>
        <div class="ex-col"><h3>产出依据</h3><ol class="basis">${(ex.basis || []).map((b) => `<li>${esc(b)}</li>`).join('')}</ol></div>
        <div class="ex-col"><h3>执行说明</h3><p class="notes">${esc(ex.notes || '无')}</p></div>
      </div>
      ${media}
    </div>`;
  }

  /* 案例页里引用的同目录文件（如 <video src="x.mp4">）要按 examples/ 解析：
     嵌入时 srcdoc 默认继承主页面的地址，新窗口打开时则没有地址，所以统一注入 base */
  function withBase(html) {
    const base = `<base href="${esc(new URL('examples/', location.href).href)}">`;
    if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + base);
    return /<html[^>]*>/i.test(html) ? html.replace(/<html[^>]*>/i, (m) => m + `<head>${base}</head>`) : base + html;
  }

  return { setData, sidebar, home, group, skill, paintShell, esc, slugId, byId, groupById, textOf, withBase };
})();
