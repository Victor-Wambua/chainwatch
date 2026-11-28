(function () {
  'use strict';
  // copy buttons
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-copy]');
    if (t) {
      var v = t.getAttribute('data-copy');
      var done = function () { var old = t.textContent; t.textContent = 'Copied'; setTimeout(function () { t.textContent = old; }, 1200); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(done, function () {});
      else { var ta = document.createElement('textarea'); ta.value = v; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (x) {} ta.remove(); }
    }
    if (e.target.closest && e.target.closest('[data-print]')) window.print();
    var pb = e.target.closest && e.target.closest('[data-paste]');
    if (pb && navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (t) { var i = document.getElementById(pb.getAttribute('data-paste')); if (i) { i.value = t.trim(); i.dispatchEvent(new Event('input')); i.focus(); } }, function () {});
    }
  });
  // "/" focuses search
  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(tag)) { var q = document.getElementById('gq'); if (q) { e.preventDefault(); q.focus(); } }
  });
  // theme toggle (per-viewer convenience; storage may be unavailable)
  var btn = document.getElementById('themeBtn');
  function applyTheme(t) { if (t) document.documentElement.setAttribute('data-theme', t); if (btn) btn.setAttribute('aria-pressed', String(t === 'dark')); }
  try { applyTheme(localStorage.getItem('cw-theme')); } catch (x) {}
  if (btn) btn.addEventListener('click', function () {
    var cur = document.documentElement.getAttribute('data-theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    var next = cur === 'dark' ? 'light' : 'dark'; applyTheme(next); try { localStorage.setItem('cw-theme', next); } catch (x) {}
  });
  // keyboard access to horizontally scrolling tables: a scroll region must be focusable and named; add a visible hint
  function scrollRegions() {
    document.querySelectorAll('.tw').forEach(function (el, i) {
      var over = el.scrollWidth > el.clientWidth + 1;
      var cap = el.querySelector('caption'); var h = el.previousElementSibling;
      if (over && !el.hasAttribute('tabindex')) {
        el.setAttribute('tabindex', '0'); el.setAttribute('role', 'region');
        el.setAttribute('aria-label', (cap ? cap.textContent : (h && /^H[1-6]$/.test(h.tagName) ? h.textContent : 'Table')) + ' (scrolls sideways)');
        var p = document.createElement('p'); p.className = 'scroll-hint'; p.id = 'sh' + i; p.textContent = 'This table is wider than the screen. Scroll sideways to see every column.';
        el.parentNode.insertBefore(p, el);
      }
    });
  }
  scrollRegions(); window.addEventListener('resize', scrollRegions);
  // printed reports include the collapsed "Evidence and limits" text; restore the previous state afterwards
  var opened = [];
  window.addEventListener('beforeprint', function () { opened = []; document.querySelectorAll('details:not([open])').forEach(function (d) { d.open = true; opened.push(d); }); });
  window.addEventListener('afterprint', function () { opened.forEach(function (d) { d.open = false; }); opened = []; });
  // client-side early warning for secret-looking input. The server enforces the same rule and never stores the value.
  function looksSecret(v) {
    v = (v || '').trim();
    if (/^[0-9a-fA-F]{64}$/.test(v)) return true;
    var words = v.toLowerCase().split(/[^a-z]+/).filter(Boolean);
    return words.length >= 12 && !/0x/.test(v) && words.length <= 24 && v.indexOf(' ') > -1;
  }
  document.querySelectorAll('input[data-keyguard]').forEach(function (inp) {
    inp.addEventListener('input', function () {
      var w = document.getElementById('keywarn'); if (!w) return;
      if (looksSecret(inp.value)) { w.hidden = false; w.textContent = 'This looks like a private key or recovery phrase. ChainWatch never needs it. Clear this field and do not paste it anywhere.'; w.className = 'secret-warn'; }
      else { w.hidden = true; w.textContent = ''; }
    });
  });
})();
