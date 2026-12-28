// All primary links work without JavaScript. Filtering happens entirely on this page.
(() => {
  const one = s => document.querySelector(s);
  const menu = one('.mobile-nav');
  function closeMenu() { if (menu) menu.open = false; }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
  document.addEventListener('click', ev => {
    const link = ev.target.closest('a');
    if (link || !menu?.contains(ev.target)) closeMenu();
    if (!link) return;
    if (link.hash === '#find-tale') one('#find-tale')?.focus();
    if (link.origin === location.origin && link.pathname.startsWith('/posts/') && link.pathname !== location.pathname) {
      const entry = link.dataset.entry || (link.closest('article.post') ? 'next_story' : 'collection');
      logEvent('select_tale', {entry, story:link.pathname.split('/').pop()});
    }
    if (link.closest('sup.footnote-ref')) logEvent('read_note');
  });
  function logEvent(name, params = {}) {
    if (location.hostname === 'cathaytales.com' && typeof window.gtag === 'function') {
      window.gtag('event', name, params);
    }
  }
  document.addEventListener('toggle', e => {
    if(e.target.open && e.target.matches('.original-text')) logEvent('read_source');
  }, true);

  const search = one('#find-tale');
  if (search) {
    const book = one('#book-filter'), length = one('#length-filter'), more = one('#more-tales');
    const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
    const cards = [...document.querySelectorAll('#catalog article')].map(el => ({
      el, text:fold(el.dataset.terms), minutes:Number(el.dataset.duration), series:el.dataset.series
    }));
    let limit = 12;
    function filter(reset = true) {
      if(reset) limit = 12;
      const terms = fold(search.value).split(/\s+/);
      let n = 0;
      for(const c of cards) {
        const size = c.minutes <= 5 ? 'short' : c.minutes <= 12 ? 'medium' : 'long';
        const match = (!length.value || length.value === size) && (!book.value || book.value === c.series) &&
          terms.every(word => c.text.includes(word));
        c.el.hidden = !match || ++n > limit;
      }
      more.hidden = n <= limit;
      one('#result-count').textContent = n ? 'Showing '+Math.min(n,limit)+' of '+n+(n === 1 ? ' tale' : ' tales') : 'No matches. Try another title or clear the filters.';
    }
    more.addEventListener('click', () => {
      const first = one('#catalog article[hidden]');
      const before = new Set(cards.filter(c => !c.el.hidden));
      limit += 12;
      filter(false);
      if(first) cards.find(c => !c.el.hidden && !before.has(c))?.el.querySelector('a').focus({preventScroll:true});
    });
    one('#clear-search').addEventListener('click', () => {
      search.value = book.value = length.value = '';
      filter(); search.focus();
    });
    search.addEventListener('input', () => filter());
    for (const control of [book,length]) control.addEventListener('change', () => filter());
    one('.archive-controls').hidden = false;
    one('.archive-results').hidden = false;
    filter();
    function target() {
      if (location.hash === '#find-tale') search.focus();
      if (/^#series-[a-z]+$/.test(location.hash)) {
        const group = document.getElementById(location.hash.slice(1));
        if (group) { group.open = true; group.scrollIntoView(); }
      }
    }
    target();
    window.addEventListener('hashchange',target);
  }
  const story = one('.story-body');
  if (story) {
    const tools = document.createElement('div');
    tools.className = 'text-tools';
    tools.innerHTML = '<button type="button" aria-label="Use larger text" aria-pressed="false">Aa</button>';
    story.before(tools);
    const resize = tools.querySelector('button');
    function setLarge(active) {
      story.classList.toggle('large-text', active);
      resize.setAttribute('aria-pressed',String(active));
    }
    try { setLarge(localStorage.getItem('ct-large') === '1'); } catch {}
    resize.addEventListener('click', () => {
      setLarge(!story.classList.contains('large-text'));
      try { localStorage.setItem('ct-large',story.classList.contains('large-text')?'1':'0'); } catch {}
    });
    const bar = document.createElement('div');
    bar.className = 'reading-progress';
    document.body.append(bar);
    // Count time in a visible tab and depth together, once for each story view.
    let visibleMs = 0, started = document.hidden ? null : performance.now();
    let reachedHalf = false, measured = false, timer;
    function checkDepth() {
      clearTimeout(timer);
      if (measured || started === null) return;
      const left = 60000 - visibleMs - (performance.now() - started);
      if (left > 0) timer = setTimeout(checkDepth, Math.ceil(left));
      else if (reachedHalf) {
        measured = true;
        logEvent('story_engaged');
      }
    }
    document.addEventListener('visibilitychange', () => {
      if (started !== null) visibleMs += performance.now() - started;
      started = document.hidden ? null : performance.now();
      checkDepth();
    });
    function progress() {
      const r = story.getBoundingClientRect();
      const fraction = Math.min(1,Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
      if (!reachedHalf && fraction >= 0.5) {
        reachedHalf = true;
        checkDepth();
      }
      bar.style.transform = 'scaleX('+fraction+')';
    }
    window.addEventListener('scroll',progress,{passive:true});
    window.addEventListener('resize',progress);
    progress();
    checkDepth();
  }
})();
