// 路由：#home | #group | #group/skill-id | #group/longtail
window.Atlas = window.Atlas || {};
window.Atlas.router = (function () {
  // 注入到案例页里的高度回报脚本（在案例页自己的 window 里运行，见 mountFrames）。
  // 量的是排版高度：临时在 body 末尾放一个 1px 的隐占位，读它的位置后立刻移除（同一步内完成，不影响页面）。
  // 不用 scrollHeight：它会把入场动画中的 transform 位移算进去（瞬时虚高），也会把 min-height:100% 这类
  // 「撑满视口」的高度算进去（内容不足时永远等于 iframe 高度）；而只看子元素的边，又会漏掉穿透折叠到 body 外面的下外边距。
  // 子元素全是绝对定位时（例如按宽度缩放的舞台）改用它们的可视底边。
  // 同时回报版式是否跟随窗口高度：高度属性里写了没被 min()/max() 封顶的 vh 值（如 min-height: calc(100vh - 34px)）。
  function heightAgent() {
    var S = null;
    function absTop(el) { var y = 0; for (var e = el; e; e = e.offsetParent) y += e.offsetTop; return y; }
    function measure() {
      var b = document.body;
      if (!b) return;
      var k = b.children, i, c, inFlow = false, abs = [];
      for (i = 0; i < k.length; i++) {
        c = k[i];
        if (!c.offsetHeight) continue;
        var p = getComputedStyle(c).position;
        if (p === 'absolute' || p === 'fixed') abs.push(c.getBoundingClientRect().bottom + window.scrollY);
        else inFlow = true;
      }
      var n = 0;
      if (inFlow) {
        if (!S) {
          // 块级、1px 高（挡住外边距穿透折叠）、清除浮动、不参与 flex 伸缩
          S = document.createElement('div');
          S.style.cssText = 'display:block;position:static;float:none;clear:both;width:0;height:1px;margin:0;padding:0;border:0;visibility:hidden;flex:0 0 auto';
        }
        b.appendChild(S);
        n = absTop(S) + 1;
        b.removeChild(S);
        var bs = getComputedStyle(b);
        n += (parseFloat(bs.paddingBottom) || 0) + (parseFloat(bs.borderBottomWidth) || 0) + (parseFloat(bs.marginBottom) || 0);
      } else {
        for (i = 0; i < abs.length; i++) if (abs[i] > n) n = abs[i];
      }
      var re = /(?:^|[;\s{])(?:min-|max-)?(?:height|block-size)\s*:\s*([^;}]+)/g, vh = false, m;
      function test(t) { re.lastIndex = 0; while ((m = re.exec(t))) if (/(?:^|[^a-z-])(?:s|d|l)?vh\b/.test(m[1]) && !/^(?:min|max)\s*\(/.test(m[1])) { vh = true; return; } }
      function walk(rs) { for (var j = 0; j < rs.length && !vh; j++) { var r = rs[j]; if (r.cssRules) walk(r.cssRules); if (r.style) test(r.style.cssText); } }
      var sheets = document.styleSheets;
      for (i = 0; i < sheets.length && !vh; i++) { try { walk(sheets[i].cssRules); } catch (x) { /* 跨域样式表读不到，忽略 */ } }
      var styled = document.querySelectorAll('[style]');
      for (i = 0; i < styled.length && !vh; i++) test(styled[i].getAttribute('style') || '');
      parent.postMessage({ __exHeight: Math.max(0, Math.ceil(n)), __exVh: vh }, '*');
    }
    var ro = null;
    function watch() {
      var b = document.body;
      if (!b) return;
      measure();
      if (!ro) ro = new ResizeObserver(measure);
      ro.disconnect();
      ro.observe(b);
      for (var i = 0; i < b.children.length; i++) ro.observe(b.children[i]);
    }
    // 占位的增删会触发 childList 变更，别因此再量一遍
    function own(ms) {
      if (!S) return false;
      for (var j = 0; j < ms.length; j++) for (var i = 0; i < 2; i++) {
        var list = i ? ms[j].removedNodes : ms[j].addedNodes;
        for (var q = 0; q < list.length; q++) if (list[q] === S) return true;
      }
      return false;
    }
    addEventListener('load', function () {
      watch();
      new MutationObserver(function (ms) { if (!own(ms)) watch(); }).observe(document.body, { childList: true });
    });
    setTimeout(watch, 150);
    setTimeout(measure, 500);
    setTimeout(measure, 1200);
    setTimeout(measure, 2500);
    setTimeout(measure, 4500);
  }
  const HEIGHT_SCRIPT = '<script>(' + heightAgent.toString() + ')()<\/script>';

  function parse() {
    const raw = decodeURIComponent(location.hash.slice(1));
    if (!raw) return { view: 'home' };
    const [gid, sid, tab] = raw.split('/');
    if (sid === 'longtail') return { view: 'group', gid, longtail: true };
    if (sid) {
      const s = window.Atlas.render.byId.get(sid);
      if (!s) return { view: 'group', gid };
      // 有 PaintSkills 说明书的技能走嵌入视图；地址第三段是指定页签（如 #taste/<id>/case）
      if (s.paintPage) return { view: 'paint', gid: s.group, sid, tab: PAINT_TABS.includes(tab) ? tab : '' };
      return { view: 'skill', gid: s.group, sid };
    }
    return window.Atlas.render.groupById.has(gid) ? { view: 'group', gid } : { view: 'home' };
  }

  function toTop() {
    const html = document.documentElement;
    html.style.scrollBehavior = 'auto';
    window.scrollTo({ top: 0, behavior: 'instant' });
    requestAnimationFrame(() => { html.style.scrollBehavior = ''; });
  }

  function mountFrames() {
    document.querySelectorAll('iframe[data-ex]').forEach((f) => {
      const s = window.Atlas.render.byId.get(f.dataset.ex);
      if (!s || !s.example || !s.example.html) return;
      const src = window.Atlas.render.withBase(s.example.html).replace(/<\/body>/i, HEIGHT_SCRIPT + '</body>');
      f.srcdoc = src.includes('</body>') ? src : src + HEIGHT_SCRIPT;
    });
  }

  // 案例页先只显示到这个高度；更长的由「在页内展开全部」放开，避免大半内容藏在 iframe 的内层滚动条里
  const FRAME_LIMIT = 2400;

  /** 按案例页回报的排版高度设置 iframe：没展开过的不超过上限，超出时露出「在页内展开全部」 */
  function fitFrame(f) {
    const h = Math.max(420, Number(f.dataset.h) || 0);
    const bar = document.querySelector(`[data-ex-more="${f.dataset.ex}"]`);
    // 版式跟随窗口高度的案例（min-height: 100vh 之类）拉到内容高度后会跟着 iframe 越撑越高，只能在页内显示前一部分
    if (f.dataset.vh === '1') f.dataset.locked = '1';
    if (f.dataset.expanded === '1') {
      const base = Number(f.dataset.hExpand) || h;
      // 展开后内容高度立刻随 iframe 的增高而等量上涨，说明版式依赖窗口高度（JS 里按 innerHeight 定的尺寸）：退回去
      if (f.dataset.settled !== '1' && h - base >= 80 && h - base >= (base - FRAME_LIMIT) * 0.5) { delete f.dataset.expanded; f.dataset.locked = '1'; }
      else { f.style.height = Math.min(h, base * 3) + 'px'; if (bar) bar.hidden = true; return; }
    }
    f.style.height = Math.min(h, FRAME_LIMIT) + 'px';
    if (bar) { bar.hidden = h <= FRAME_LIMIT; if (f.dataset.locked === '1') bar.dataset.locked = '1'; }
  }

  /** 「在页内展开全部」：放开高度上限；随后一秒内盯一下内容高度有没有跟着 iframe 一起涨 */
  function expandFrame(f) {
    f.dataset.hExpand = f.dataset.h;
    f.dataset.expanded = '1';
    delete f.dataset.settled;
    fitFrame(f);
    setTimeout(() => { f.dataset.settled = '1'; fitFrame(f); }, 1000);
  }

  /* ---------- PaintSkills 说明书：把独立页嵌入到详情页的位置 ---------- */
  // 嵌入框里跑的是编译好的独立页。地址带 #embed[&tab=<页签>][&scheme=dark]：
  // 新版 PaintSkills 原生识别 #embed，自行收起品牌/返回按钮（保留术语表与四主题切换），
  // 并通过 postMessage 回报内容高度与页签变化——http:// 与真实双击 file:// 都原生可用。
  const PAINT_TABS = ['overview', 'flow', 'rules', 'presets', 'case', 'disclosure'];
  const darkMql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  /** 嵌入地址：独立页地址 + #embed，可带 &tab=<页签> 与 &scheme=dark */
  function paintSrc(r, s) {
    const dark = Boolean(darkMql && darkMql.matches);
    return s.paintPage.href + '#embed' + (r.tab ? '&tab=' + encodeURIComponent(r.tab) : '') + (dark ? '&scheme=dark' : '');
  }

  function mountPaint(r) {
    const host = document.querySelector('[data-paint-host]');
    const R = window.Atlas.render;
    const s = R.byId.get(r.sid);
    if (!host || !s || !s.paintPage) return;
    host.innerHTML = '<iframe class="paint-frame" data-paint="' + R.esc(s.id) + '" src="' + R.esc(paintSrc(r, s)) + '" title="' + R.esc(s.name) + ' 交互说明书"></iframe>';
    const f = host.querySelector('iframe');
    f.addEventListener('load', () => fitPaint(f, r.tab));
  }

  /** 兼容兜底：新版独立页自带 #embed 协议（html.is-embed）；只有遇到未重编的旧页且同源可读时才注入旧桥接脚本 */
  function fitPaint(f, tab) {
    try { f.contentWindow.postMessage({ __paintAsk: true }, '*'); } catch (e) { /* ignore */ }
    let doc;
    try { doc = f.contentDocument; } catch (e) { return; }
    if (!doc || !doc.body || doc.documentElement.classList.contains('is-embed')) return;
    if (!doc.getElementById('atlas-embed-css')) {
      const css = doc.createElement('style');
      css.id = 'atlas-embed-css';
      css.textContent = '.app-header{position:static}.header-top{display:none}.workspace{max-width:none;padding:14px 18px 28px}body{min-height:0}';
      doc.head.appendChild(css);
      const run = doc.createElement('script');
      run.src = new URL('app/paint-embed.js', document.baseURI).href;
      run.onerror = () => {};
      doc.body.appendChild(run);
    }
    if (tab) setTimeout(() => f.contentWindow.postMessage({ __paintTab: tab }, '*'), 300);
  }

  function render() {
    const r = parse();
    const R = window.Atlas.render;
    const main = document.getElementById('main');
    // 移动端抽屉：每次切换视图都收起（点目录链接、搜索结果、浏览器前进后退都走这里）
    const side = document.getElementById('side');
    side.classList.remove('open');
    side.innerHTML = R.sidebar(r);
    if (r.view === 'home') {
      main.innerHTML = R.home();
      document.title = R.D ? R.D.meta.title : document.title;
    } else if (r.view === 'group') {
      const g = R.groupById.get(r.gid);
      main.innerHTML = R.group(g, r);
      document.title = (g ? g.title : '') + ' · 设计审美技能图谱';
    } else if (r.view === 'paint') {
      const s = R.byId.get(r.sid);
      main.innerHTML = R.paintShell(s, r.tab);
      document.title = s.name + ' · ' + R.groupById.get(s.group).title + ' · 设计审美技能图谱';
    } else {
      const s = R.byId.get(r.sid);
      main.innerHTML = R.skill(s);
      document.title = s.name + ' · ' + R.groupById.get(s.group).title + ' · 设计审美技能图谱';
    }
    toTop();
    mountFrames();
    if (r.view === 'paint') mountPaint(r);
    if (r.view === 'group' && r.longtail) {
      const lt = document.getElementById('longtail');
      if (lt) requestAnimationFrame(() => lt.scrollIntoView({ block: 'start' }));
    }
    main.classList.remove('view-in');
    void main.offsetWidth;
    main.classList.add('view-in');
  }


  function init() {
    window.addEventListener('hashchange', render);
    // 说明书页（嵌入的独立页）回报内容高度与页签变化：高度自适应，地址栏同步当前页签
    window.addEventListener('message', (e) => {
      if (!e.data || typeof e.data !== 'object') return;
      const f = document.querySelector('iframe[data-paint]');
      if (!f || f.contentWindow !== e.source) return;
      if (e.data.__paintHeight != null) {
        f.style.height = Math.max(480, Math.ceil(e.data.__paintHeight)) + 'px';
      }
      if (typeof e.data.__paintTabChanged === 'string' && PAINT_TABS.includes(e.data.__paintTabChanged)) {
        const r = parse();
        if (r.view === 'paint') {
          const nextHash = '#' + r.gid + '/' + r.sid + '/' + e.data.__paintTabChanged;
          if (location.hash !== nextHash) history.replaceState(null, '', nextHash);
          const openLink = document.querySelector('.paint-note a[target="_blank"]');
          const s = window.Atlas.render.byId.get(r.sid);
          if (openLink && s && s.paintPage) openLink.href = s.paintPage.href + '#tab=' + encodeURIComponent(e.data.__paintTabChanged);
        }
      }
    });
    if (darkMql && darkMql.addEventListener) {
      darkMql.addEventListener('change', (ev) => {
        const f = document.querySelector('iframe[data-paint]');
        if (f && f.contentWindow) f.contentWindow.postMessage({ __paintScheme: ev.matches ? 'dark' : 'light' }, '*');
      });
    }
    window.addEventListener('message', (e) => {
      if (!e.data || !e.data.__exHeight) return;
      const f = [...document.querySelectorAll('iframe[data-ex]')].find((x) => x.contentWindow === e.source);
      if (!f) return;
      f.dataset.h = Math.max(420, e.data.__exHeight);
      if (e.data.__exVh) f.dataset.vh = '1';
      fitFrame(f);
    });
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    render();
    window.addEventListener('load', () => { const r = parse(); if (r.longtail) { const lt = document.getElementById('longtail'); if (lt) lt.scrollIntoView({ block: 'start' }); } }, { once: true });
  }

  /** 带页签的链接（「直看实战」等）：
      已经在这个技能的说明书视图上 → 只通知嵌入页切页签，不重渲染；
      在别的视图上（如分组页、另一个技能）→ 走正常路由，地址带上页签 */
  function openTab(tab, href) {
    const target = String(href || '').replace(/^#/, '');
    const r = parse();
    const f = document.querySelector('iframe[data-paint]');
    if (r.view === 'paint' && f && '#' + r.gid + '/' + r.sid === '#' + target) {
      history.replaceState(null, '', '#' + [target, tab].join('/'));
      toTop();
      f.contentWindow.postMessage({ __paintTab: tab }, '*');
      return;
    }
    location.hash = target + '/' + tab;
  }

  return { init, render, parse, fitFrame, expandFrame, openTab };
})();
