import React, {useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import BlurText from './BlurText.jsx';
import TiltedCard from './TiltedCard.jsx';
import CountUp from './CountUp.jsx';
import GlareHover from './GlareHover.jsx';
import './premium.css';

const main = document.querySelector('#main');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 700px)');
const mounts = new Map();
let frame;
class Boundary extends React.Component {
  state = { failed:false };
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?null:this.props.children;}
}
function Ready({onReady,children}) {
  useLayoutEffect(()=>{onReady();},[onReady]);
  return children;
}
function clear(node, entry) {
  entry.root.unmount();
  entry.host.remove();
  node.classList.remove('rb-enhanced');
  mounts.delete(node);
}
function island(node, hostClass, element, append=false) {
  if (mounts.has(node)) return;
  const host = document.createElement(append?'span':'div');
  host.className = hostClass;
  host.setAttribute('data-cms-exclude','');
  host.setAttribute('aria-hidden','true');
  append ? node.append(host) : node.after(host);
  const root = createRoot(host);
  mounts.set(node,{root,host});
  const onReady=()=>node.classList.add('rb-enhanced');
  root.render(<Boundary><Ready onReady={onReady}>{element}</Ready></Boundary>);
}
function title(node,hero=false) {
  if(!node || mounts.has(node))return;
  const label=node.textContent.trim().replace(/\s+/g,' ');
  // Preserve intentional words and CMS edits. This default title has a deliberate two-part hierarchy.
  const defaultTitle=hero&&label.replace(/\s/g,'')==='Apprenezàréaliservosgâteauxdefête';
  const render=(text,key)=> <BlurText key={key} text={text} delay={hero?85:65}
      stepDuration={.36} distance={18} blur={6} direction="bottom" trigger={hero?'load':'view'}
      className={key==='accent'?'rb-title-accent':'rb-title-main'} />;
  island(node,hero?'rb-heading rb-hero-heading':'rb-heading rb-section-heading',
    defaultTitle?<>{render('Apprenez à réaliser','main')}{render('vos gâteaux de fête','accent')}</>:render(label,'main'));
}
function image(hero){
  const picture=hero.querySelector('.cover-image');
  if(!picture||mounts.has(picture))return;
  const img=picture.querySelector('img');
  if(!img)return;
  const source=picture.querySelector('source');
  const url=narrow.matches?(source?.srcset||img.src):img.src;
  island(picture,'rb-cover-media',<TiltedCard imageSrc={url} altText="" containerHeight="100%" containerWidth="100%"
    imageHeight="100%" imageWidth="100%" rotateAmplitude={6} scaleOnHover={1.025} smoothness={.8}
    glare={.18} glareColor="#ffe8bd" shadow={.25} radius="var(--dv-photo-radius)" parallax={.35}
    showTooltip={false} flipOnClick={false} gyroscope={false} intro={true} introDelay={.15}/>);
}
function facts(section){
  if(!section)return;
  section.classList.add('facts-in-view');
  for(const [i,node] of [...section.querySelectorAll('dd')].entries()){
    if(mounts.has(node))continue;
    const label=(node.querySelector('.visually-hidden')?.textContent||node.textContent).trim();
    const match=label.match(/^(.*?)(\d+)([^\d]*)$/);
    if(!match)continue;
    // Leave the original text available to assistive technology and preserve the real numbers.
    const [,prefix,total,suffix]=match;
    island(node,'rb-counter',<CountUp from={0} to={Number(total)} prefix={prefix} suffix={suffix}
      mode="count" duration={1.55} delay={i*.13} trigger="view"/>,false);
  }
}
function courseCard(link){
  if(mounts.has(link))return;
  const img=link.querySelector('img');
  if(!img)return;
  island(link,'rb-course-glare',<GlareHover width="100%" height="100%" borderRadius="0px" glareColor="#fff4d6"
    glareOpacity={.28} glareSize={34} variant="sheen" transitionDuration={850} rimGlint={false}
    style={{position:'absolute',inset:0,border:0}} />,true);
}
function sync(){
  for(const [node,entry] of mounts)if(!node.isConnected||reduced.matches)clear(node,entry);
  if(reduced.matches||!main||document.documentElement.classList.contains('brand-opening-active'))return;
  const hero=main.querySelector(':scope > .cover-hero:not([hidden])');
  if(!hero)return;
  image(hero);
  title(hero.querySelector('#cover-title'),true);
  facts(main.querySelector('.home-facts:not([hidden])'));
  main.querySelectorAll('.preview-showcase h2,.preview-featured .head h2,#testimonials-title').forEach(el=>title(el));
  main.querySelectorAll('.preview-featured .course-card .card-image').forEach(courseCard);
}
function schedule(){cancelAnimationFrame(frame);frame=requestAnimationFrame(sync);}
if(main){
  document.documentElement.classList.add('dv-premium-ready');
  new MutationObserver(schedule).observe(main,{childList:true});
  new MutationObserver(schedule).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
  reduced.addEventListener('change',schedule);
  narrow.addEventListener('change',()=>{for(const [node,entry] of mounts)if(node.matches('.cover-image'))clear(node,entry);schedule();});
  schedule();
}
