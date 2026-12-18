// 嵌入的 PaintSkills 独立页里运行的小脚本（由 app/router.js 在独立页加载后注入，同源才能做）。
// 独立页默认按「单独打开」设计；被站点嵌入时它只需要做两件事：
//   1. 把自己的内容高度回报给站点，让嵌入框跟着长，整页只有一条滚动条；
//   2. 响应站点发来的切页签请求（分组页的「直看实战」等链接）。
// 独立页单独打开时不会加载这个文件，行为不变。
(function () {
  var EMBED = 'atlas-embed-bridge';
  if (window.__atlasEmbedBridge) return;
  window.__atlasEmbedBridge = true;

  var last = -1;
  function contentHeight() {
    var b = document.body;
    var n = 0;
    var i, c;
    for (i = 0; i < b.children.length; i++) {
      c = b.children[i];
      // 只量随文档流排版的元素：固定定位的抽屉、遮罩、提示条的高度跟视口走，算进去会让高度永远等于嵌入框当前高度
      if (!c.offsetHeight || /^(fixed)$/.test(getComputedStyle(c).position)) continue;
      n = Math.max(n, c.getBoundingClientRect().bottom + window.scrollY);
    }
    var bs = getComputedStyle(b);
    n += (parseFloat(bs.paddingBottom) || 0) + (parseFloat(bs.marginBottom) || 0);
    return Math.ceil(n);
  }
  function report() {
    var n = contentHeight();
    if (n !== last) { last = n; parent.postMessage({ __paintHeight: n }, '*'); }
  }
  function schedule() {
    requestAnimationFrame(report);
    setTimeout(report, 80);
    setTimeout(report, 400);
    setTimeout(report, 1500);
  }

  window.addEventListener('resize', schedule);
  window.addEventListener('load', schedule);
  // 页面里的页签切换、展开折叠、搜索过滤都会改变高度
  if (document.body && 'MutationObserver' in window) {
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true });
  }
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d) return;
    if (d.__paintAsk) { schedule(); return; }
    if (d.__paintTab) {
      var t = document.querySelector('[data-tab="tab-' + d.__paintTab + '"]');
      if (t) t.click();
      window.scrollTo(0, 0);
    }
  });
  schedule();
})();
