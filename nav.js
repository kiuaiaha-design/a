/* Sommaire latéral : met en évidence la section visible.
   En mode aperçu (une seule page HTML), gère aussi la navigation entre pages. */
(() => {
  const preview = document.body.dataset.preview === '1';
  let observer;
  function spy(root){
    if (observer) observer.disconnect();
    const links = root.querySelectorAll('.toc a'); if (!links.length) return;
    const map = new Map(); links.forEach(a => map.set(a.getAttribute('href').slice(1), a));
    observer = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting){ links.forEach(l => l.classList.remove('on')); const a = map.get(e.target.id); if (a) a.classList.add('on'); }
    }), { rootMargin:'-30% 0px -60% 0px' });
    root.querySelectorAll('.blk').forEach(s => observer.observe(s));
    links[0].classList.add('on');
  }
  if (!preview){ spy(document); return; }
  const views = [...document.querySelectorAll('.view')];
  function show(name, id){
    const v = document.getElementById('v-'+name) || views[0];
    views.forEach(x => x.hidden = x !== v);
    document.body.dataset.page = v.id.slice(2);
    spy(v);
    const t = id && v.querySelector('#'+id);
    if (t) t.scrollIntoView(); else window.scrollTo(0,0);
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]'); if (!a) return;
    const m = a.getAttribute('href').match(/^(\w+)\.html(?:#(\w+))?$/);
    if (m){ e.preventDefault(); history.replaceState(null,'','#'+m[1]); show(m[1], m[2]); }
    else if (a.getAttribute('href')[0]==='#'){ e.preventDefault(); const t=a.closest('.view').querySelector(a.getAttribute('href')); if(t) t.scrollIntoView(); }
  });
  show((location.hash||'#index').slice(1));
})();
