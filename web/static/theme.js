// 主题切换（浅/暗）：localStorage 记住选择，未选过则跟随系统；
// 座舱是跨域 iframe（8090），localStorage 不共享，靠 postMessage 同步给它。
(function () {
  var KEY = 'nb-theme';
  var mq = window.matchMedia('(prefers-color-scheme: dark)');
  function chosen() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function isDark() { var c = chosen(); return c ? c === 'dark' : mq.matches; }
  function syncFrames() {
    document.querySelectorAll('iframe').forEach(function (f) {
      try { f.contentWindow.postMessage({ type: 'nb-theme', dark: isDark() }, '*'); } catch (e) {}
    });
  }
  function apply() {
    document.documentElement.classList.toggle('dark', isDark());
    syncFrames();
  }
  window.nbTheme = {
    isDark: isDark,
    apply: apply,
    toggle: function () {
      try { localStorage.setItem(KEY, isDark() ? 'light' : 'dark'); } catch (e) {}
      apply();
    },
  };
  if (mq.addEventListener) mq.addEventListener('change', function () { if (!chosen()) apply(); });
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (m && m.type === 'nb-theme-query') syncFrames();
  });
  apply();
})();
