// 搜索：输入即时过滤，结果面板列出匹配技能，点击直达详情页
window.Atlas = window.Atlas || {};
window.Atlas.search = (function () {
  const R = window.Atlas.render;
  let input, panel, count;
  const textCache = new Map();

  function haystack(s) {
    if (textCache.has(s.id)) return textCache.get(s.id);
    const doc = s.doc ? ' ' + R.textOf(s.doc.html).slice(0, 4000) : (s.searchText ? ' ' + s.searchText : '');
    const paint = s.paintPage && s.paintPage.verdictHighlight ? ' ' + s.paintPage.verdictHighlight : '';
    const h = [s.name, s.slug, s.groupTitle, (s.tags || []).join(' '), s.summary, (s.whenToUse || []).join(' '), s.guide && s.guide.lead, paint, doc].join(' ').toLowerCase();
    textCache.set(s.id, h);
    return h;
  }

  function results(q) {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const order = { core: 0, recommended: 1, longtail: 2 };
    return R.D.groups.flatMap((g) => g.skills)
      .filter((s) => terms.every((t) => haystack(s).includes(t)))
      .sort((a, b) => order[a.tier] - order[b.tier] || b.installs - a.installs);
  }

  function show(q) {
    const list = results(q);
    if (!q.trim()) { panel.hidden = true; panel.innerHTML = ''; count.textContent = ''; return; }
    const shown = list.slice(0, 40);
    panel.innerHTML = `<p class="sr-head">${list.length} 个结果${list.length > shown.length ? `，显示前 ${shown.length} 个` : ''}</p>` +
      (shown.length ? shown.map((s) => `<a class="sr-item" href="#${s.group}/${s.id}"><span class="sr-name">${R.esc(s.name)}</span><span class="sr-grp">${R.esc(s.groupTitle)}</span><em>${R.esc(s.installsText)}</em><span class="sr-sum">${R.esc(s.summary)}</span></a>`).join('')
        : '<p class="sr-empty">没有匹配的技能</p>');
    panel.hidden = false;
    count.textContent = `${list.length} 个结果`;
  }

  function hide() { panel.hidden = true; count.textContent = ''; }

  function init() {
    input = document.getElementById('q');
    panel = document.getElementById('sr');
    count = document.getElementById('q-count');
    input.addEventListener('input', () => show(input.value));
    input.addEventListener('focus', () => { if (input.value.trim()) show(input.value); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { input.value = ''; hide(); input.blur(); }
      if (e.key === 'Enter') {
        const first = panel.querySelector('.sr-item');
        if (first) {
          // 技能地址一律是站内锚点（有说明书的技能由路由嵌入独立页）
          location.hash = first.getAttribute('href').slice(1);
          input.value = ''; hide(); input.blur();
        }
      }
    });
    panel.addEventListener('click', (e) => { if (e.target.closest('.sr-item')) { input.value = ''; hide(); } });
    document.addEventListener('click', (e) => { if (!e.target.closest('.searchbar')) hide(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
    });
  }

  return { init, results };
})();
