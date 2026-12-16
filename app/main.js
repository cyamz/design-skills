// 入口：读取数据、交给渲染层、启动路由与交互
(function () {
  const A = window.Atlas;
  const D = window.ATLAS_DATA;
  if (!D) return;
  A.render.setData(D);
  A.render.D = D;
  A.ui.init();
  A.search.init();
  A.router.init();
})();
