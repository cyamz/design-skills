// 交互：复制与提示、侧栏展开、案例新窗口打开与查看代码、移动端菜单
window.Atlas = window.Atlas || {};
window.Atlas.ui = (function () {
  let toastTimer;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* file:// 下可能不可用，退回手动复制 */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function init() {
    document.addEventListener('click', async (e) => {
      const copy = e.target.closest('[data-copy]');
      if (copy) { toast((await copyText(copy.dataset.copy)) ? '已复制安装命令' : '复制失败，请手动选择命令'); return; }

      const toggle = e.target.closest('.sg-toggle');
      if (toggle) { const li = toggle.closest('.sg'); li.classList.toggle('open'); toggle.textContent = li.classList.contains('open') ? '−' : '+'; toggle.setAttribute('aria-expanded', li.classList.contains('open')); return; }

      const open = e.target.closest('[data-ex-open]');
      if (open) {
        const s = window.Atlas.render.byId.get(open.dataset.exOpen);
        const w = window.open('', '_blank');
        if (w && s && s.example) { w.document.open(); w.document.write(window.Atlas.render.withBase(s.example.html)); w.document.close(); }
        return;
      }
      const expand = e.target.closest('[data-ex-expand]');
      if (expand) {
        const f = document.querySelector(`iframe[data-ex="${expand.dataset.exExpand}"]`);
        if (f) window.Atlas.router.expandFrame(f);
        return;
      }
      const code = e.target.closest('[data-ex-code]');
      if (code) {
        const pre = document.querySelector(`[data-ex-src="${code.dataset.exCode}"]`);
        if (pre) { pre.hidden = !pre.hidden; code.textContent = pre.hidden ? '查看代码' : '收起代码'; }
        return;
      }
      const menu = e.target.closest('#menu-btn');
      if (menu) { document.getElementById('side').classList.toggle('open'); return; }
      // 「直看实战」「概览」这类带页签的链接：交给路由切页签，不让浏览器先改地址（否则页面会先重渲染、嵌入框被重建）
      const tabLink = e.target.closest('[data-skill-tab]');
      if (tabLink) { e.preventDefault(); window.Atlas.router.openTab(tabLink.dataset.skillTab, tabLink.getAttribute('href')); return; }
      const side = document.getElementById('side');
      // 移动端抽屉：点了目录里的链接就收起（点的可能是当前页，hash 不变、路由不会重渲染）；展开/收起分组的按钮不算
      if (e.target.closest('.side a[href]')) side.classList.remove('open');
      if (!e.target.closest('.side') && !e.target.closest('#menu-btn')) side.classList.remove('open');
    });
  }

  return { init, toast };
})();
