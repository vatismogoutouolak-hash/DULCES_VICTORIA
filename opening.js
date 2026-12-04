(() => {
  const isHome = hash => !hash || hash === '#accueil';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  let closingTimer;
  let revealTimer;
  let frame;

  const close = () => {
    clearTimeout(closingTimer);
    clearTimeout(revealTimer);
    cancelAnimationFrame(frame);
    root.classList.remove('brand-opening-active','brand-opening-reveal');
  };

  const open = () => {
    if (reducedMotion.matches || root.classList.contains('brand-opening-active')) return;
    root.classList.add('brand-opening-active');
    // Let the page through if the animation assets do not load.
    closingTimer = setTimeout(close,5000);
  };

  document.addEventListener('animationstart',event => {
    if (event.animationName !== 'opening-mark' || !root.classList.contains('brand-opening-active')) return;
    frame = requestAnimationFrame(() => {
      revealTimer = setTimeout(() => root.classList.add('brand-opening-reveal'),1320);
    });
  });
  document.addEventListener('animationend',event => {
    if (event.animationName === 'opening-exit' && event.target.matches('.brand-opening')) close();
  });
  document.addEventListener('click',event => {
    if (event.target.closest('.opening-skip')) { close(); return; }
    const link = event.target.closest('a[href="#accueil"]');
    if (!link || !isHome(location.hash) || event.defaultPrevented ||
        event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const menu = document.querySelector('.menu[aria-expanded="true"]');
    if (menu) menu.click();
    window.scrollTo({top:0,behavior:'instant'});
    open();
  });
  document.addEventListener('keydown',event => {
    if (event.key === 'Escape' && root.classList.contains('brand-opening-active')) close();
  });
  reducedMotion.addEventListener('change',event => { if (event.matches) close(); });
  window.addEventListener('hashchange',() => {
    if (isHome(location.hash)) open();
    else close();
  });
  window.addEventListener('pageshow',event => {
    if (event.persisted && isHome(location.hash)) { close(); open(); }
  });

  // This script runs in the head, before the homepage can be painted.
  if (isHome(location.hash)) open();
})();
