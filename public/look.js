// Raku's look before the first paint (claude/raku-light-mode-plan.md, LM1, LM16; claude/raku-dark-mode-plan.md, DM5):
// index.html loads this first in <head>, as a file because the page's policy allows only Raku's own scripts. It puts the
// saved Look, Light style and Dark style (or the device's setting, Clear and Bisque) on <html> for src/style.css, and
// sets color-scheme and the two theme-color lines, so the page never shows the wrong look first. src/look.js does the
// same once Raku runs; test/look.test.mjs keeps the two alike.
(function () {
  var THEMES = { bisque: '#e4dccf', porcelain: '#dee1e6', celadon: '#dae2de', washi: '#efe6cf', smoke: '#26211d', clear: '#e7e6e4' };
  var DARK_THEMES = { bisque: '#26211d', porcelain: '#1b1d1f', celadon: '#1d211f', washi: '#252018', smoke: '#26211d', clear: '#1c1c1b' };
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var look = null, style = null, dark = null;
  try {
    look = localStorage.getItem('raku-look'); style = localStorage.getItem('raku-light-style'); dark = localStorage.getItem('raku-dark-style');
  } catch (e) { /* the defaults */ }
  if (look !== 'light' && look !== 'dark') look = 'device';
  if (!has(THEMES, style)) style = 'clear';
  if (!has(DARK_THEMES, dark)) dark = 'bisque';
  var deviceLight = false;
  try { deviceLight = matchMedia('(prefers-color-scheme: light)').matches; } catch (e) { /* dark */ }
  var mode = look === 'light' || (look === 'device' && deviceLight) ? 'light' : 'dark';
  var shown = mode === 'light' ? THEMES[style] : DARK_THEMES[dark];
  var root = document.documentElement;
  root.setAttribute('data-look', mode);
  root.setAttribute('data-light', style);
  root.setAttribute('data-dark', dark);
  var scheme = document.querySelector('meta[name="color-scheme"]');
  if (scheme) scheme.setAttribute('content', mode);
  var metas = document.querySelectorAll('meta[name="theme-color"]');
  for (var i = 0; i < metas.length; i++) {
    var isLight = /light/.test(metas[i].getAttribute('media') || '');
    metas[i].setAttribute('content', look === 'device' ? (isLight ? THEMES[style] : DARK_THEMES[dark]) : shown);
  }
})();
