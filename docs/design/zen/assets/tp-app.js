/* Tempo Flow - shared app screen engine (9 Nov 2026)
   i18n, review strip, layout, drawer, mascot slot and the five states.
   Every string comes from the page's own window.TF_I18N. */
(function () {
  var params = new URLSearchParams(window.location.search);
  var lang = params.get('lang') === 'he' ? 'he' : 'en';
  var state = params.get('state') || 'default';
  var width = params.get('w') || '';
  var dyslexia = params.get('font') === 'dyslexia';
  var I18N = window.TF_I18N || { en: {}, he: {} };

  var shell = document.getElementById('shell');
  var scrim = document.getElementById('scrim');

  function t(key) { return (I18N[lang] && I18N[lang][key]) || ''; }

  function applyLanguage() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
    Array.prototype.forEach.call(document.querySelectorAll('[data-i18n]'), function (el) {
      var key = el.getAttribute('data-i18n');
      if (I18N[lang] && I18N[lang][key] !== undefined) el.textContent = I18N[lang][key];
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-i18n-aria]'), function (el) {
      var key = el.getAttribute('data-i18n-aria');
      if (I18N[lang] && I18N[lang][key] !== undefined) el.setAttribute('aria-label', I18N[lang][key]);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-i18n-ph]'), function (el) {
      var key = el.getAttribute('data-i18n-ph');
      if (I18N[lang] && I18N[lang][key] !== undefined) el.setAttribute('placeholder', I18N[lang][key]);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-state-link]'), function (el) {
      var s = el.getAttribute('data-state-link');
      el.setAttribute('href', '?state=' + s + '&lang=' + lang);
      if (s === state) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-width-link]'), function (el) {
      el.setAttribute('href', '?state=' + state + '&lang=' + lang + '&w=' + el.getAttribute('data-width-link'));
      if (el.getAttribute('data-width-link') === width) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-lang-link]'), function (el) {
      el.setAttribute('href', '?state=' + state + '&lang=' + el.getAttribute('data-lang-link'));
      if (el.getAttribute('data-lang-link') === lang) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
    });
  }

  function updateLayout() {
    var narrow = width === '390' || window.innerWidth <= 1023;
    var phone = width === '390' || document.body.getAttribute('data-surface') === 'mobile' || window.innerWidth <= 767;
    shell.setAttribute('data-narrow', narrow ? 'true' : 'false');
    shell.setAttribute('data-phone', phone ? 'true' : 'false');
  }

  function openDrawer() {
    shell.setAttribute('data-drawer', 'open');
    var btn = document.getElementById('menu-btn');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    if (scrim) scrim.hidden = false;
  }
  function closeDrawer() {
    shell.setAttribute('data-drawer', 'closed');
    var btn = document.getElementById('menu-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (scrim) scrim.hidden = true;
  }

  function fillMascots() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-mascot-art]'), function (el) {
      if (el.firstElementChild) return;
      var name = el.getAttribute('data-mascot-art') || 'steady';
      var tpl = document.getElementById('mascot-' + name);
      if (tpl) el.appendChild(tpl.content.cloneNode(true));
    });
  }

  function showState(s) {
    var content = document.getElementById('content');
    var loading = document.getElementById('state-loading');
    var empty = document.getElementById('state-empty');
    var error = document.getElementById('state-error');
    var offline = document.getElementById('offline');
    if (content) content.hidden = false;
    if (loading) loading.hidden = true;
    if (empty) empty.hidden = true;
    if (error) error.hidden = true;
    if (offline) offline.hidden = true;
    if (s === 'loading' && loading) { content.hidden = true; loading.hidden = false; }
    else if (s === 'empty' && empty) { content.hidden = true; empty.hidden = false; }
    else if (s === 'error' && error) { content.hidden = true; error.hidden = false; }
    else if (s === 'offline' && offline) { offline.hidden = false; }
  }

  function toast(text) {
    var el = document.getElementById('toast');
    if (!el) return;
    var msg = el.querySelector('[data-toast-text]');
    if (msg) msg.textContent = text;
    el.hidden = false;
    window.clearTimeout(el._h);
    el._h = window.setTimeout(function () { el.hidden = true; }, 3200);
  }
  window.tpToast = toast;

  document.addEventListener('DOMContentLoaded', function () {
    applyLanguage();
    updateLayout();
    window.addEventListener('resize', updateLayout);
    fillMascots();
    showState(state);

    var menu = document.getElementById('menu-btn');
    if (menu) menu.addEventListener('click', function () {
      if (shell.getAttribute('data-drawer') === 'open') closeDrawer(); else openDrawer();
    });
    if (scrim) scrim.addEventListener('click', closeDrawer);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeDrawer();
    });

    Array.prototype.forEach.call(document.querySelectorAll('.tp-seg'), function (seg) {
      seg.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b || !seg.contains(b)) return;
        Array.prototype.forEach.call(seg.querySelectorAll('button'), function (x) { x.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', 'true');
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-retry]'), function (btn) {
      btn.addEventListener('click', function () {
        showState('default');
        toast(t('state.retried') || 'Loaded.');
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('.tp-switch input'), function (input) {
      input.addEventListener('change', function () {
        var word = input.parentNode.querySelector('.tp-switch-word');
        if (word) word.textContent = input.checked ? (t('switch.on') || 'On') : (t('switch.off') || 'Off');
      });
    });

    if (width) document.body.setAttribute('data-w', width);
    if (dyslexia) document.documentElement.setAttribute('data-dyslexia', 'on');
    applyLanguage();
    updateLayout();
  });
})();
