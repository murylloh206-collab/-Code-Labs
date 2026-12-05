// Páginas legais: entrada dos blocos ao rolar (onde o CSS não faz sozinho) e índice que acompanha a leitura.
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cssScroll = window.CSS && CSS.supports && CSS.supports('animation-timeline: view()');
  if (!cssScroll && !reduce && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('js-rv');
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('.rv').forEach(function (el) { io.observe(el); });
  }
  // progresso de leitura (navegadores sem animation-timeline)
  var prog = document.querySelector('.prog');
  if (prog && !(window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()'))) {
    var upd = function () { var h = document.documentElement; var max = h.scrollHeight - h.clientHeight; prog.style.transform = 'scaleX(' + (max > 0 ? h.scrollTop / max : 0) + ')'; };
    window.addEventListener('scroll', upd, { passive: true }); upd();
  }
  // índice: destaca a seção que está na tela
  var links = Array.prototype.slice.call(document.querySelectorAll('.toc a[href^="#"]'));
  if (links.length && 'IntersectionObserver' in window) {
    var map = {}; links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    var io2 = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { links.forEach(function (a) { a.classList.remove('on'); }); var a = map[e.target.id]; if (a) a.classList.add('on'); } });
    }, { rootMargin: '-30% 0px -60% 0px' });
    Object.keys(map).forEach(function (id) { var el = document.getElementById(id); if (el) io2.observe(el); });
  }
  var y = document.getElementById('ano'); if (y) y.textContent = String(new Date().getFullYear());
})();
