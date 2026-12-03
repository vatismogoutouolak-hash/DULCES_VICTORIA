(() => {
  if (!['','#accueil'].includes(location.hash) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    if (sessionStorage.getItem('dulces-opening-v2') === 'shown') return;
    sessionStorage.setItem('dulces-opening-v2','shown');
  } catch { /* Storage can be unavailable in private browsing. */ }

  const root = document.documentElement;
  root.classList.add('brand-opening-active');
  let closingTimer;
  let revealTimer;
  const reveal = () => root.classList.add('brand-opening-reveal');
  const start = event => {
    if (event.animationName !== 'opening-mark' || !event.target.matches('.opening-mark')) return;
    document.removeEventListener('animationstart',start);
    requestAnimationFrame(() => {
      if (root.classList.contains('brand-opening-active')) revealTimer = setTimeout(reveal,1320);
    });
  };
  document.addEventListener('animationstart',start);
  const close = () => {
    clearTimeout(closingTimer);
    clearTimeout(revealTimer);
    root.classList.remove('brand-opening-active','brand-opening-reveal');
    document.querySelector('.brand-opening')?.remove();
    window.removeEventListener('hashchange',close);
    document.removeEventListener('keydown',onEscape);
    document.removeEventListener('animationstart',start);
  };
  const onEscape = event => { if (event.key === 'Escape') close(); };
  window.addEventListener('hashchange',close,{once:true});
  document.addEventListener('keydown',onEscape);

  document.addEventListener('DOMContentLoaded',() => {
    if (!root.classList.contains('brand-opening-active')) return;
    const opening = document.querySelector('.brand-opening');
    if (!opening) { close(); return; }
    opening.querySelector('button').addEventListener('click',close);
    opening.addEventListener('animationend',event => {
      if (event.target === opening) close();
    });
  },{once:true});

  // A bounded wait keeps the site available even if an asset fails to load.
  closingTimer = setTimeout(close,5000);
})();
