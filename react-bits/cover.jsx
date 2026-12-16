import React from 'react';
import { createRoot } from 'react-dom/client';
import DitherVeil from './DitherVeil.jsx';
import './cover.css';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const mobile = matchMedia('(max-width: 700px)');
const main = document.querySelector('#main');
let active;
class Fallback extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}
function sync() {
  const hero = main?.querySelector(':scope > .cover-hero');
  const picture = hero?.querySelector('.cover-image');
  const img = picture?.querySelector('img');
  const src = mobile.matches ? (picture?.querySelector('source')?.srcset || img?.src) : img?.src;
  if (active && (active.hero !== hero || active.src !== src || reduced.matches || !src || hero.hidden)) {
    active.root.unmount();
    active.host.remove();
    active = undefined;
  }
  if (active || reduced.matches || !hero || !src || hero.hidden) return;
  // Keep the original photograph available when WebGL is unsupported.
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2') || probe.getContext('webgl');
  if (!gl) return;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const host = document.createElement('div');
  host.className = 'cover-dither';
  host.setAttribute('aria-hidden','true');
  host.setAttribute('data-cms-exclude','');
  picture.after(host);
  const root = createRoot(host);
  active = { hero, host, root, src };
  root.render(<Fallback><DitherVeil src={src} fit="cover" pattern="floyd" pixelSize={2}
    inkColor="#120f17" paperColor="#f4f1ea" revealRadius={200} softness={0.6} linger={1} /></Fallback>);
}
if (main) {
  new MutationObserver(sync).observe(main, {childList:true, subtree:true, attributes:true, attributeFilter:['src','srcset','hidden']});
  reduced.addEventListener('change',sync);
  mobile.addEventListener('change',sync);
  sync();
}
