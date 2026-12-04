/* Tempo Flow - shared depth polish behaviour (9 Nov 2026)
   One settled reveal per card and a gentle wash drift. No loops.
   Everything is skipped under prefers-reduced-motion. */
(function () {
  var reduce = false;
  try { reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  if (reduce) return;

  var fine = false;
  try { fine = matchMedia('(pointer: fine)').matches; } catch (e) {}

  var SELECTOR = '.tp-card,.tp-panel,.tp-tier,.tp-promise li';

  function reveal(el) {
    el.classList.remove('tp-polish-wait');
    el.classList.add('tp-polish-in');
  }

  var cards = [].slice.call(document.querySelectorAll(SELECTOR));
  var pending = [];

  cards.forEach(function (el) {
    var r = el.getBoundingClientRect();
    if (r.top < innerHeight * 0.55 || r.height === 0) return;
    el.classList.add('tp-polish-wait');
    pending.push(el);
  });

  if ('IntersectionObserver' in window && pending.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target;
        var i = pending.indexOf(el);
        if (i > -1) pending.splice(i, 1);
        el.style.animationDelay = (Math.min(i, 3) * 70) + 'ms';
        el.style.willChange = 'opacity, transform';
        reveal(el);
        io.unobserve(el);
        setTimeout(function () { el.style.willChange = ''; }, 400);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    pending.forEach(function (el) { io.observe(el); });
  } else {
    pending.forEach(reveal);
  }

  setTimeout(function () { pending.forEach(reveal); pending = []; }, 2500);

  if (!fine) return;

  var washes = [].slice.call(document.querySelectorAll('.tp-wash-a,.tp-wash-b,.tp-wash-c,.tp-wash-d'));
  if (!washes.length) return;

  var raf = 0, mx = 0, my = 0;
  addEventListener('pointermove', function (e) {
    mx = (e.clientX / innerWidth) * 2 - 1;
    my = (e.clientY / innerHeight) * 2 - 1;
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      washes.forEach(function (el, i) {
        var d = i === 2 ? 3.5 : i === 1 ? 5 : 6;
        el.style.transform = 'translate3d(' + (mx * d).toFixed(2) + 'px,' + (my * d).toFixed(2) + 'px,0)';
      });
    });
  }, { passive: true });
})();
