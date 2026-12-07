// Applies the saved Light / Dark / System choice before the page is first painted. It is a
// classic script in <head>, before the stylesheet, so it runs first; the page's CSP forbids
// inline scripts, so it is its own file. Same rule as web/src/theme.ts (pinned by
// web/src/theme-boot.test.ts). No imports: it must run on its own.
(function () {
  var STORAGE_KEY = 'llm-gateway.theme';
  var stored = null;
  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    stored = null; // storage blocked: follow the device (System)
  }
  var followDevice = stored !== 'light' && stored !== 'dark';
  var deviceIsDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  var dark = followDevice ? deviceIsDark : stored === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
