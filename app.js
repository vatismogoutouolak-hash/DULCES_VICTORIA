import * as backend from './backend.js';
import {applyEditorialPage, applyGlobalContent, mountSiteEditor, readEditorialPage, readStudentReviews, reviewCountries, validatedCourseRating, updateCountdown} from './site-editor.js';
const $=(s,r=document)=>r.querySelector(s);const main=$('#main'),modal=$('#modal'),content=$('#modal-content');let currentUser=null,admin=false,adminCheckFailed=false,authLoading=true,ready=false,lastFocus=null,filter='all',search='';
const studentRoute = () => location.hash === '#inscription' || /^#espace(?:\/|$)/.test(location.hash);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const genoises=['Génoise classique','Génoise au chocolat','Génoise à l’eau','Génoise au beurre'];
export const courses=[{id:'chantilly',number:'01',category:'cakes',title:'Gâteau fait en chantilly avec décoration de pâte à sucre',short:'Des bases simples pour vos premiers gâteaux et des finitions qui font la différence.',image:'photo-1578985545062-69928b1d9587',alt:'Gâteau d’anniversaire décoré à la crème',groups:[['4 types de génoise',genoises],['3 types de chantilly',['Chantilly classique','Chantilly au chocolat','Chantilly stable, résistante à la chaleur']],['Décoration',['Décorer un gâteau en chantilly avec de la pâte à sucre']]],count:8},{id:'creme-au-beurre',number:'02',category:'cakes',title:'Le gâteau d’anniversaire à la crème au beurre',short:'Apprenez à réaliser vos génoises et à travailler trois crèmes au beurre pour des créations soignées.',image:'photo-1535141192574-5d4897c12636',alt:'Gâteau à étages décoré avec soin',groups:[['4 types de génoise',genoises],['3 types de crème au beurre',['Crème au beurre américaine','Crème au beurre à la meringue suisse','Crème au beurre au chocolat blanc, résistante à la chaleur, pour faciliter le transport']]],count:7},{id:'gateaux-en-pot',number:'03',category:'commerce',title:'Gâteaux en pot & biscuits',short:'Des recettes accessibles pour préparer une offre gourmande et démarrer votre activité avec un petit budget.',image:'photo-1499636136210-6f4ee915583e',alt:'Cookies aux pépites de chocolat',groups:[['Les gâteaux',['Génoise classique','Génoise au chocolat','Gâteau red velvet']],['Les crèmes',['Chantilly classique','Chantilly au chocolat','Chantilly en poudre','Crème au fromage pour le red velvet']],['Montage & biscuits',['Sirop et montage des cups','Biscuits au beurre','Cookies aux pépites de chocolat','Madeleines']]],count:11},{
  id:'buches-et-biscuits', number:'04', category:'commerce', title:'Bûches et biscuits',
  short:'Réalisez une bûche à la vanille, une bûche au chocolat et trois recettes de biscuits.',
  image:'photo-1499636136210-6f4ee915583e', alt:'Biscuits de Noël décorés par Dulces Victoria',
  groups:[['Les bûches',['Bûche à la vanille','Bûche au chocolat']],['Les biscuits',['Biscuits aux 3 ingrédients','Biscuits fourrés','Biscuits de Noël']]],
  count:5, hasFreePreview:false
}];
// Durations measured from the video files or complete HLS playlists.
const lessonCatalog = {
  chantilly: [
    ['introduction','Introduction',60], ['genoise-classique','Génoise classique',912],
    ['genoise-au-chocolat','Génoise au chocolat',668], ['genoise-a-l-eau','Génoise à l’eau',478],
    ['genoise-au-beurre','Génoise au beurre',499], ['chantilly-classique','Chantilly classique',1683],
    ['chantilly-au-chocolat','Chantilly au chocolat',1226], ['chatilly-ferme','Chantilly ferme',1100]
  ],
  'creme-au-beurre': [
    ['introduction','Introduction',60], ['genoise-classique','Génoise classique',912],
    ['genoise-au-chocolat','Génoise au chocolat',668], ['genoise-a-l-eau','Génoise à l’eau',478],
    ['genoise-au-beurre','Génoise au beurre',499], ['creme-au-beurre-americaine','Crème au beurre américaine',919],
    ['creme-au-beurre-meringue-suisse','Crème au beurre à la meringue suisse',1416],
    ['creme-au-beurre-resistante-beton','Crème au beurre résistante à la chaleur',1076]
  ],
  'gateaux-en-pot': [
    ['module-3-introduction','Introduction',121], ['module-3-gateau-red-velvet','Gâteau red velvet',1238],
    ['module-3-cup-au-chocolat','Cup au chocolat',1238], ['module-3-cup-aux-3-laits','Cup aux trois laits',1458],
    ['module-3-cup-cafe','Cup au café',884], ['module-3-conclusion-cup','Conclusion',289],
    ['bonus-biscuits-au-beurre','Biscuits au beurre',905], ['bonus-cookies-aux-pepites-de-chocolat','Cookies aux pépites de chocolat',660]
  ],
  'buches-et-biscuits': [
    ['buche-a-la-vanille','Bûche à la vanille',1906],
    ['buche-au-chocolat','Bûche au chocolat',1563],
    ['biscuits-aux-3-ingredients','Biscuits aux 3 ingrédients',730],
    ['biscuits-fourres','Biscuits fourrés',1342],
    ['biscuits-de-noel','Biscuits de Noël',4891]
  ]
};
function formatDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours && `${hours} h`, minutes && `${minutes} min`, seconds % 60 && `${seconds % 60} s`].filter(Boolean).join(' ');
}
function courseDuration(c) {
  return formatDuration(lessonCatalog[c.id].reduce((total, lesson) => total + lesson[2], 0));
}
function initialCatalog() {
  return courses.map(c => ({
    id:c.id,
    course:{ title:c.title, description:c.short, category:c.category, level:'Débutant',
      duration:courseDuration(c), price:coursePrice(c.id), image:new URL(studentPhoto(c),location.origin).href, status:'published' },
    lessons:lessonCatalog[c.id].map(([videoAssetId, title, seconds], order) => ({
      title, videoAssetId, order:order+1, module:c.title, duration:formatDuration(seconds)
    }))
  }));
}
const photo=(id,w=1000)=>`https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;
function toast(t){$('#toast').textContent=t;$('#toast').style.display='block';setTimeout(()=>$('#toast').style.display='none',6000)}
function openModal(html){lastFocus=document.activeElement;content.innerHTML=html;modal.showModal();setTimeout(()=>content.querySelector('input,button,a')?.focus(),0)}
modal.querySelector('.close').onclick=()=>modal.close();modal.addEventListener('close',()=>lastFocus?.focus());modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}});
const unavailable='<div class="notice">Les inscriptions en ligne seront ouvertes après activation de la plateforme. Vous pouvez déjà consulter tous les programmes.</div>';
const chantillyTest = await fetch('/api/config', {cache:'no-store', signal:AbortSignal.timeout(4000)})
  .then(async response => response.ok && (await response.json()).chantillyTest === true)
  .catch(() => false);
const coursePrice = id => id === 'chantilly' ? (chantillyTest ? 100 : 19990) : 9990;
const priceText = id => coursePrice(id).toLocaleString('fr-FR') + ' FCFA';
const accessLabel = 'Accès 12 mois · Paiement unique';
const priceSummary = chantillyTest ? 'Le module 1 (chantilly) est au tarif de test de 100 FCFA. Les modules 2, 3 et 4 coûtent 9 990 FCFA chacun au lieu de 19 990 FCFA.' : 'Le module 1 coûte 19 990 FCFA ; les modules 2, 3 et 4 coûtent 9 990 FCFA chacun au lieu de 19 990 FCFA.';
function priceMarkup(id) {
  const details = coursePrice(id) === 100 ? '<span class="tag">Tarif test</span>' : id === 'chantilly' ? '<del>50 000 FCFA</del><span class="tag">−60 %</span>' : '<del>19 990 FCFA</del><span class="tag">−50 %</span>';
  return `<div class="course-price" data-cms-exclude><strong>${priceText(id)}</strong>${details}</div>`;
}
const ratingNumber = new Intl.NumberFormat('fr-FR', {maximumFractionDigits:2});
function courseReviewData(course) {
  return readEditorialPage(publishedSiteContent, `formation/${course.id}`);
}
function reviewLink(course) {
  const message=encodeURIComponent(`Bonjour Dulces Victoria, je souhaite partager mon avis sur la formation « ${course.title} ».`);
  return `https://wa.me/240555250967?text=${message}`;
}
function courseStars(average) {
  const starPath = 'M12 2.8l2.84 5.75 6.34.92-4.59 4.48 1.09 6.32L12 17.29l-5.68 2.98 1.09-6.32-4.59-4.48 6.34-.92L12 2.8z';
  const icon = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${starPath}"/></svg>`;
  const stars = Array.from({length:5}, (_, index) => {
    const fill = Math.max(0, Math.min(1, average - index)) * 100;
    return `<span class="course-star">${icon}<span class="course-star-fill" style="--star-fill:${fill}%">${icon}</span></span>`;
  }).join('');
  return `<span class="course-stars" aria-hidden="true">${stars}</span>`;
}
function courseRating(course,reviews) {
  const {rating: input}=courseReviewData(course);
  const rating=reviews.length
    ? {average:reviews.reduce((sum,entry)=>sum+entry.score,0)/reviews.length,count:reviews.length}
    : validatedCourseRating(input);
  const label=rating ? `<strong aria-label="${ratingNumber.format(rating.average)} sur 5">${ratingNumber.format(rating.average)}/5</strong>
    <span>${ratingNumber.format(rating.count)} avis</span>`
    : `<a class="text-link" href="${reviewLink(course)}" target="_blank" rel="noopener noreferrer">Donner mon avis</a>`;
  return `<div class="course-rating" data-cms-exclude>${courseStars(rating?.average ?? 0)}${label}</div>`;
}
function studentReview(review,compact=false) {
  const location=reviewCountries[review.country];
  const flag=review.country ? [...review.country].map(letter=>String.fromCodePoint(letter.charCodeAt(0)+127397)).join('') : '';
  const avatar=review.photo
    ? `<img src="${escape(review.photo)}" alt="" width="36" height="36" loading="lazy">`
    : `<span class="review-avatar" aria-hidden="true">${escape([...review.name][0].toLocaleUpperCase('fr'))}</span>`;
  const quote=compact && review.quote.length>160 ? review.quote.slice(0,159).trimEnd()+'…' : review.quote;
  return `<figure class="student-review">
    ${!compact && review.creationPhoto ? `<img class="review-creation" src="${escape(review.creationPhoto)}" alt="Réalisation de ${escape(review.name)}" loading="lazy" decoding="async" width="400" height="280">` : ''}
    <figcaption>${avatar}<span><strong>${escape(review.name)}</strong>
      ${location ? `<small><span aria-hidden="true">${flag}</span> ${location}</small>` : ''}${review.course ? `<small>Module ${Number(review.course.number)} · ${escape(review.course.title)}</small>` : ''}</span></figcaption>
    <blockquote>${escape(quote)}</blockquote>
    ${compact ? '' : `<div class="course-rating">${courseStars(review.score)} <span>${ratingNumber.format(review.score)}/5</span></div>`}
  </figure>`;
}
function courseTestimonials(course) {
  const reviews=readStudentReviews(courseReviewData(course).reviews);
  return `<section class="container section course-testimonials" data-cms-exclude aria-label="Avis des élèves">
    <div class="head"><h2>${reviews.length ? 'Avis des élèves' : 'Partagez votre expérience'}</h2><a class="btn outline small" href="${reviewLink(course)}" target="_blank" rel="noopener noreferrer">Partager mon expérience</a></div>
    ${reviews.length ? `<div class="student-reviews-grid">${reviews.map(review=>studentReview(review)).join('')}</div>` : '<p class="meta">Vous avez suivi cette formation ? Partagez votre expérience avec l’école.</p>'}
  </section>`;
}
function card(c) {
  const reviews=readStudentReviews(courseReviewData(c).reviews);
  return `<article class="card course-card">
    <a class="card-image" href="#formation/${c.id}" aria-label="Découvrir ${escape(c.title)}">
      <img src="${studentPhoto(c)}" alt="${c.hasFreePreview === false ? c.alt : 'Création Dulces Victoria'}" loading="lazy" decoding="async" width="800" height="560">
    </a>
    <div class="card-body">
      <div class="course-card-labels"><span class="course-module">Module ${Number(c.number)}</span><span>Débutant</span></div>
      <h3><a href="#formation/${c.id}">${c.title}</a></h3>
      ${courseRating(c,reviews)}
      ${reviews.length ? studentReview(reviews[0],true) : ''}
      <p class="lifetime-label" data-cms-exclude>${accessLabel}</p>
      <div class="card-bottom">${priceMarkup(c.id)}
        <a class="btn small course-card-link" href="#formation/${c.id}">Voir la formation <span aria-hidden="true">→</span></a>
      </div>
    </div>
  </article>`;
}
function catalog(home=false){return `<section class="section container"><div class="head"><div><p class="eyebrow">FORMATIONS VIDÉO</p><h2>Apprendre la pâtisserie</h2></div><p>Quatre modules vidéo pour débuter en pâtisserie. Découvrez le programme de chaque formation.</p></div>${home?'':`<div class="catalog-tools"><div class="filters" role="group" aria-label="Catégories"><button class="filter active" data-filter="all" aria-pressed="true">Toutes les formations</button><button class="filter" data-filter="cakes" aria-pressed="false">Gâteaux d’anniversaire</button><button class="filter" data-filter="commerce" aria-pressed="false">Pots, bûches et biscuits</button></div><input class="search" type="search" aria-label="Rechercher une formation" placeholder="Rechercher une formation…"></div>`} ${home ? `<div class="course-chooser" data-cms-exclude><h3>Que voulez-vous apprendre à réaliser ?</h3><div>${courses.map((c,i)=>`<a class="btn outline small" href="#formation/${c.id}">${courseChoices[i]}</a>`).join('')}</div></div>` : ''}
<div class="cards" id="catalog"${home ? ' tabindex="0" role="region" aria-label="Cartes des formations"' : ''}>${courses.map(card).join('')}</div>${home?learningPath():''}<p class="meta" style="margin-top:20px">Programme validé · Photos d’illustration. Accès aux vidéos après validation.</p></section>`}
const creations = [
  ['biscuits-noel','Biscuits décorés de Noël','Biscuits de Noël glacés et décorés à la main.',1280,960],
  ['buches-noel','Bûches de Noël','Deux bûches festives avec décor chocolat et blanc.',1254,1254],
  ["bouquet-rose", "Bouquet rose et ivoire", "Un gâteau d’anniversaire ivoire coiffé de sphères roses et d’un bouquet de fleurs.", 750, 1000],
  ["licorne-doree", "Licorne dorée", "Une corne dorée et des rosettes roses et ivoire pour un anniversaire sur le thème de la licorne.", 1003, 1080],
  ["desserts-en-pot", "Assortiment de desserts en pot", "Des desserts individuels aux couches contrastées, présentés en pots transparents.", 940, 948],
  ["pots-chocolat", "Desserts en pot au chocolat", "Des portions individuelles aux nuances chocolat, avec un décor de crème et de miettes.", 899, 1080],
  ["atelier-piece-florale", "Pièce florale en atelier", "Une réalisation Dulces Victoria en atelier, avec des fleurs en relief et un anneau doré.", 808, 1080],
  ["noeud-ivoire", "Anniversaire perlé", "Un gâteau aux tons nude et ivoire, ponctué de perles et habillé d’un grand nœud.", 988, 917],
  ["ruban-rouge", "Rouge et ruban ivoire", "Un gâteau rouge avec un nœud ivoire, des perles et une inscription dorée.", 742, 1080],
  ["rose-et-bleu", "Baby shower rose et bleu", "Un gâteau de baby shower avec des roses bicolores et un décor sculpté.", 968, 1080],
  ["petites-voitures", "Petites voitures et nuages", "Un gâteau bleu ciel avec des voitures, des nuages et un chiffre personnalisable.", 750, 1000],
  ['0031', 'Mariage ivoire et or', 'Un gâteau à étages ivoire avec initiales dorées, décor floral et figurine de mariés.', 570, 960],
  ['0041', 'Couronne et roses', 'Une couronne dorée, des roses poudrées et un médaillon encadrent le nombre de votre anniversaire.', 658, 930],
  ['0030', 'Guitare électrique', 'Une guitare rouge et blanche sculptée en gâteau, avec manche, cordes et détails noirs.', 960, 567],
  ['0027', 'Anniversaire ivoire et perles', 'Deux étages ivoire avec perles, lettrage doré et voilage décoratif pour un anniversaire.', 590, 960],
  ['0028', 'Anniversaire fleuri', 'Un grand chiffre décoré d’orchidées roses et un cadeau doré sur une base aux nuances mauves.', 709, 960],
  ['0036', 'Anniversaire pop', 'Un gâteau rose et rectangulaire, orné d’étoiles et de visuels pour une fête sur le thème de la K-pop.', 960, 770],
  ['0039', 'Couronne bleu et or', 'Une pièce ronde bleu ciel, parée de rangées de perles et surmontée d’une couronne dorée.', 960, 808],
  ['0040', 'Stade de football', 'Une maquette de stade en gâteau avec tribunes bleues et détails de façade, pensée pour les passionnés de football.', 960, 689],
  ['0043', 'Burger en trompe-l’œil', 'Un gâteau sculpté en burger géant avec pain au sésame, garnitures colorées et superposition réaliste.', 886, 955],
  ['0044', 'Bouquet brun et or', 'Un bouquet de roses dans les tons chocolat, avec drapé, petites touches dorées et ruban à la base.', 704, 960],
  ['0045', 'Pièce commémorative', 'Un grand gâteau rectangulaire avec bordure blanche, tricolore et chiffres commémoratifs.', 960, 704],
  ['0048', 'Anniversaire féerique', 'Un gâteau à étages aux couleurs pastel, avec un personnage et un chiffre personnalisable.', 652, 960],
  ["stade-blaugrana", "Stade de football aux tribunes colorées", "Gâteau sculpté en stade de football, avec tribunes, pelouse et décor aux couleurs blaugrana.", 960, 601],
  ["mariage-rose-ivoire", "Mariage rose et ivoire", "Pièce montée aux étages ivoire, ornée de roses pâles, de dentelle et de rubans roses.", 578, 960],
  ["parfum-fleuri", "Parfum fleuri", "Gâteau rectangulaire décoré en flacon de parfum, fleurs multicolores et arabesques ivoire.", 843, 960],
  ["licorne-arc-en-ciel", "Licorne arc-en-ciel", "Gâteau rose aux crinières pastel, étoiles dorées et arc-en-ciel.", 767, 960],
  ["ordinateur", "Ordinateur en trompe-l’œil", "Gâteau personnalisé évoquant un ordinateur portable, présenté en emballage cadeau.", 848, 960],
  ["sac-couture", "Sac couture en trompe-l’œil", "Gâteau à étages inspiré d’un sac de mode, avec motifs bruns et détails dorés.", 676, 960],
  ["corset-noir-or", "Corset noir et or", "Gâteau sculpté en corset noir, avec rosettes dorées et détails décoratifs.", 809, 902],
  ["anniversaire-cameroun", "Anniversaire aux couleurs du Cameroun", "Gâteau bleu et tricolore avec le nombre 50, présenté en emballage cadeau.", 639, 960],
  ["banque-trompe-oeil", "Gâteau sur le thème de la banque", "Création à étages inspirée de l’univers bancaire, avec décor de billets et de cartes.", 943, 960],
  ["coeur-rose", "Cœur rose à étages", "Gâteau rose en forme de cœur avec bordures cannelées, perles et petits nœuds.", 671, 863],
];

const creationCategories = [
  ['all','Toutes'],
  ['anniversaire','Anniversaires',['bouquet-rose','licorne-doree','noeud-ivoire','ruban-rouge','petites-voitures','0041','0030','0027','0028','0036','0039','0040','0043','0044','0048','stade-blaugrana','parfum-fleuri','licorne-arc-en-ciel','ordinateur','sac-couture','corset-noir-or','anniversaire-cameroun','banque-trompe-oeil','coeur-rose']],
  ['mariage','Mariages et cérémonies',['atelier-piece-florale','0031','rose-et-bleu','0045','mariage-rose-ivoire']],
  ['desserts','Desserts en pot',['desserts-en-pot','pots-chocolat']],
  ['noel','Bûches et biscuits',['biscuits-noel','buches-noel']]
];

function creationFilters(id) {
  return `<div class="creation-filters" role="group" aria-label="Filtrer les créations" data-cms-exclude>
    ${creationCategories.map(([key,label])=>`<button class="filter" type="button" data-creation-filter="${key}" aria-controls="${id}" aria-pressed="${key==='all'}">${label}</button>`).join('')}
  </div>`;
}

function showCreation(id) {
  const item=creations.find(creation=>creation[0]===id);
  if (!item) return;
  const [,name,description,width,height]=item;
  const image=`/creations/gateau-${id}.webp`;
  const course=courses.find(entry=>studentPhoto(entry)===image);
  openModal(`<div class="creation-detail"><h2 id="modal-title">${escape(name)}</h2>
    <img src="${image}" alt="${escape(name)}" width="${width}" height="${height}">
    <p>${escape(description)}</p>
    ${course ? `<a class="btn small" href="#formation/${course.id}">Voir le module ${Number(course.number)} →</a>` : ''}
  </div>`);
}

function pastryGallery(headingTag = 'h2'){
  const full = headingTag === 'h1';
  const featured = full ? creations : creations.slice(0, 3);
  const cards = featured.map(([id, name, description, width, height]) => {
    const image = `/creations/gateau-${id}.webp`;
    const message = encodeURIComponent(`Bonjour Dulces Victoria, je souhaite un devis pour une réalisation inspirée de votre création « ${name} ». Pouvez-vous me renseigner ?`);
    return `
      <article class="card creation-card" data-creation-item="${id}">
        <a class="creation-photo" data-creation-preview="${id}" href="${image}" target="_blank" rel="noopener noreferrer" aria-label="Agrandir la photo de la création ${escape(name)}">
          <img src="${image}" alt="${escape(name)}" loading="lazy" decoding="async" width="${width}" height="${height}">
        </a>
        <div class="card-body">
          <h3>${escape(name)}</h3>
          <p>${escape(description)}</p>
          <a class="btn outline small" href="https://wa.me/240555250967?text=${message}" target="_blank" rel="noopener noreferrer" aria-label="Demander un devis sur WhatsApp pour ${escape(name)}">Demander un devis sur WhatsApp</a>
        </div>
      </article>`;
  }).join('');

  return `<section class="container section pastry-gallery" aria-labelledby="creations-title">
    <div class="head">
      <${headingTag} id="creations-title">Nos créations pâtissières</${headingTag}>
      <p>Découvrez des gâteaux réalisés par Dulces Victoria en Guinée équatoriale. Choisissez une création et contactez-nous pour l’adapter à votre événement.</p>
    </div>
    ${creationFilters('creation-grid')}
    <div class="cards creation-grid" id="creation-grid">${cards}</div>
    ${full ? '' : '<a class="btn creation-more" href="#creations">Voir toutes nos créations</a>'}
  </section>`;
}

function showcase() {
  const thumbnails = new Set(['bouquet-rose','licorne-doree','desserts-en-pot','ruban-rouge','rose-et-bleu','petites-voitures','pots-chocolat']);
  // Split each category across both rows while keeping the total balanced.
  const rows=[[],[]];
  for (const [, ,ids] of creationCategories.slice(1)) {
    for (const item of creations.filter(([id])=>ids.includes(id))) rows[rows[0].length<=rows[1].length?0:1].push(item);
  }
  // Interleave the categories and alternate historic and new photographs.
  const ordering=new Map(creations.map(([id],i)=>[id,i]));
  rows.forEach(row=>row.sort((a,b)=>ordering.get(a[0])-ordering.get(b[0])));
  function line(row,index) {
    const tiles=row.map(([id,name])=>`<figure data-creation-item="${id}">
      <button type="button" data-creation-preview="${id}" aria-label="Agrandir ${escape(name)}">
        <img src="/creations/${thumbnails.has(id)?'apercu':'gateau'}-${id}.webp" alt="" width="210" height="204" loading="lazy" decoding="async">
      </button></figure>`).join('');
    return `<div class="showcase-window" data-gallery-direction="${index===0?1:-1}" tabindex="0" aria-label="Photos des créations, ligne ${index+1}">
      <div class="preview-showcase-track"><div>${tiles}</div><div class="showcase-repeat" aria-hidden="true" data-cms-exclude>${tiles.replaceAll('<button type="button"','<button type="button" tabindex="-1"')}</div></div>
    </div>`;
  }
  return `<section class="preview-showcase" aria-labelledby="showcase-title">
    <div class="container showcase-heading head">
      <div><p class="eyebrow">Dulces Victoria</p><h2 id="showcase-title">Nos créations</h2></div>
      <a class="btn outline small" href="#creations">Voir toutes nos créations →</a>
    </div>
    <div class="container">${creationFilters('creations-strip')}</div>
    <div class="showcase-rows" id="creations-strip">${rows.map(line).join('')}</div>
    <div class="container showcase-controls" data-cms-exclude>
      <button class="btn outline small" type="button" data-gallery-step="-1" aria-controls="creations-strip" aria-label="Créations précédentes">←</button>
      <button class="btn outline small preview-pause" aria-controls="creations-strip" type="button" hidden>Mettre le défilement en pause</button>
      <button class="btn outline small" type="button" data-gallery-step="1" aria-controls="creations-strip" aria-label="Créations suivantes">→</button>
    </div>
  </section>`;
}
const courseGoals = {
  chantilly:['Préparer des génoises de différentes textures','Réaliser une chantilly classique, au chocolat ou ferme','Monter un gâteau d’anniversaire à la chantilly'],
  'creme-au-beurre':['Préparer les génoises pour un gâteau à étages','Travailler la crème au beurre américaine et celle à la meringue suisse','Choisir une crème au beurre plus ferme pour la finition'],
  'gateaux-en-pot':['Préparer un gâteau red velvet et des desserts en pot','Varier les pots au chocolat, aux trois laits ou au café','Préparer des biscuits au beurre et des cookies'],
  'buches-et-biscuits':['Réaliser une bûche à la vanille et une bûche au chocolat','Préparer des biscuits aux trois ingrédients','Réaliser des biscuits fourrés et des biscuits de Noël']
};
const courseChoices=['Gâteau à la chantilly','Gâteau à la crème au beurre','Desserts en pot et biscuits','Bûches et biscuits'];
function learningPath() {
  return `<div class="learning-path" data-cms-exclude>
    <h3>Comment suivre une formation ?</h3>
    <ol><li>Consultez le programme du module</li><li>Réglez le module sur Gliiz</li><li>Suivez les leçons après validation</li></ol>
    <a class="text-link" href="#faq">Questions sur les formations →</a>
  </div>`;
}
function discoveryGuide(course) {
  return `<a class="text-link" download="fiche-decouverte-${course.id}.pdf" href="/fiches/fiche-decouverte-${course.id}.pdf">Télécharger la fiche découverte (PDF)</a>`;
}
function home(){
  const reviews=courses.flatMap(course=>readStudentReviews(courseReviewData(course).reviews).slice(0,2).map(review=>({...review,course})));
  return `<section class="cover-hero" aria-labelledby="cover-title">
    <picture class="cover-image">
      <source media="(max-width: 700px)" srcset="/cover-mobile.webp?v=rose-20261218">
      <img src="/cover.webp?v=rose-20261218" alt="Gâteau à deux étages en forme de cœur, décoré de chantilly rose" width="671" height="863" fetchpriority="high">
    </picture>
    <div class="container cover-content">
      <p class="eyebrow">Dulces Victoria · Guinée équatoriale</p>
      <h1 id="cover-title">La pâtisserie, <em>une histoire de cœur.</em></h1>
      <p class="hero-intro">Apprenez les gestes qui font la différence, même avec le matériel de votre cuisine. Des formations vidéo pas à pas, à votre rythme et accessibles pendant 12 mois.</p>
      <div class="actions cover-actions">
        <a class="btn light" href="#formations">Découvrir les formations</a>
        <a class="btn cover-secondary" href="#creations">Voir nos créations</a>
      </div>
    </div>
  </section>
  <section class="home-facts" aria-label="Dulces Victoria en chiffres">
    <dl class="container">
      <div><dt>Expérience en pâtisserie</dt><dd>Plus de 15 ans</dd></div>
      <div><dt>Formations vidéo</dt><dd>${courses.length} modules</dd></div>
      <div data-cms-exclude><dt>Leçons par module, contenus communs inclus</dt><dd>${Object.values(lessonCatalog).flat().length} leçons</dd></div>
    </dl>
  </section>
  ${showcase()}
  ${founder()}
  <div class="pastry-training preview-featured">${catalog(true)}</div>
  <section class="home-countdown" aria-labelledby="countdown-title" data-home-countdown hidden>
    <div class="container home-countdown-grid">
      <div>
        <p class="eyebrow">Formations Dulces Victoria</p>
        <h2 id="countdown-title">Fin de l’offre de lancement</h2>
        <p>Découvrez les quatre modules et réglez celui de votre choix sur Gliiz.</p>
        <a class="btn" href="#formations">Voir les programmes</a>
      </div>
      <div data-cms-exclude>
        <div class="countdown-time" role="timer" aria-label="Temps restant avant la fin de l’offre">
          <div><span data-countdown-unit>00</span><small>Heures</small></div>
          <div><span data-countdown-unit>00</span><small>Minutes</small></div>
          <div><span data-countdown-unit>00</span><small>Secondes</small></div>
        </div>
        <p class="countdown-date" data-countdown-caption>Jusqu’au <time data-countdown-date></time><span> · Heure de Guinée équatoriale</span></p>
      </div>
    </div>
  </section>
  <section class="container section" aria-labelledby="testimonials-title">
    <div class="head"><div><p class="eyebrow">Témoignages</p><h2 id="testimonials-title">${reviews.length ? 'Ce que disent nos étudiants' : 'Partagez votre expérience'}</h2></div></div>
    ${reviews.length ? `<div class="student-reviews-grid" data-cms-exclude>${reviews.map(review=>studentReview(review)).join('')}</div>` : `<p>Dites-nous quel module vous avez suivi et quelles recettes ou techniques vous avez pu reproduire.</p>`}
    <a class="btn outline" href="#contact">Partager mon expérience</a>
  </section>`;
}
function founder(){return `<section class="founder-section" aria-labelledby="founder-title" data-cms-exclude>
  <div class="container founder-grid">
    <figure class="founder-photo"><img src="/creations/gateau-atelier-piece-florale.webp" alt="Ronine Wakeu dans son atelier de pâtisserie, auprès de sa création florale" loading="lazy" width="803" height="1080"></figure>
    <div class="founder-copy"><p class="eyebrow">Rencontrez votre formatrice</p><h2 id="founder-title">La passion se partage, <em>le savoir-faire se transmet.</em></h2>
      <p>La pâtisserie est avant tout une histoire de cœur. J’ai commencé avec très peu de moyens, une cuisine modeste et du matériel simple. C’est pourtant avec ces outils que j’ai appris à maîtriser les textures et à sublimer les saveurs. Ma détermination et ma soif d’apprendre ont transformé mes premiers pas en une véritable aventure professionnelle.</p>
      <p>Aujourd’hui, je souhaite vous transmettre ce savoir. La magie ne réside pas dans les équipements coûteux, mais dans la compréhension du geste et la passion que l’on y met. Mes formations vous accompagnent pas à pas, en partant de ce que vous avez déjà sous la main, pour aller vers la maîtrise technique et réaliser des créations dont vous serez fières.</p>
      <blockquote>Vous avez le cœur, j’ai la méthode. Ensemble, faisons de votre quotidien une aventure gourmande.</blockquote>
      <p class="founder-signature">Ronine Wakeu <small>Fondatrice de Dulces Victoria</small></p>
      <a href="#formations" class="btn">Découvrir mes formations →</a>
    </div>
  </div></section>`;}
function method(){return `<section class="method"><img src="${photo('photo-1488477181946-6428a0291777',1100)}" loading="lazy" width="1000" height="1000" alt="Dessert aux fruits et à la crème"><div class="method-copy"><p class="eyebrow">LA MÉTHODE DULCES VICTORIA</p><h2>Apprenez le geste.<br><em>Comprenez le résultat.</em></h2><p>Une approche progressive pour acquérir des bases utiles, travailler les textures et réaliser vos propres créations.</p><div class="steps">${[['01','Des fondations solides','Génoises, chantilly, crèmes : commencez par les préparations essentielles.'],['02','Des gestes à pratiquer','Reproduisez les techniques et entraînez-vous à votre rythme.'],['03','Vos créations prennent forme','Du gâteau d’anniversaire aux biscuits, construisez votre répertoire gourmand.']].map(x=>`<div class="step"><b>${x[0]}</b><div><strong>${x[1]}</strong><p>${x[2]}</p></div></div>`).join('')}</div><a href="#formations" class="btn light">Trouver mon module →</a></div></section>`}
function cta(){return `<section class="cta"><div class="container"><div><h2>Votre prochaine création<br><em>commence ici.</em></h2><p>Découvrez le programme qui vous ressemble.</p></div><a class="btn" href="#formations">Choisir ma formation ↗</a></div></section>`}
const title=(label,heading,intro='')=>`<div class="container page-title"><p class="eyebrow">${label}</p><h1>${heading}</h1>${intro?`<p>${intro}</p>`:''}</div>`;
function coursePage(c) {
  const lessons = lessonCatalog[c.id];
  const request = `<button class="btn" data-enroll="${c.id}">Payer ${priceText(c.id)}</button>`;
  const catalogLink = '<a class="text-link" href="#formations">← Toutes les formations</a>';
  return `${c.hasFreePreview === false ? '' : `<section class="container course-preview" aria-labelledby="preview-title" data-cms-exclude>
    ${catalogLink}
    <div class="course-preview-heading">
      <p class="eyebrow">Module ${Number(c.number)} · Aperçu gratuit</p>
      <h2 id="preview-title">Introduction à la formation</h2>
    </div>
    <video class="course-preview-video" controls controlsList="nodownload noremoteplayback" disablepictureinpicture disableremoteplayback playsinline preload="none" poster="${studentPhoto(c)}" aria-labelledby="preview-title" src="/intros/${c.id}.mp4"></video>
  </section>`}
  <section class="container section course-intro">
    <div>${c.hasFreePreview === false ? catalogLink : ''}<p class="eyebrow">Module ${c.number} · Débutant</p><h1>${c.title}</h1><p>${c.short}</p>
      <ul class="course-facts"><li>${lessons.length} leçons vidéo</li><li>${courseDuration(c)}</li><li>En français</li><li data-cms-exclude>Accès 12 mois</li></ul>
      ${c.hasFreePreview === false ? '<p class="meta" data-cms-exclude>Aucune introduction gratuite n’est publiée pour ce module. Consultez le programme et les objectifs avant de vous inscrire.</p>' : ''}
      <p class="lifetime-label" data-cms-exclude>${accessLabel}</p><div class="actions">${request}<button class="btn outline" type="button" data-view-program>Voir le programme ↓</button></div>
    </div>
    <img src="${studentPhoto(c)}" alt="${c.hasFreePreview === false ? c.alt : 'Création Dulces Victoria'}" width="1100" height="800" fetchpriority="high">
  </section>
  <section class="container section course-detail" id="course-program" aria-label="Programme de la formation">
    <div>
      <div class="course-outcomes" data-cms-exclude>
        <h2>Ce que vous saurez faire</h2>
        <ul>${courseGoals[c.id].map(goal=>`<li>${goal}</li>`).join('')}</ul>
        ${discoveryGuide(c)}
      </div>
      <h2 tabindex="-1" id="course-program-title">Le programme</h2>
      ${c.groups.map(([group, items], index) => `<details class="lesson-group" ${index===0?'open':''}><summary>${group}</summary><ul>${items.map(item=>`<li>${item}</li>`).join('')}</ul></details>`).join('')}
      <h2 class="video-list-title">Les vidéos du module</h2>
      <ol class="course-video-list">${lessons.map(([, name, seconds])=>`<li><span>${escape(name)}</span><span>${formatDuration(seconds)}</span></li>`).join('')}</ol>
    </div>
    <aside class="panel course-enroll">
      <h2>Rejoindre la formation</h2>${priceMarkup(c.id)}<p class="lifetime-label" data-cms-exclude>${accessLabel}</p><p>Connectez-vous et utilisez la même adresse e-mail sur Gliiz.</p>
      ${request}<p class="meta course-terms">Après confirmation du paiement par Gliiz, votre formation est activée automatiquement. Retrouvez-la dans Mes formations. En cas d’attente, ne payez pas deux fois.</p>
      <div class="course-questions" data-cms-exclude>
        <details><summary>Faut-il déjà savoir pâtisser ?</summary><p>Ce module est conçu pour les débutants.</p></details>
        <details><summary>Quand pourrai-je regarder les leçons ?</summary><p>${c.hasFreePreview === false ? '' : 'L’introduction est accessible dès maintenant. '}Les leçons s’ouvrent dans votre espace étudiant après vérification du paiement.</p></details>
      </div>
    </aside>
  </section>
  ${courseTestimonials(c)}
  <div class="mobile-course-access" data-cms-exclude hidden>
    <span><strong>${priceText(c.id)}</strong>${coursePrice(c.id) === 100 ? 'Tarif test' : (c.id === 'chantilly' ? '<del>50 000 FCFA</del>' : '<del>19 990 FCFA</del>')}</span>${request}
  </div>
  <section class="container section course-related">
    <div class="head"><h2>Découvrez aussi</h2><a class="text-link" href="#formations">Tous les modules →</a></div>
    <div class="cards">${courses.filter(other=>other.id!==c.id).map(card).join('')}</div>
  </section>`;
}
const faqItems=[['Dois-je déjà savoir faire de la pâtisserie ?','Ces quatre modules sont conçus pour les débutants. Ils abordent les préparations de base et des techniques accessibles.'],['Quel module choisir ?','Choisissez le module 1 pour les gâteaux à la chantilly, le module 2 pour les crèmes au beurre et le module 3 pour les gâteaux en pot et les biscuits, ou le module 4 pour les bûches et les biscuits fourrés. Le programme détaillé de chaque module est consultable librement.'],['Comment obtenir l’accès à une formation ?','Connectez-vous et choisissez le bouton de paiement du module. Après paiement, revenez dans votre espace étudiant pour suivre la vérification. Cliquez sur « J’ai payé » uniquement si ce bouton apparaît et si Gliiz a confirmé le paiement. Seuls les contenus publiés et autorisés apparaissent dans votre espace.'],['Quels sont les tarifs et les moyens de paiement ?',priceSummary + ' Le bouton de paiement ouvre Gliiz après connexion. Si le paiement a été interrompu, reprenez-le dans votre espace étudiant. Votre accès s’ouvre après vérification du règlement.'],['Les cours sont-ils déjà disponibles en vidéo ?','Le programme des quatre modules est disponible. Les vidéos seront accessibles dans l’espace étudiant à mesure de leur publication et après validation de votre inscription.'],['Combien de temps puis-je accéder à ma formation ?','Pour tout nouvel achat, accès pendant 12 mois à compter du paiement confirmé, sans renouvellement automatique. Les anciens droits sont conservés.'],['Puis-je apprendre depuis mon téléphone ?','L’interface s’adapte au téléphone, à la tablette et à l’ordinateur. Une connexion Internet est nécessaire pour accéder à votre compte et consulter les vidéos.'],['Une formation garantit-elle des ventes ?','Le module 3 rassemble des recettes adaptées à un projet de petite activité. Les revenus dépendent de vos coûts, de vos prix, de la demande et de votre organisation. Aucun revenu n’est garanti.']];
function faq(){return title('ON VOUS RÉPOND','Un peu de clarté.<br><em>Beaucoup d’envie.</em>')+`<section class="container section" style="padding-top:0;max-width:850px"><div class="faq-list">${faqItems.map(([q,a])=>`<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></section>`}
const googleIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path fill="#4285f4" d="M21.8 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.5a4.7 4.7 0 0 1-2 3v2.6h3.3c2-1.8 3-4.4 3-7.5Z"/><path fill="#34a853" d="M12 22c2.7 0 5-1 6.8-2.3l-3.3-2.6c-.9.6-2.1 1-3.5 1-2.6 0-4.9-1.8-5.7-4.2H3v2.7a10 10 0 0 0 9 5.4Z"/><path fill="#fbbc05" d="M6.3 13.9a6 6 0 0 1 0-3.8V7.4H3a10 10 0 0 0 0 9.2l3.3-2.7Z"/><path fill="#ea4335" d="M12 6c1.5 0 2.9.5 3.9 1.5l2.9-2.8A9.6 9.6 0 0 0 12 2a10 10 0 0 0-9 5.4l3.3 2.7A6 6 0 0 1 12 6Z"/></svg>';
const passwordEye = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/><path class="eye-slash" d="m4 4 16 16"/></svg>';
function profileFields(name = '') {
  const flag = code => String.fromCodePoint(...[...code].map(letter => 127397 + letter.charCodeAt(0)));
  const regions = Object.keys(backend.phoneRegions).sort((a,b)=>backend.regionName(a).localeCompare(backend.regionName(b),'fr'));
  return `<label>Nom complet<input name="name" value="${escape(name)}" autocomplete="name" required maxlength="120"></label>
    <div class="phone-grid">
      <label>Pays et indicatif<select name="country" autocomplete="country" required>
        <option value="" selected disabled>Choisir un pays</option>
        ${regions.map(code=>`<option value="${code}">${flag(code)} ${escape(backend.regionName(code))} (${code}) +${backend.phoneRegions[code][0]}</option>`).join('')}
      </select></label>
      <label>Numéro de téléphone<input name="telephone" type="tel" autocomplete="tel-national" required maxlength="40" placeholder="Numéro national"></label>
    </div>`;
}
let pendingCourse = null;
function finishAuth() {
  modal.close();
  if ((studentRoute() && location.hash !== '#inscription') || ['#admin','#admin-contenu'].includes(location.hash)) render();
  else location.hash = 'espace';
}
function auth(mode = 'login') {
  const signup = mode === 'signup', reset = mode === 'reset';
  openModal(`<p class="eyebrow">ESPACE ÉTUDIANT</p><h2 id="modal-title">${reset?'Réinitialiser mon mot de passe':signup?'Créer mon compte':'Me connecter'}</h2>
    ${!ready?unavailable:''}<div class="auth-tabs"><button data-auth="login" class="${!signup&&!reset?'active':''}">Connexion</button><button data-auth="signup" class="${signup?'active':''}">Créer un compte</button></div>
    ${reset?'':`<button id="google-auth" class="btn outline google-auth" type="button" ${ready?'':'disabled'}>${googleIcon} Continuer avec Google</button><p class="auth-divider">ou avec votre adresse e-mail</p>`}
    <form id="auth-form">${signup?profileFields():''}
    <label>Adresse e-mail<input name="email" type="email" autocomplete="email" required maxlength="254"></label>
    ${reset?'':`<div class="password-row"><label>Mot de passe<input id="student-password" name="password" type="password" autocomplete="${signup?'new-password':'current-password'}" ${signup?'minlength="8"':''} required></label><button class="text-link password-toggle" type="button" aria-controls="student-password" aria-pressed="false" aria-label="Afficher le mot de passe">${passwordEye}</button></div>`}
    <p id="auth-feedback" role="status"></p><button class="btn" type="submit" ${ready?'':'disabled'}>${reset?'Envoyer le lien':signup?'Créer mon compte':'Me connecter'}</button>
    ${!signup&&!reset?'<button type="button" class="text-link" data-auth="reset" style="display:block;margin-top:18px">Mot de passe oublié ?</button>':''}
    <p class="auth-foot">En créant un compte, vous acceptez les <a href="#conditions">conditions d’accès</a> et prenez connaissance de la <a href="#confidentialite">politique de confidentialité</a>.</p></form>`);
  const form = $('#auth-form'), google = $('#google-auth'), feedback = $('#auth-feedback');
  const submit = form.querySelector('[type=submit]');
  const toggle = form.querySelector('.password-toggle');
  if (toggle) toggle.onclick = () => {
    const password = form.elements.password, show = password.type === 'password';
    password.type = show?'text':'password';
    toggle.setAttribute('aria-label', show?'Masquer le mot de passe':'Afficher le mot de passe');
    toggle.setAttribute('aria-pressed', String(show));
  };
  const action = async operation => {
    submit.disabled = true;
    if (google) google.disabled = true;
    feedback.textContent = '';
    try { await operation(); }
    catch (err) { feedback.className = 'error'; feedback.textContent = errorMessage(err); }
    finally { submit.disabled = false; if (google) google.disabled = false; }
  };
  if (google) google.onclick = () => action(async () => { await backend.loginGoogle(); finishAuth(); });
  form.onsubmit = e => {
    e.preventDefault();
    const fields = new FormData(form);
    action(async () => {
      if (reset) {
        await backend.resetPassword(fields.get('email').trim());
        feedback.className = 'success';
        feedback.textContent = 'Si cette adresse correspond à un compte, un lien a été envoyé.';
        return;
      }
      if (signup) await backend.signup(fields);
      else await backend.login(fields.get('email').trim(), fields.get('password'));
      finishAuth();
    });
  };
}
function completeProfile(user) {
  main.innerHTML = title('ESPACE ÉTUDIANT','Compléter mon profil')+`<section class="container section student-profile"><form class="panel"><p>Indiquez votre téléphone et votre pays pour finaliser votre profil étudiant.</p>${profileFields(user.displayName)}<p role="status"></p><button class="btn">Enregistrer mon profil</button> <button type="button" class="text-link" data-logout>Déconnexion</button></form></section>`;
  const form = $('.student-profile form');
  form.onsubmit = async e => {
    e.preventDefault();
    const button = form.querySelector('.btn');
    button.disabled = true;
    try { await backend.saveProfile(new FormData(form)); await student(); }
    catch (err) { form.querySelector('[role=status]').textContent = errorMessage(err); button.disabled = false; }
  };
}
function errorMessage(err){console.error(err?.code||err?.message);const code=err?.code||'';if(code==='course-not-published')return 'Synchronisez les leçons et vérifiez que le module est publié avant de l’autoriser.';if(code==='student-inactive')return 'Le profil étudiant doit être complet et actif.';if(code==='enrollment-missing')return 'Cette commande est introuvable. Actualisez la liste.';if(code==='invalid-profile')return 'Vérifiez votre nom, votre téléphone et votre pays.';if(code==='auth/operation-not-allowed')return 'La connexion Google est momentanément indisponible. Vous pouvez utiliser votre adresse e-mail.';if(/popup-closed|cancelled-popup/.test(code))return 'La fenêtre Google a été fermée.';if(/popup-blocked/.test(code))return 'Autorisez les fenêtres contextuelles pour choisir votre compte Google.';if(/account-exists-with-different-credential/.test(code))return 'Cette adresse est déjà associée à un compte. Connectez-vous avec votre méthode habituelle.';if(/invalid-credential|wrong-password|user-not-found/.test(code))return 'Adresse e-mail ou mot de passe incorrect.';if(/email-already-in-use/.test(code))return 'Cette adresse est déjà utilisée. Connectez-vous ou réinitialisez votre mot de passe.';if(/too-many-requests/.test(code))return 'Trop de tentatives. Réessayez dans quelques instants.';if(/permission-denied|unauthorized/.test(code))return 'Votre compte ne dispose pas de l’autorisation nécessaire.';if(/network/.test(code))return 'Connexion impossible. Vérifiez votre accès à Internet.';return 'Cette opération n’a pas abouti. Réessayez dans quelques instants.'}
function checkoutKey(user,id) { return 'dv:gliiz:' + user.uid + ':' + id; }
function checkoutState(user,id) {
  try { return localStorage.getItem(checkoutKey(user,id)); } catch { return null; }
}
function refreshCheckout() {
  if (location.hash !== '#espace' || !currentUser || authLoading || document.hidden) return;
  if (!courses.some(course => checkoutState(currentUser,course.id))) return;
  if (modal.open && $('#checkout-feedback')) modal.close();
  if (!modal.open) {
    stopWatchingStudent();
    void student();
  }
}
window.addEventListener('pageshow', event => { if (event.persisted) refreshCheckout(); });
document.addEventListener('visibilitychange', refreshCheckout);
document.addEventListener('click',event => {
  if (!event.target.closest('[data-my-courses]')) return;
  const heading = $('#my-courses');
  heading?.focus();
  heading?.scrollIntoView({block:'start'});
});
function trackingPanel(user,course,row) {
  const state = checkoutState(user,course.id);
  if (!state || (row && !hasAccess(row) && row.status !== 'pending')) return '';
  const active = hasAccess(row);
  const automatic = state.startsWith('auto:');
  const ref = /^(?:auto:)?(DV-[A-F0-9]{24})$/.exec(state)?.[1];
  const message = active ? 'Votre formation est accessible dans votre espace étudiant.'
    : automatic ? 'Après le paiement sur Gliiz, revenez ici. Votre accès apparaîtra automatiquement après validation. Si vous avez été débité, ne payez pas à nouveau.'
    : state === 'reported' ? 'L’école vérifie votre règlement. Ne payez pas une deuxième fois.'
    : 'Une fois le paiement validé sur Gliiz, cliquez sur « J’ai payé » sous le module pour le signaler à l’école.';
  return `<aside class="dv-tracking${active ? ' is-ready' : ''}" role="status" data-cms-exclude>
    <p class="eyebrow">${active ? 'Accès confirmé' : 'Vérification en cours'}</p>
    <h2>${escape(course.title)}</h2><p>${message}</p>
    ${ref && !active ? `<small>Référence ${ref}</small>` : ''}
    <div class="actions">${active ? `<a class="btn" href="#espace/${course.id}">Accéder à ma formation →</a>` : '<button class="btn outline small" data-refresh>Actualiser</button>'}
    <button class="text-link" data-my-courses>Mes formations</button></div></aside>`;
}
document.addEventListener('click',async event => {
  const button = event.target.closest('[data-paid]');
  const user = currentUser;
  if (!button || !user || !studentRoute()) return;
  const id = button.dataset.paid;
  if (!courses.some(course => course.id === id) || !/^DV-[A-F0-9]{24}$/.test(checkoutState(user,id))) return;
  button.disabled = true;
  try {
    const row = await backend.requestEnrollment(id);
    if (currentUser !== user) return;
    if (row.status === 'pending') {
      try { localStorage.setItem(checkoutKey(user,id),'reported'); } catch {}
      toast('Paiement signalé. L’école vérifiera le reçu Gliiz avant d’activer votre accès.');
    } else toast('Consultez le statut de votre accès.');
    if (studentRoute()) void student();
  } catch {
    button.disabled = false;
    toast('Signalement indisponible. Ne payez pas à nouveau. Contactez l’école avec votre reçu.');
  }
});
let paymentTab;
let checkoutBusy = false;
const DV_TERMS_VERSION = "2026-12-18-v2";
async function enroll(id, resume = false, clicked = false, termsAccepted = false) {
  if (checkoutBusy) return;
  if (ready && currentUser && !termsAccepted) {
    const course = courses.find(item => item.id === id);
    if (!course || modal.open) return;
    openModal(`<h2 id="modal-title">Vérifier votre commande</h2><p><strong>${escape(course.title)}</strong></p><p>Prix du module : ${priceText(id)}. Paiement unique, sans renouvellement automatique. Accès de 12 mois à compter du paiement confirmé pour tout nouvel achat.</p><p>Vérifiez le montant total et vos informations sur Gliiz avant de valider. Vous pouvez annuler ou corriger votre choix avant le paiement.</p><label style="display:flex;align-items:flex-start;gap:8px;margin:18px 0"><input id="checkout-terms" type="checkbox" required><span>J’ai lu et j’accepte les <a href="#conditions" target="_blank" rel="noopener noreferrer">conditions générales de vente et d’utilisation</a> (version 18 décembre 2026). J’ai pris connaissance de la <a href="#confidentialite" target="_blank" rel="noopener noreferrer">politique de confidentialité</a>.</span></label><button id="checkout-terms-continue" class="btn" type="button" disabled>Continuer vers Gliiz</button>`);
    const accepted = $('#checkout-terms'), next = $('#checkout-terms-continue'), user = currentUser;
    accepted.addEventListener('change', () => { next.disabled = !accepted.checked; });
    next.addEventListener('click', () => {
      if (!accepted.checked || currentUser !== user) return;
      next.disabled = true;
      modal.close();
      void enroll(id,resume,true,true);
    }, {once:true});
    return;
  }
  checkoutBusy = true;
  let tab;
  try {
    if (clicked && currentUser && ready && !modal.open && (resume || !checkoutState(currentUser,id))) {
      try {
        tab = window.open('about:blank','_blank');
        if (tab) {
          tab.opener = null;
          if (tab.opener !== null) throw new Error();
          tab.document.title = 'Dulces Victoria · Paiement';
          tab.document.body.textContent = 'Préparation du paiement sur Gliiz…';
        }
      } catch { tab?.close(); tab = null; }
    }
    await prepareCheckout(id,resume,url => {
      if (tab && !tab.closed) {
        try { tab.location.replace(url); paymentTab={id,user:currentUser}; tab = null; return; } catch {}
      }
      location.assign(url);
    });
  } finally {
    tab?.close();
    checkoutBusy = false;
  }
}
async function prepareCheckout(id, resume, launch) {
  const course = courses.find(item => item.id === id);
  if (!course) return;
  if (!ready) {
    openModal(`<h2 id="modal-title">Les inscriptions se préparent.</h2><p>Le programme est disponible. L’ouverture des inscriptions sera annoncée par DULCES VICTORIA.</p><a href="#contact" class="btn">Informations de contact →</a>`);
    return;
  }
  const user = currentUser;
  if (!user) { pendingCourse = id; auth('signup'); return; }

  const route = location.hash;
  const profile = await backend.getProfile().catch(() => undefined);
  if (currentUser !== user || location.hash !== route) return;
  if (profile === undefined) { toast('Impossible de vérifier votre profil. Réessayez.'); return; }
  if (!profile) {
    pendingCourse = id;
    if (studentRoute()) void student();
    else location.hash = 'espace';
    return;
  }
  if (profile.status !== 'active') {
    toast('Votre profil doit être actif pour payer une formation.');
    return;
  }

  if (modal.open) return;
  openModal(`<h2 id="modal-title">Paiement sur Gliiz</h2><p>${escape(course.title)}</p><p role="status" id="checkout-feedback">Préparation du paiement de ${priceText(id)}…</p>`);
  const feedback = $('#checkout-feedback');
  const valid = () => modal.open && feedback.isConnected && currentUser === user && location.hash === route;
  try {
    const {enrollments} = await backend.getStudentData();
    if (!valid()) return;
    const previous = enrollments.find(row => row.courseId === id);
    const state = checkoutState(user,id);
    if (previous && previous.status !== 'pending') {
      feedback.textContent = hasAccess(previous) ? 'Ce module est déjà accessible dans votre espace étudiant.' : 'Contactez l’école pour vérifier votre accès à ce module.';
      return;
    }
    if (state === 'reported' || ((previous || state) && !resume)) {
      feedback.textContent = 'Consultez votre espace étudiant pour suivre votre paiement et vérifier votre accès. Ne payez pas deux fois.';
      const space = document.createElement('a');
      space.href = '#espace';
      space.className = 'btn';
      space.textContent = 'Mon espace étudiant';
      space.onclick = () => modal.close();
      feedback.after(space);
      return;
    }
    const endpoint = '/api/gliiz?courseId=' + encodeURIComponent(id);
    const headers = {Authorization: 'Bearer ' + await user.getIdToken(), 'X-Enrollment-Id': user.uid + '_' + id, 'X-DV-Terms-Version': DV_TERMS_VERSION};
    if (!valid()) return;
    const response = await fetch(endpoint, {cache:'no-store', headers, signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error();
    const {buy_url, price, currency, reference, automatic} = await response.json();
    const url = new URL(buy_url);
    if (!/^DV-[A-F0-9]{24}$/.test(reference) || url.origin !== 'https://www.gliiz.com' ||
        !/^\/buy\/[a-f0-9-]{36}$/i.test(url.pathname) || url.search !== '?ref=' + reference ||
        url.username || url.password || url.hash || currency !== 'XAF' || price !== coursePrice(id) || (price === 100 && automatic !== true)) throw new Error();
    if (!valid()) return;
    localStorage.setItem(checkoutKey(user,id),automatic === true ? 'auto:' + reference : reference);
    modal.close();
    history.replaceState(history.state,'','#espace');
    window.scrollTo(0,0);
    stopWatchingStudent();
    void student();
    launch(url.href);
  } catch {
    if (valid()) feedback.textContent = 'Paiement indisponible. Si vous avez déjà payé, ne recommencez pas. Contactez l’école avec votre reçu.';
  }
}
let verifiedCourses = new Set();
let stopStudentEnrollments;
let studentEnrollmentUser;
function enrollmentFingerprint(rows) {
  return JSON.stringify(rows.map(row => [row.id, row.status, row.expiresAt?.toMillis?.() ?? null]).sort((a,b) => a[0].localeCompare(b[0])));
}
function stopWatchingStudent() {
  verifiedCourses.clear();
  stopStudentEnrollments?.();
  stopStudentEnrollments = undefined;
  studentEnrollmentUser = undefined;
}
async function connectStudentEnrollments(user, initial) {
  if (studentEnrollmentUser === user) return;
  stopWatchingStudent();
  studentEnrollmentUser = user;
  let fingerprint = enrollmentFingerprint(initial);
  try {
    const unsubscribe = await backend.watchStudentEnrollments(rows => {
      if (studentEnrollmentUser !== user || currentUser !== user) return;
      const active = new Set(rows.filter(hasAccess).map(row => row.courseId));
      const changed = courses.some(c => checkoutState(user,c.id) && active.has(c.id) !== verifiedCourses.has(c.id));
      verifiedCourses = active;
      if(paymentTab?.user===user && active.has(paymentTab.id)){

        paymentTab=null;
        try { window.focus(); } catch {}
        document.title='Accès confirmé · Dulces Victoria';
      }
      const next = enrollmentFingerprint(rows);
      if (next === fingerprint && (!changed || location.hash !== '#espace')) return;
      fingerprint = next;
      clearPlayer();
      toast('Vos accès de formation ont été mis à jour.');
      void student();
    }, () => toast('Actualisez votre espace pour vérifier vos accès.'));
    if (studentEnrollmentUser === user && currentUser === user) stopStudentEnrollments = unsubscribe;
    else unsubscribe();
  } catch { if (studentEnrollmentUser === user) stopWatchingStudent(); }
}
const studentPhotos = {chantilly:'petites-voitures', 'creme-au-beurre':'licorne-doree', 'gateaux-en-pot':'desserts-en-pot','buches-et-biscuits':'biscuits-noel'};
const studentPhoto = course => studentPhotos[course.id]
  ? `/creations/gateau-${studentPhotos[course.id]}.webp`
  : photo(course.image);
const hasAccess = enrollment => enrollment?.status === 'active' &&
  (!enrollment.expiresAt || enrollment.expiresAt.toMillis() > Date.now());
const lessonLink = (id, lesson) => `#espace/${id}/${encodeURIComponent(lesson.id)}`;
const playable = lesson => Boolean(lesson.videoAssetId || lesson.videoPath);

function studentCard(course, enrollment, completed) {
  const allowed = hasAccess(enrollment);
  const count = lessonCatalog[course.id].length;
  const state = checkoutState(currentUser,course.id);
  const automaticRef = /^auto:(DV-[A-F0-9]{24})$/.exec(state)?.[1];
  const started = /^DV-[A-F0-9]{24}$/.test(state);
  const status = allowed ? 'Accès autorisé' : ({pending:'Vérification en attente',revoked:'Accès retiré',active:'Accès expiré'})[enrollment?.status];
  const action = allowed
    ? `<a class="btn small" href="#espace/${course.id}">Accéder à ma formation →</a>`
    : !enrollment && !state ? `<button class="btn small" data-enroll="${course.id}">Payer ${priceText(course.id)}</button>`
    : state === 'reported' && enrollment?.status === 'pending' ? '<p class="meta">Paiement signalé. Attendez la vérification de l’école. Ne payez pas à nouveau.</p>'
    : !enrollment || enrollment.status === 'pending' ? `<p class="meta" role="status">${automaticRef ? 'Vérification automatique en cours. Référence ' + automaticRef + '. Votre accès apparaîtra ici après confirmation du paiement par Gliiz. Si vous avez été débité et que l’attente se prolonge, contactez l’école avec votre reçu.' : started ? 'Référence ' + state + '. Si Gliiz confirme votre paiement, signalez-le pour vérification.' : 'Un dossier existe déjà. Si vous avez réglé ce module, contactez l’école avec votre reçu.'}</p>
      ${started ? `<button class="btn small" data-paid="${course.id}">J’ai payé</button>` : ''}
      <p class="meta">Reprenez uniquement si vous n’avez pas été débité.</p><button class="btn outline small" data-enroll="${course.id}" data-resume>Reprendre le paiement · ${priceText(course.id)}</button>`
    : '<a class="text-link" href="#contact">Contacter l’école →</a>';
  return `<article class="student-card"><img src="${studentPhoto(course)}" alt="${course.hasFreePreview === false ? course.alt : 'Création Dulces Victoria'}" loading="lazy" width="480" height="320">
    <div class="student-card-body"><div class="student-card-meta"><span class="eyebrow">Module ${course.number}</span>${status ? `<span class="student-status">${status}</span>` : ''}</div>
    <h2>${course.title}</h2><p>${course.short}</p>
    <p class="student-metadata"><strong>${count} leçons vidéo</strong><span>${courseDuration(course)}</span></p>${!allowed ? `<p class="lifetime-label">${accessLabel}</p>` : enrollment.expiresAt ? `<p class="lifetime-label">Disponible jusqu’au ${new Intl.DateTimeFormat("fr-FR",{dateStyle:"long",timeZone:"Africa/Douala"}).format(enrollment.expiresAt.toDate())}</p>` : `<p class="lifetime-label">Accès historique conservé</p>`}
    ${allowed ? `<label class="module-progress">${completed} leçons terminées sur ${count}<progress max="${count}" value="${completed}"></progress></label>` : ''}
    ${action}</div></article>`;
}

let studentRenderId = 0;
async function student() {
  const renderId = ++studentRenderId;
  const user = currentUser;
  const route = location.hash;
  const alive = () => renderId === studentRenderId && user === currentUser && route === location.hash;
  document.title = 'Espace étudiant — DULCES VICTORIA';
  if (authLoading) {
    main.innerHTML = '<div class="loading" role="status">Vérification de votre session…</div>';
    return;
  }
  if (!user) {
    main.innerHTML = cmsStudentLanding().replace('<button class="btn">','<button class="btn" data-auth="login">')
      .replace('<button class="btn outline">','<button class="btn outline" data-auth="signup">');
    return;
  }
  main.innerHTML = '<div class="loading" role="status">Chargement de votre espace…</div>';
  try {
    const profile = await backend.getProfile();
    if (!alive()) return;
    if (!profile) { completeProfile(user); return; }
    if (profile.status === 'suspended') {
      main.innerHTML = title('ESPACE ÉTUDIANT','Votre compte est suspendu.') +
        '<div class="container section"><a href="#contact" class="btn">Contacter l’école</a> <button class="text-link" data-logout>Déconnexion</button></div>';
      return;
    }
    const data = await backend.getStudentData();
    if (!alive()) return;
    const {enrollments,progress} = data;
    void connectStudentEnrollments(user,enrollments);
    const [,courseId,lessonId] = route.slice(1).split('/');
    if (courseId) {
      const course = courses.find(item => item.id === courseId);
      if (!course || !hasAccess(enrollments.find(item=>item.courseId === courseId))) {
        main.innerHTML = title('ESPACE ÉTUDIANT','Ce module requiert un accès actif.') +
          '<div class="container section"><a class="btn" href="#espace">Retour à mes formations</a></div>';
        return;
      }
      const lessons = await backend.getLessons(courseId);
      if (alive()) renderStudentModule(course, lessons, progress[courseId] || [], lessonId);
      return;
    }
    const enrollmentFor = course => enrollments.find(item => item.courseId === course.id);
    const owned = courses.filter(course => hasAccess(enrollmentFor(course)));
    const completedCheckout=owned.find(course=>checkoutState(user,course.id)?.startsWith('auto:'));
    if(completedCheckout && !modal.open) {
      try { localStorage.removeItem(checkoutKey(user,completedCheckout.id)); } catch {}
      location.hash='espace/'+completedCheckout.id; return;
    }
    const discover = courses.filter(course => !hasAccess(enrollmentFor(course)));
    const cardsFor = list => list.map(course => studentCard(course,enrollmentFor(course),progress[course.id]?.length || 0)).join('');
    main.innerHTML = `<section class="container student-dashboard">
      ${courses.map(course => trackingPanel(user,course,enrollmentFor(course))).join('')}
      <div class="student-welcome">
      <div><p class="eyebrow">Votre espace étudiant</p><h1>Bonjour, <em>${escape(profile.name || user.displayName || 'bienvenue')}.</em></h1>
      <p>Retrouvez vos formations et reprenez vos leçons à votre rythme.</p></div>
      <button class="btn outline small" data-logout>Déconnexion</button></div>
      ${!user.emailVerified ? '<p class="notice">Vérifiez votre adresse e-mail à l’aide du message reçu lors de votre inscription.</p>' : ''}
      <div class="student-section-title"><h2 id="my-courses" tabindex="-1">Mes formations</h2></div>
      ${owned.length ? `<div class="student-cards">${cardsFor(owned)}</div>` : '<p class="notice">Vos modules approuvés apparaîtront ici.</p>'}
      ${discover.length ? `<div class="student-section-title"><h2>Découvrir les formations</h2></div>
        <div class="student-cards">${cardsFor(discover)}</div>` : ''}
      </section>`;
    if (pendingCourse && !modal.open) {
      const id = pendingCourse;
      pendingCourse = null;
      const selected=courses.find(c=>c.id===id);
      if(selected)openModal(`<h2 id="modal-title">${escape(selected.title)}</h2><p>Le paiement s’ouvrira dans un autre onglet. Votre formation apparaîtra ici après confirmation.</p><button type="button" class="btn" id="pay-after-login">Payer ${priceText(id)}</button>`);
      $('#pay-after-login')?.addEventListener('click',()=>{modal.close();void enroll(id,false,true)},{once:true});
    }
  } catch (error) {
    if (!alive()) return;
    main.innerHTML = title('ESPACE ÉTUDIANT','Votre espace est indisponible.') +
      `<div class="container section"><p class="error">${errorMessage(error)}</p><button class="btn" data-refresh>Réessayer</button></div>`;
  }
}

function lessonRows(course, lessons, done, current) {
  return `<ol class="student-lessons">${lessons.map((lesson,index)=>{
    const name = `<span class="student-lesson-number">${String(index+1).padStart(2,'0')}</span><span class="student-lesson-title"><strong>${escape(lesson.title)}</strong>
      <small>${escape(lesson.duration || (playable(lesson) ? 'Vidéo' : 'À venir'))}${done.includes(lesson.id) ? ' · Terminée' : ''}</small></span>`;
    return `<li>${playable(lesson)
      ? `<a href="${lessonLink(course.id,lesson)}"${lesson.id===current ? ' aria-current="page"' : ''}>${name}<span aria-hidden="true">▶</span></a>`
      : `<span class="student-lesson-unavailable">${name}</span>`}</li>`;
  }).join('')}</ol>`;
}

function renderStudentModule(course, lessons, done, encodedId) {
  const back = '<a class="text-link" href="#espace">← Mes formations</a>';
  if (!encodedId) {
    document.title = `${course.title} — Mon espace`;
    main.innerHTML = `<div class="container learning-page">${back}<div class="module-hero">
      <div><p class="eyebrow">Module ${course.number}</p><h1>${course.title}</h1><p>${course.short}</p>
      <p class="student-metadata"><strong>${lessons.length} leçons</strong><span>${courseDuration(course)}</span></p></div>
      <img src="${studentPhoto(course)}" alt="${course.hasFreePreview === false ? course.alt : 'Création Dulces Victoria'}" width="480" height="320"></div>
      <h2>Leçons du module</h2>${lessons.length ? lessonRows(course,lessons,done) : '<p class="notice">Les leçons apparaîtront ici après leur publication.</p>'}</div>`;
    return;
  }
  let id;
  try { id = decodeURIComponent(encodedId); } catch { id = ''; }
  const selected = lessons.find(lesson => lesson.id === id && playable(lesson));
  const moduleBack = `<a class="text-link" href="#espace/${course.id}">← Toutes les leçons</a>`;
  if (!selected) {
    main.innerHTML = title('ESPACE ÉTUDIANT','Leçon indisponible.') + `<div class="container section">${moduleBack}</div>`;
    return;
  }
  document.title = `${selected.title} — ${course.title}`;
  const next = lessons.slice(lessons.indexOf(selected)+1).find(playable);
  main.innerHTML = `<div class="container learning-page">${moduleBack}
    <div class="watch-layout"><section class="watch-main">
    <div id="player" class="watch-player"><p role="status">Chargement de la vidéo…</p></div>
    <p class="eyebrow">Module ${course.number} · ${escape(selected.duration || 'Vidéo')}</p>
    <h1>${escape(selected.title)}</h1><p class="meta">${course.title}</p>
    <div class="watch-actions"><label class="watch-progress"><input id="lesson-completed" type="checkbox" ${done.includes(id) ? 'checked' : ''}> Marquer cette leçon comme terminée</label>
    ${next ? `<a class="btn outline small" href="${lessonLink(course.id,next)}">Leçon suivante →</a>` : ''}</div></section>
    <aside class="watch-playlist"><h2>Leçons du module</h2>${lessonRows(course,lessons,done,id)}</aside></div></div>`;
  const checkbox = $('#lesson-completed');
  checkbox.onchange = async () => {
    checkbox.disabled = true;
    try {
      await backend.saveProgress(course.id,id,checkbox.checked);
      toast('Progression enregistrée.');
    } catch (error) {
      checkbox.checked = !checkbox.checked;
      toast(errorMessage(error));
    } finally { checkbox.disabled = false; }
  };
  const panel = $('#player');
  void playLesson(course.id,selected,panel).catch(error => {
    if (!panel.isConnected) return;
    panel.innerHTML = `<p class="error">${errorMessage(error)}</p><button class="btn outline small" data-refresh>Réessayer</button>`;
  });
}

let activeHls, videoRefreshTimer;
function clearPlayer() {
  activeHls?.destroy();
  activeHls = null;
  clearTimeout(videoRefreshTimer);
}
async function playLesson(courseId, lesson, panel) {
  const token = await backend.getLessonVideo(courseId,lesson.id);
  if (!panel.isConnected) return;
  panel.innerHTML = `<div class="video-frame"><video controls controlsList="nodownload" playsinline preload="metadata"></video>
    <span class="video-watermark" aria-hidden="true">${escape(token.watermark || 'DULCES VICTORIA')}</span></div><p id="video-feedback" role="status"></p>`;
  const video = panel.querySelector('video');
  const feedback = panel.querySelector('#video-feedback');
  function showPlaybackError(message) {
    if (!video.isConnected) return;
    clearTimeout(videoRefreshTimer);
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn outline small';
    retry.dataset.refresh = '';
    retry.textContent = 'Réessayer';
    feedback.replaceChildren(message + ' ', retry);
  }
  async function attach(value, resume = 0, playing = false) {
    if (!video.isConnected) return;
    if (resume || playing) video.addEventListener('loadedmetadata',() => {
      if (resume) video.currentTime = resume;
      if (playing) void video.play().catch(()=>{});
    },{once:true});
    if (value.type === 'hls' && !video.canPlayType('application/vnd.apple.mpegurl')) {
      const {default:Hls} = await import('https://cdn.jsdelivr.net/npm/hls.js@1.6.15/+esm');
      if (!video.isConnected) return;
      if (!Hls.isSupported()) throw new Error('Lecture vidéo non prise en charge');
      activeHls?.destroy();
      activeHls = new Hls();
      activeHls.on(Hls.Events.ERROR, (_event, details) => {
        if (details.fatal) showPlaybackError('La vidéo ne peut pas être lue.');
      });
      activeHls.loadSource(value.url);
      activeHls.attachMedia(video);
    } else video.src = value.url;
    const expiry = typeof value.expiresAt === 'number' ? value.expiresAt : Date.parse(value.expiresAt);
    videoRefreshTimer = setTimeout(async () => {
      try {
        const renewed = await backend.getLessonVideo(courseId,lesson.id);
        await attach(renewed,video.currentTime,!video.paused);
      } catch { showPlaybackError('Votre session de lecture a expiré.'); }
    }, Number.isFinite(expiry) ? Math.max(30000,expiry-Date.now()-60000) : 720000);
  }
  video.onerror = () => showPlaybackError('La vidéo ne peut pas être lue.');
  await attach(token);
}
let pendingIds = [];
let stopPending;
function paintPending() {
  const label = $('#admin-pending');
  if (label) label.textContent = pendingIds.length ? `${pendingIds.length} commande(s) à vérifier` : 'Aucune demande en attente de vérification manuelle.';
}
async function connectPending(user) {
  stopPending?.();
  stopPending = undefined;
  pendingIds = [];
  if (!user || !admin) return;
  paintPending();
  let previous;
  try {
    const unsubscribe = await backend.watchPendingEnrollments(ids => {
      if (currentUser !== user || !admin) return;
      pendingIds = ids;
      paintPending();
      if (ids.some(id => !previous?.has(id))) {
        toast('Commandes à vérifier. Ouvrez le tableau de bord.');
        if (previous && globalThis.Notification?.permission==='granted') {
          try {
            const notice = new Notification('Dulces Victoria', {body:'Nouvelle commande à vérifier.',tag:'dv-enrollment'});
            notice.onclick = () => { window.focus(); location.hash='admin'; notice.close(); };
          } catch { /* The dashboard badge is available on every device. */ }
        }
        if (location.hash === '#admin' && !main.contains(document.activeElement)) void adminPage();
      }
      previous = new Set(ids);
    }, error => {
      console.warn('Commandes indisponibles', error.code);
      if (currentUser === user) toast('Actualisation des commandes indisponible. Utilisez le bouton Actualiser.');
    });
    if (currentUser === user && admin) stopPending = unsubscribe;
    else unsubscribe();
  } catch (error) { console.warn('Commandes indisponibles', error.code); }
}
function adminGate() {
  if (authLoading) return '<div class="loading" role="status">Vérification de votre session…</div>';
  if (adminCheckFailed || !ready) {
    return title('ADMINISTRATION','Vérification momentanément indisponible.') +
      '<div class="container section"><button class="btn" data-admin-retry>Réessayer</button></div>';
  }
  return title('ADMINISTRATION',currentUser ? 'Accès réservé.' : 'Connexion administrateur') +
    `<div class="container section"><p>${currentUser ? 'Ce compte ne dispose pas des droits administrateur. Déconnectez-vous pour utiliser votre compte administrateur.' : 'Connectez-vous avec votre compte administrateur Dulces Victoria.'}</p>${currentUser ? '<button class="btn" data-logout>Changer de compte</button>' : '<button class="btn" data-auth="login">Se connecter</button>'}</div>`;
}
const profileDate = new Intl.DateTimeFormat('fr-GQ', { dateStyle:'medium', timeZone:'Africa/Malabo' });
function adminStudentPanel(students) {
  const sorted = [...students].sort((a, b) =>
    String(a.name || a.email || '').localeCompare(String(b.name || b.email || ''), 'fr'));
  return `<section class="panel"><h3>Profils étudiants</h3>
    <button class="text-link" type="button" data-refresh>Actualiser les profils</button>
    <form id="admin-grant-module" class="admin-grant">
      <h4>Attribuer un module par e-mail</h4>
      <div class="form-grid"><label>Adresse e-mail du compte étudiant
        <input type="email" name="email" required maxlength="254" autocomplete="off" placeholder="etudiant@exemple.com">
      </label><label>Module<select name="course" required><option value="">Sélectionner un module</option>
        ${courses.map(course=>`<option value="${course.id}">${course.title}</option>`).join('')}
      </select></label></div><button type="submit" class="btn small">Attribuer le module</button><p role="status"></p>
    </form>
    ${sorted.length ? sorted.map(({ name, email, status, createdAt }) => {
      const date = createdAt?.toDate?.();
      const registered = Number.isFinite(date?.getTime()) ? profileDate.format(date) : 'Date inconnue';
      const label = status === 'active' ? 'Actif' : status === 'suspended' ? 'Suspendu' : 'Statut inconnu';
      return `<div class="lesson-row"><div>
        <strong>${escape(name || 'Profil sans nom')}</strong>
        <div class="meta">${escape(email || 'Adresse e-mail inconnue')} · ${escape(registered)} · ${label}</div>
      </div></div>`;
    }).join('') : '<p>Aucun profil étudiant enregistré.</p>'}
  </section>`;
}
document.addEventListener('click', async event => {
  const button = event.target.closest('[data-reference]');
  if (!button || !admin || !currentUser) return;
  button.disabled = true;
  try {
    const response = await fetch('/api/gliiz?lookup=1&courseId=' + encodeURIComponent(button.dataset.courseId), {
      cache: 'no-store', signal: AbortSignal.timeout(6000),
      headers: {Authorization: 'Bearer ' + await currentUser.getIdToken(), 'X-Enrollment-Id': button.dataset.reference}
    });
    if (!response.ok) throw new Error();
    const {reference,legacyReference} = await response.json();
    if (!/^DV-[A-F0-9]{24}$/.test(reference)) throw new Error();
    const detail = document.createElement('span');
    detail.textContent = reference;
    if (/^DV-[A-F0-9]{24}$/.test(legacyReference)) {
      const old = document.createElement('details');
      old.innerHTML = '<summary>Ancienne référence possible</summary>';
      old.append(document.createTextNode(legacyReference));
      detail.append(old);
    }
    button.replaceWith(detail);
  } catch {
    button.textContent = 'Réessayer la référence';
    button.disabled = false;
  }
});
let stopReceipts;
function receiptAlerts(){
  let previous;
  return rows=>{
    const next=new Set(rows.map(r=>r.reference));
    const fresh=previous?rows.filter(r=>!previous.has(r.reference)):[];
    previous=next;
    for(const row of fresh){
      const price=Number(row.amount);
      const body='Paiement confirmé'+(price>0?' · '+price.toLocaleString('fr-FR')+' FCFA':'');
      toast(body);
      if(globalThis.Notification?.permission==='granted'){
        try{
          const notice=new Notification('Dulces Victoria',{body,tag:'dv-'+row.reference});
          notice.onclick=()=>{window.focus();notice.close()};
        }catch{ /* In-page toast remains available. */ }
      }
    }
  };
}
async function showReceipts(user,data){
  stopReceipts?.();
  const box=$('#dv-receipts');
  const valid=()=>box?.isConnected&&user===currentUser&&admin&&location.hash==='#admin';
  const fail=()=>{if(valid())box.textContent='Lecture des reçus indisponible. Actualisez le tableau de bord.'};
  try {
    const alertNew=receiptAlerts();
    const unsub=await backend.watchReceipts(rows=>{
      if(valid())alertNew(rows);
      if(!valid())return;
      box.innerHTML=rows.length?rows.map(row=>{
        const student=data.students.find(x=>x.uid===row.uid);
        const date=row.recordedAt.toDate().toLocaleString('fr-FR',{timeZone:'Africa/Douala',dateStyle:'medium',timeStyle:'short'});
        const amount=row.amount ? Number(row.amount).toLocaleString('fr-FR')+' FCFA' : 'Montant non enregistré';
        return `<article class="lesson-row" style="flex-wrap:wrap;overflow-wrap:anywhere"><div style="min-width:0"><strong>${escape(student?.name||student?.email||row.uid||'Étudiant')}</strong>
        <div class="meta">${escape(student?.email||'')} · ${escape(courses.find(x=>x.id===row.course)?.title||row.course)}</div>
        <div class="meta">Enregistré le ${escape(date)} (Douala) · ${escape(row.reference)}</div>
        ${row.paymentId?'<small>Transaction Gliiz '+escape(row.paymentId)+'</small>':''}</div>
        <div><strong>${escape(amount)}</strong><div class="meta">Paiement confirmé</div></div></article>`;
      }).join(''):'<p>Aucun paiement confirmé enregistré.</p>';
    },fail);
    if(valid())stopReceipts=unsub;else unsub();
  }catch{fail()}
}
async function adminPage(){if(!currentUser||!admin){main.innerHTML=adminGate();return}const user=currentUser;main.innerHTML='<div class="loading">Chargement de l’administration…</div>';try{const data=await backend.adminGetData();if(location.hash!=='#admin'||currentUser!==user||!admin)return;main.innerHTML=`<div class="container dashboard"><div class="dashboard-head"><h1>Le bureau <em>de l’école.</em></h1><a href="#espace" class="btn outline small">Espace étudiant</a></div><section class="panel" data-cms-exclude><h2>Paiements Gliiz</h2><p class="meta">Les 100 derniers règlements confirmés, du plus récent au plus ancien.</p><div id="dv-receipts" aria-live="polite">Lecture des reçus…</div></section><div class="panel" id="demandes"><h3>Commandes & accès</h3><p id="admin-pending" role="status"></p><button type="button" class="text-link" id="enable-admin-notifications">Activer les alertes du navigateur</button> <button class="text-link" type="button" data-refresh>Actualiser les commandes</button><p>Les paiements confirmés ouvrent automatiquement les accès. Pour toute attribution manuelle, vérifiez le règlement dans Gliiz. Une ancienne inscription ou un signalement ne prouve pas le paiement. Vérifiez la référence, le module et le montant encaissé. ${priceSummary}</p>${data.enrollments?.length?data.enrollments.map(e=>`<div class="lesson-row"><div><strong>${escape(e.displayName||e.email||e.userId||e.uid)}</strong><div class="meta">${escape(e.email||'')} · ${escape(courses.find(c=>c.id===e.courseId)?.title||e.courseId)} · ${escape(({pending:'En attente',active:'Actif',revoked:'Retiré'})[e.status]||e.status)}</div></div><div class="actions"><button type="button" class="text-link" data-reference="${escape(e.id)}" data-course-id="${escape(e.courseId)}">Voir la référence</button>${e.status!=='active'?`<button class="btn small" data-decision="active" data-id="${escape(e.id)}">Autoriser</button>`:''}${e.status!=='revoked'?`<button class="btn outline small" data-decision="revoked" data-id="${escape(e.id)}">${e.status==='pending'?'Refuser':'Retirer l’accès'}</button>`:''}</div></div>`).join(''):'<p>Aucun accès enregistré pour le moment.</p>'}</div>${adminStudentPanel(data.students)}<div class="panel"><h3>Catalogue vidéo</h3><p>Associez les vidéos privées du catalogue initial aux quatre modules. Les leçons déjà enregistrées restent en place.</p><button type="button" class="btn small" id="initialize-catalog">Synchroniser les leçons vidéo</button><p role="status" id="catalog-feedback"></p></div><div class="panel"><h3>Publier ou modifier une leçon</h3><p class="meta">Faites d’abord importer et convertir le fichier vidéo sur le serveur privé de l’école. Saisissez ci-dessous l’identifiant de la vidéo généré à l’import, puis enregistrez la leçon. Pour modifier une leçon, reprenez son identifiant de leçon existant.</p><form id="lesson-form"><div class="form-grid"><label>Module<select name="course">${courses.map(c=>`<option value="${c.id}">${c.title}</option>`).join('')}</select></label><label>Identifiant de la leçon<input name="id" required pattern="[a-z0-9-]+" placeholder="ex. genoise-classique" maxlength="80"></label><label>Titre<input name="title" required maxlength="200"></label><label>Partie du programme<input name="module" required maxlength="200"></label><label>Durée<input name="duration" required maxlength="80" placeholder="ex. 12 min"></label><label>Ordre<input name="order" type="number" required min="1" max="999" value="1"></label></div><label>Identifiant de la vidéo<input name="videoAssetId" required pattern="[a-zA-Z0-9_\\-]+" maxlength="128"></label><button class="btn" type="submit">Enregistrer la leçon</button><p role="status" id="admin-feedback"></p></form></div></div>`;void showReceipts(user,data);const seed = $('#initialize-catalog');
seed.onclick = async () => {
  const feedback = $('#catalog-feedback');
  seed.disabled = true;
  try {
    const count = await backend.adminInitializeCatalog(initialCatalog());
    feedback.textContent = count ? `Catalogue synchronisé. ${count} éléments ajoutés.` : 'Le catalogue est déjà synchronisé.';
  } catch (error) {
    feedback.textContent = errorMessage(error);
  } finally {
    seed.disabled = false;
  }
};
const grant = $('#admin-grant-module');
if (grant) grant.onsubmit = async event => {
  event.preventDefault();
  const fields = new FormData(grant);
  const button = grant.querySelector('button');
  const feedback = grant.querySelector('[role=status]');
  button.disabled = true;
  feedback.textContent = 'Attribution en cours…';
  try {
    const address = String(fields.get('email')).trim().toLowerCase();
    const matches = data.students.filter(student => student.email?.trim().toLowerCase() === address);
    if (matches.length !== 1) {
      feedback.textContent = matches.length
        ? 'Plusieurs profils portent cette adresse. Vérifiez les comptes avant d’attribuer le module.'
        : 'Aucun compte étudiant trouvé. Demandez à l’étudiant de créer un compte avec cette adresse.';
      return;
    }
    await backend.adminGrantEnrollment(matches[0].uid,fields.get('course'),initialCatalog(),address);
    if (location.hash === '#admin' && currentUser === user) {
      await adminPage();
      toast('Module attribué. La formation est disponible dans l’espace étudiant.');
    }
  } catch(error) {
    feedback.textContent = errorMessage(error);
  } finally { button.disabled = false; }
};
paintPending();
$('#enable-admin-notifications').onclick = async e => {
  if (!globalThis.Notification) { toast('Les alertes restent visibles dans le tableau de bord sur ce navigateur.'); return; }
  try {
    const permission = await Notification.requestPermission();
    toast(permission === 'granted' ? 'Alertes activées pendant que le tableau de bord est ouvert.' : 'Les alertes restent visibles dans le tableau de bord.');
  } catch { toast('Les alertes restent visibles dans le tableau de bord.'); }
};
$('#lesson-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),b=e.target.querySelector('button');b.disabled=true;try{await backend.adminSaveLesson(f.get('course'),{id:f.get('id'),title:f.get('title'),order:Number(f.get('order')),module:f.get('module'),duration:f.get('duration'),videoAssetId:f.get('videoAssetId')});$('#admin-feedback').textContent='Leçon enregistrée.'}catch(err){$('#admin-feedback').textContent=errorMessage(err)}finally{b.disabled=false}}}catch(err){if(location.hash!=='#admin'||currentUser!==user||!admin)return;main.innerHTML=title('ADMINISTRATION','Chargement impossible.')+`<p class="container error">${errorMessage(err)}</p>`}}
const legal={
  mentions:[`MENTIONS LÉGALES`,`Informations sur l’éditeur`,`<p><strong>Version : 2026-12-17 — 17 décembre 2026.</strong></p><h2>Éditeur du site et contact</h2><p>DULCES VICTORIA, activité de pâtisserie et de formation vidéo en Guinée équatoriale, représentée par Mme RONINE WAKEU.</p><p>Site officiel : <a href="https://dulesvictoria.tech/">dulesvictoria.tech</a>. Assistance commerciale et pédagogique : <a href="mailto:info@dulcesvictoria.tech">info@dulcesvictoria.tech</a> ; <a href="https://wa.me/240555250967">+240 555 250 967</a> (WhatsApp), également accessible depuis la <a href="#contact">page Contact</a>.</p><p><strong>Informations restant à confirmer par l’éditeur avant validation commerciale définitive :</strong> Statut juridique, adresse d’établissement, immatriculation ou registre applicable, numéro d’identification fiscale et autorisation administrative, si exigée. Aucun statut, numéro ou agrément n’est revendiqué sans justificatif.</p><h2>Hébergement et services techniques</h2><p>Site hébergé par Hostinger (entité contractante et adresse postale à compléter) ; réalisation technique créditée à Leaders Marketing Agency. L’authentification et les données des comptes utilisent Google Firebase ; le règlement passe par Gliiz et les services de paiement associés.</p><p>Le prestataire technique intervient sur la réalisation du site. L’école demeure le vendeur et le responsable des contenus et prestations pédagogiques, sous réserve des responsabilités respectives définies par la loi.</p><h2>Droits de propriété intellectuelle et illustrations</h2><p>Les éléments originaux du site, dont les vidéos, photographies, textes, supports de cours, logos et éléments graphiques, sont protégés par le droit de la propriété intellectuelle dans la mesure prévue par la loi et appartiennent à leurs titulaires respectifs. Les droits des créateurs, auteurs, artistes et autres titulaires demeurent réservés. Les licences de tiers ne sont pas transférées à l’élève.</p><p>La couverture présente une photographie de création fournie par Dulces Victoria. Certaines illustrations proviennent notamment d’Unsplash et ne sont pas revendiquées comme des œuvres propres de Dulces Victoria.</p><h2>Signalement d’un contenu</h2><p>Toute personne estimant qu’un contenu porte atteinte à ses droits peut le signaler via la <a href="#contact">page Contact</a>, en indiquant l’adresse du contenu, la nature du droit concerné, les éléments permettant d’établir sa qualité ou son autorisation, et ses coordonnées de réponse. L’école examine les signalements et peut prendre des mesures provisoires de retrait proportionnées. Les personnes concernées conservent leurs recours légaux.</p><h2>Droit applicable</h2><p>Le site est exploité dans le respect du droit applicable en Guinée équatoriale, notamment la loi n° 1/2017 du 10 janvier 2017 sur les communications par Internet. Les dispositions camerounaises concernées s’appliquent lorsqu’elles régissent la situation, de même que les engagements internationaux et régionaux pertinents, notamment la Convention de Berne et l’Accord de Bangui (annexe VII). Les protections impératives dues au consommateur dans son pays de résidence demeurent réservées.</p><h2>Références juridiques</h2><p><a href="https://palaciodelpueblo.com/wp-content/uploads/2022/02/LEYES-ELECTRONICAS.pdf" target="_blank" rel="noopener noreferrer">Guinée équatoriale — lois électroniques (BOE, loi n° 1/2017)</a> · <a href="https://www.wipo.int/wipolex/fr/legislation/details/836" target="_blank" rel="noopener noreferrer">Cameroun — loi n° 2000/011, droit d’auteur</a> · <a href="https://oapi.int/cadre-juridique/accord-de-bangui/" target="_blank" rel="noopener noreferrer">OAPI — Accord de Bangui</a> · <a href="https://www.wipo.int/wipolex/en/treaties/parties/15" target="_blank" rel="noopener noreferrer">OMPI — Convention de Berne</a></p>`],
  confidentialite:[`POLITIQUE DE CONFIDENTIALITÉ`,`Protection de vos données`,`<p><strong>Version : 2026-12-17 — 17 décembre 2026.</strong></p><h2>1. Responsable du traitement et contact</h2><p>Dulces Victoria, représentée par Mme RONINE WAKEU, Guinée équatoriale. Les personnes concernées peuvent exercer leurs droits auprès du responsable par e-mail à <a href="mailto:info@dulcesvictoria.tech">info@dulcesvictoria.tech</a>, via <a href="#contact">la page Contact</a> ou WhatsApp au +240 555 250 967. L’identification de l’éditeur est précisée dans les <a href="#mentions">mentions légales</a>.</p><h2>2. Données traitées et origine</h2><p>Nom, adresse électronique, numéro de téléphone, pays, identifiant Firebase, informations de connexion, informations de commande et de règlement (montant, référence et statut), droits d’accès, progression et données techniques nécessaires à la sécurité. Les informations proviennent du compte, de l’utilisation du service, de Google si vous choisissez cette connexion, et de Gliiz pour le règlement.</p><p>Dulces Victoria n’a pas besoin de votre code PIN, de votre code bancaire ni de vos coordonnées bancaires complètes pour fournir son service. Ne transmettez pas ces éléments par messagerie.</p><h2>3. Finalités, nécessité et bases juridiques</h2><p>Les données servent à créer et sécuriser le compte, traiter la commande, confirmer le paiement, donner accès aux modules, gérer la progression, répondre aux demandes, prévenir les abus et répondre aux obligations légales. Les traitements reposent, selon leur finalité et le droit applicable, sur la nécessité de la prestation demandée, une obligation légale ou un consentement lorsque requis.</p><p>Les coordonnées nécessaires à l’inscription et à la commande sont indispensables à la fourniture du service. Les choix de prospection ou de statistiques facultatives ne conditionnent pas l’accès payé.</p><h2>4. Destinataires</h2><p>Le personnel habilité de l’école et ses prestataires techniques autorisés, notamment Hostinger pour l’hébergement, Google Firebase pour l’authentification et les données, Gliiz et les prestataires de paiement pour la transaction. Les autorités légalement habilitées peuvent recevoir les informations requises par la loi.</p><p>Les liens vers les réseaux sociaux ou le paiement ouvrent des services externes, soumis à leurs propres notices de confidentialité. Les sous-traitants de l’école doivent être encadrés par des instructions et des engagements de confidentialité et de sécurité écrits.</p><h2>5. Transferts internationaux et formalités</h2><p>Le recours à ces fournisseurs peut occasionner un traitement hors de Guinée équatoriale et hors du Cameroun. Le responsable doit vérifier les emplacements, contrats, garanties nécessaires et formalités des transferts de données, notamment au regard des articles 27 et 28 de la loi équatoguinéenne n° 1/2016. Les pays de traitement et garanties de transfert restent à préciser.</p><p>La collecte et le traitement des données sont soumis aux formalités ou autorisations requises par la loi nationale ; leur vérification administrative incombe au responsable du traitement.</p><h2>6. Conservation et sécurité</h2><p>Les données du compte sont conservées pendant sa durée d’utilisation et sont ensuite supprimées ou anonymisées lorsque leur conservation n’est plus nécessaire. Les pièces de commande et de paiement sont conservées pour les délais légaux de comptabilité, de preuve et de litige ; les traces techniques et sauvegardes sont traitées pour la durée nécessaire à la sécurité et à la restauration. Le calendrier chiffré par catégorie doit encore être validé et documenté par l’éditeur.</p><p>La connexion HTTPS, les comptes individuels, les contrôles d’accès et les autorisations de lecture constituent des protections du service. Aucun système ne permet d’écarter tout risque. Les incidents affectant les données sont gérés conformément aux obligations applicables.</p><h2>7. Cookies, stockage local et communications</h2><p>Le site peut conserver des informations d’authentification, de session, de suivi de commande et de préférences dans le navigateur lorsque ces éléments sont nécessaires au fonctionnement demandé. Désactiver ce stockage peut empêcher l’accès au compte ou le suivi du paiement.</p><p>Les traceurs facultatifs de mesure d’audience ou de publicité ne doivent pas être activés avant le choix volontaire de l’utilisateur lorsque son consentement est requis. Toute activation doit être précédée d’une vérification technique du recueil et du retrait effectif de ce choix.</p><p>Les messages concernant le compte, la sécurité, le paiement ou l’accès sont transactionnels. Les communications de prospection, distinctes, nécessitent le consentement préalable lorsqu’il est requis et peuvent être refusées ou interrompues gratuitement.</p><h2>8. Droits des personnes</h2><p>Selon le droit applicable, vous disposez de droits à l’information, à l’accès, à la rectification, à l’annulation ou l’effacement, à l’opposition et au retrait du consentement lorsque le traitement s’y fonde. Contactez <a href="#contact">l’école</a>. La vérification d’identité sera proportionnée et ne requiert pas d’envoi systématique d’un document sensible.</p><p>Il est répondu dans les délais légaux, dont le délai de quinze jours pour les demandes de rectification et d’annulation relevant de l’article 13.d de la loi équatoguinéenne n° 1/2016. Vous pouvez saisir l’autorité de protection des données compétente et les juridictions selon les procédures légales applicables.</p><h2>9. Mineurs et mises à jour</h2><p>Les personnes qui ne disposent pas de la capacité juridique nécessaire doivent recourir à l’autorisation légale de leur représentant lorsque celle-ci est requise. Seules les données nécessaires au service doivent être collectées. Cette politique peut être mise à jour pour refléter les modifications réelles du traitement ou du droit applicable. Tout nouveau consentement requis doit être recueilli.</p><h2>Références juridiques</h2><p><a href="https://palaciodelpueblo.com/wp-content/uploads/2022/02/LEYES-ELECTRONICAS.pdf" target="_blank" rel="noopener noreferrer">Guinée équatoriale — loi n° 1/2016 (protection des données) et loi n° 1/2017 (art. 25)</a> · <a href="https://www.prc.cm/fr/actualites/actes/lois/7588" target="_blank" rel="noopener noreferrer">Cameroun — loi n° 2024/017, lorsque applicable</a> · <a href="https://eur-lex.europa.eu/eli/reg/2016/679/oj/fra" target="_blank" rel="noopener noreferrer">Union européenne — RGPD, lorsque son champ territorial est satisfait</a></p>`],
  conditions:[`CONDITIONS GÉNÉRALES DE VENTE ET D’UTILISATION`,`Conditions d’achat et d’accès aux formations`,`<p><strong>Version : 2026-12-18-v2 — 18 décembre 2026.</strong></p><h2>1. Objet et champ d’application</h2><p>Les présentes conditions régissent la navigation, l’ouverture d’un compte, l’achat et l’utilisation des formations vidéo proposées par Dulces Victoria, identifiée dans les <a href="#mentions">mentions légales</a>. Les formations sont des contenus pédagogiques numériques à la demande, fournis principalement en streaming. Les supports téléchargeables sont ceux expressément proposés.</p><p>Les formations transmettent des techniques de pâtisserie. Elles ne garantissent aucun résultat économique, emploi ou revenu. Aucun diplôme d’État ou agrément officiel n’est revendiqué sans mention et justificatif correspondants.</p><h2>2. Compte personnel et capacité</h2><p>L’acheteur doit être juridiquement capable de contracter ou disposer de l’autorisation requise de son représentant légal. Il fournit des coordonnées exactes et maintient son compte à jour. L’accès est personnel : les identifiants ne doivent ni être prêtés ni partagés. En cas de soupçon d’accès frauduleux, il convient de contacter rapidement l’école.</p><h2>3. Informations précontractuelles, prix et offre</h2><p>La fiche de chaque module présente son contenu, son niveau, la durée indicative des leçons et son prix. La disponibilité des leçons est précisée par l’école. ${priceSummary}</p><p>Le prix est libellé en francs CFA (XAF). Le traitement fiscal et les éventuels frais doivent être précisés par l’éditeur avant la confirmation commerciale définitive. Ne validez pas de paiement dont le total ou les frais ne sont pas clairement indiqués.</p><p>Chaque module est réglé en un seul paiement, sans abonnement ni reconduction automatique. Les offres promotionnelles sont valables pendant la durée annoncée et aux conditions affichées lors de l’achat. Les prix déjà convenus ne sont pas modifiés rétroactivement.</p><h2>4. Commande et paiement</h2><p>Sélectionnez votre module, connectez-vous ou créez un compte, vérifiez le produit sélectionné, le prix total et vos informations, corrigez toute erreur avant paiement, consultez et acceptez les présentes conditions. Le règlement a lieu sur la page externe de Gliiz ; utilisez l’adresse e-mail de votre compte étudiant. Conservez la référence de commande ainsi que le justificatif électronique de règlement. Vous pouvez revenir en arrière et ne pas conclure la commande tant que vous ne l’avez pas validée.</p><p>Le montant et l’identité du module doivent correspondre à la commande. Une redirection ou une déclaration de paiement ne constitue pas en elle-même une validation. La réception du paiement et de l’acceptation est confirmée sur un support électronique archivable selon les délais légaux applicables. L’école fournit le justificatif de commande sur demande. Ne communiquez jamais à l’école votre mot de passe, code PIN, code de sécurité ou code bancaire temporaire.</p><h2>5. Livraison numérique et durée de l’accès</h2><p>L’activation est liée au compte destinataire après contrôle du règlement. Si l’accès n’apparaît pas, consultez votre espace étudiant et sollicitez l’assistance avec la référence de paiement, sans régler une seconde fois. Un navigateur compatible et une connexion Internet adaptée sont nécessaires.</p><p>Pour tout nouvel achat conclu sous cette version des conditions, la formation achetée bénéficie d’un accès de 12 mois à compter de la confirmation du paiement, sans abonnement ni renouvellement automatique. Les droits acquis sous les conditions antérieures restent inchangés. Les modalités de disponibilité et les droits du consommateur sont précisés à l’article 8. Les conditions convenues lors de tout achat antérieur et les droits déjà acquis demeurent inchangés.</p><h2>6. Rétractation, conformité et remboursements</h2><p>Les droits impératifs de rétractation et de remboursement applicables demeurent réservés. Pour les prestations relevant de la loi camerounaise n° 2010/021 du 21 décembre 2010, le consommateur bénéficie en principe d’un délai de quinze jours à compter de la conclusion du contrat pour se rétracter ; les exceptions de l’article 22 ne s’appliquent que si leurs conditions sont réunies, notamment si le consommateur a demandé l’exécution anticipée du service et que celui-ci a été fourni. Une acceptation générale de ces conditions ne constitue pas à elle seule une renonciation à un droit légal.</p><p>Dulces Victoria rembourse le double débit confirmé pour une seule commande, ainsi que le paiement d’une formation dont l’accès n’a pas été fourni. Toute demande de remboursement, de rétractation ou de régularisation d’un produit non conforme peut être adressée à <a href="mailto:info@dulcesvictoria.tech">info@dulcesvictoria.tech</a> ou via la <a href="#contact">page Contact</a>, avec la référence de commande. Ces modalités n’excluent aucun autre remboursement ou recours prévu par les dispositions impératives applicables. Le remboursement dû intervient selon les conditions et délais impératifs applicables ; la loi camerounaise prévoit notamment quinze jours dans les situations couvertes par ses articles 20 et 21. Aucun droit du consommateur ne peut être écarté par une clause abusivement restrictive.</p><h2>7. Licence d’accès et droits d’auteur</h2><p>Le règlement confère uniquement une autorisation personnelle, non exclusive et non transférable de consulter les vidéos de la formation achetée et d’utiliser les supports autorisés pour apprendre. L’achat ne transfère aucun droit de propriété intellectuelle.</p><p>Sont interdits, sauf autorisation écrite du titulaire ou exception légale applicable : le partage ou la revente d’un compte ou d’un contenu, l’extraction et la republication des flux, la distribution de fichiers ou captures, la diffusion à un tiers, la représentation publique des cours et le contournement des protections techniques. Les recettes et techniques enseignées peuvent être mises en pratique, y compris dans une activité professionnelle. Les restrictions portent sur l’expression protégée et non sur les idées, procédés, savoir-faire ou créations propres de l’élève.</p><p>En cas de violation constatée, l’école peut prendre des mesures proportionnées, en permettant la contestation et la régularisation lorsque la situation le permet. Une urgence de sécurité peut justifier une suspension temporaire. Les droits acquis et les recours prévus par la loi restent protégés.</p><h2>8. Disponibilité et responsabilité</h2><p>L’école met en œuvre des moyens raisonnables pour la disponibilité et la sécurité du service. Les interruptions techniques ponctuelles sont possibles et ne dispensent pas l’école de ses obligations légales de fourniture ou de conformité. En cas d’interruption durable affectant un accès payé, l’école propose une solution appropriée ou le remboursement dû. Rien dans ces conditions n’exclut la responsabilité qui ne peut légalement l’être.</p><h2>9. Réclamations et règlement des différends</h2><p>En cas de problème, contactez l’école par e-mail à <a href="mailto:info@dulcesvictoria.tech">info@dulcesvictoria.tech</a> ou via la <a href="#contact">page Contact</a>, en précisant la référence de commande et la difficulté constatée. Une solution amiable peut être recherchée, sans exclusion ni limitation des recours administratifs ou judiciaires ouverts au consommateur.</p><h2>10. Droit applicable et évolution des conditions</h2><p>Les contrats sont régis par le droit applicable en Guinée équatoriale, sous réserve des règles impératives de conflit de lois, de compétence et de protection du consommateur ; les dispositions camerounaises s’appliquent lorsque leur champ est rempli. Toute nouvelle version concerne les opérations futures et ne réduit pas les droits déjà acquis. Si une clause est invalide, les autres restent applicables dans la mesure permise par la loi.</p><p>Pour les modalités de traitement des données, consultez la <a href="#confidentialite">politique de confidentialité</a>.</p><h2>Références juridiques</h2><p><a href="https://palaciodelpueblo.com/wp-content/uploads/2022/02/LEYES-ELECTRONICAS.pdf" target="_blank" rel="noopener noreferrer">Guinée équatoriale — loi n° 1/2017 (notamment art. 17, 28 à 34)</a> · <a href="https://www.camgovca.cm/images/downloads/articles/Loi%20sur%20le%20commerce%20%C3%A9lectronique%20-%2021-12-2010.pdf" target="_blank" rel="noopener noreferrer">Cameroun — loi n° 2010/021</a> · <a href="https://www.wipo.int/wipolex/fr/legislation/details/836" target="_blank" rel="noopener noreferrer">Cameroun — droit d’auteur</a> · <a href="https://oapi.int/cadre-juridique/accord-de-bangui/" target="_blank" rel="noopener noreferrer">OAPI — Accord de Bangui</a> · <a href="https://www.wipo.int/wipolex/en/treaties/parties/15" target="_blank" rel="noopener noreferrer">OMPI — Convention de Berne</a></p>`]
};
function contact(){
  return title('CONTACT','Contactez Dulces Victoria.','Guinée équatoriale')+`
    <section class="container section contact-layout">
      <div>
        <h2>Une question sur un gâteau ou un cours ?</h2>
        <p>Pour une création, indique l’occasion et la date souhaitée. Pour une formation, indique le module qui t’intéresse.</p>
        <a class="btn" href="https://wa.me/240555250967" target="_blank" rel="noopener noreferrer">Écrire sur WhatsApp</a>
        <a class="btn outline" href="#formations">Voir les formations</a>
      </div>
      <div class="panel contact-panel">
        <h2>Nos coordonnées</h2>
        <ul class="contact-links">
        <li><a href="https://wa.me/240555250967" target="_blank" rel="noopener noreferrer"><strong>WhatsApp</strong><span>+240 555 250 967</span></a></li>
        <li><a href="https://www.facebook.com/deiciasdevictoria" target="_blank" rel="noopener noreferrer"><strong>Facebook</strong><span>Delicias de Victoria</span></a></li>
        <li><a href="https://www.tiktok.com/@vicky_shop77" target="_blank" rel="noopener noreferrer"><strong>TikTok</strong><span>@vicky_shop77</span></a></li>
      </ul>
      </div>
    </section>`;
}
function renderPage(){if(location.hash!=='#admin'||!admin){stopReceipts?.();stopReceipts=undefined;}if (!studentRoute()) stopWatchingStudent();let route;try{route=decodeURIComponent(location.hash.slice(1)||'accueil')}catch{route='introuvable'};modal.close();clearPlayer();if(studentRoute()){student();if(route==='inscription'&&!authLoading&&!currentUser&&!modal.open)auth('signup');return}if(route==='admin'){adminPage();return}if(route.startsWith('formation/')){const c=courses.find(c=>c.id===route.split('/')[1]);main.innerHTML=c?coursePage(c):title('PAGE INTROUVABLE','Cette formation est introuvable.')+'<div class="container section"><a href="#formations" class="btn">Nos formations →</a></div>';document.title=c?`${c.title} — DULCES VICTORIA`:'DULCES VICTORIA';return}document.title={
  creations:'Nos créations pâtissières — DULCES VICTORIA',
  formations:'Formations vidéo de pâtisserie — DULCES VICTORIA',
  'a-propos':'Notre méthode — DULCES VICTORIA',
  contact:'Contact — DULCES VICTORIA'
}[route] || 'DULCES VICTORIA — Pâtisserie et formations vidéo';
if(route==='accueil')main.innerHTML=home();else if(route==='creations')main.innerHTML=pastryGallery('h1');else if(route==='formations'){main.innerHTML=catalog();filter='all';search=''}else if(route==='a-propos')main.innerHTML=title('L’ÉCOLE DULCES VICTORIA','La passion se transmet.<br><em>Le savoir-faire se construit.</em>','Une école portée par Mme RONINE WAKEU, pour accompagner vos premiers pas dans l’univers de la pâtisserie.')+method()+cta();else if(route==='faq')main.innerHTML=faq();else if(route==='contact')main.innerHTML=contact();else if(legal[route]){const[l,h,t]=legal[route];main.innerHTML=title(l,h)+`<article class="container legal">${t}</article>`}else main.innerHTML=title('PAGE INTROUVABLE','Revenons à l’essentiel.')+'<div class="container section"><a class="btn" href="#accueil">Retour à l’accueil →</a></div>'}
const cmsLabels = {
  accueil:'Accueil', creations:'Nos créations', formations:'Formations',
  'formation/chantilly':'Programme Chantilly', 'formation/creme-au-beurre':'Programme Crème au beurre',
  'formation/gateaux-en-pot':'Programme Gâteaux en pot', 'formation/buches-et-biscuits':'Programme Bûches et biscuits', 'a-propos':'Notre méthode',
  contact:'Contact', faq:'Questions fréquentes', mentions:'Mentions légales',
  confidentialite:'Confidentialité', conditions:'Conditions d’accès',
  espace:'Connexion de l’espace étudiant', admin:'En-tête de l’administration',
  entete:'En-tête du site', 'pied-de-page':'Pied de page', site:'Logo et couleurs'
};
const cmsChrome = {
  entete:document.querySelector('header').innerHTML,
  'pied-de-page':document.querySelector('footer').innerHTML
};
const cmsDescription = document.querySelector('meta[name="description"]')?.content || '';
const cmsAdminTitle = '<h1>Le bureau <em>de l’école.</em></h1><a href="#espace" class="btn outline small">Espace étudiant</a>';
const cmsStudentLanding = () => title('ESPACE ÉTUDIANT','Votre savoir-faire<br><em>a son espace.</em>') +
  '<div class="container section"><div class="panel"><p>Connectez-vous pour retrouver vos commandes, vos formations autorisées et votre progression.</p><div class="actions"><button class="btn">Me connecter</button><button class="btn outline">Créer un compte</button></div></div></div>';
const cmsTemplates = {
  accueil:home, creations:()=>pastryGallery('h1'), formations:()=>catalog(),
  'a-propos':()=>title('L’ÉCOLE DULCES VICTORIA','La passion se transmet.<br><em>Le savoir-faire se construit.</em>','Une école portée par Mme RONINE WAKEU, pour accompagner vos premiers pas dans l’univers de la pâtisserie.')+method()+cta(),
  contact, faq, espace:cmsStudentLanding, admin:()=>cmsAdminTitle
};
let publishedSiteContent = null;
const editedDashboardHeads = new WeakSet();
function cmsTemplate(route) {
  if (Object.hasOwn(cmsChrome,route)) return cmsChrome[route];
  if (route.startsWith('formation/')) {
    const course = courses.find(c=>route===`formation/${c.id}`);
    return course ? coursePage(course) : '';
  }
  if (Object.hasOwn(cmsTemplates,route)) return cmsTemplates[route]();
  if (Object.hasOwn(legal,route)) {
    const [label,heading,body]=legal[route];
    return title(label,heading)+`<article class="container legal">${body}</article>`;
  }
  return '';
}
let factsObserver;
let factsFrame;
function animateHomeFacts() {
  factsObserver?.disconnect();
  cancelAnimationFrame(factsFrame);
  const section = main.querySelector('.home-facts');
  if (!section || matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const counters = [...section.querySelectorAll('dd')].flatMap(node => {
    const match = node.textContent.match(/^(.*?)([0-9]{1,3})([^0-9]*)$/);
    if (!match) return [];
    const label = node.textContent;
    const accessible = document.createElement('span');
    accessible.className = 'visually-hidden';
    accessible.textContent = label;
    const display = document.createElement('span');
    display.setAttribute('aria-hidden','true');
    display.textContent = label;
    node.replaceChildren(accessible,display);
    return [{display,match,label}];
  });
  factsObserver = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) {
      cancelAnimationFrame(factsFrame);
      section.classList.remove('facts-in-view');
      for (const {display,label} of counters) display.textContent = label;
      return;
    }
    section.classList.add('facts-in-view');
    const start = performance.now();
    const tick = now => {
      let pending = false;
      counters.forEach(({display,match:[,prefix,total,suffix],label},index) => {
        const elapsed = Math.max(0,Math.min((now-start-index*130)/1100,1));
        const value = Math.round(Number(total)*(1-(1-elapsed)**3));
        display.textContent = elapsed === 1 ? label : prefix + value + suffix;
        pending ||= elapsed < 1;
      });
      if (pending) factsFrame = requestAnimationFrame(tick);
    };
    factsFrame = requestAnimationFrame(tick);
  },{threshold:.35});
  factsObserver.observe(section);
}
let revealObserver;
function observeReveals(root = main) {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches
      || CSS.supports('(animation-timeline: view()) and (animation-range: entry 0% entry 100%)')) return;
  revealObserver ||= new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (!isIntersecting) continue;
      target.classList.add('reveal-arrived');
      revealObserver.unobserve(target);
    }
  }, {rootMargin:'0px 0px -8% 0px'});
  root.querySelectorAll('.head > *, .creation-card, #catalog > .card, .method > *, .home-countdown-grid > *, .review-layout > *, .course-detail > *, .faq-list > *, .contact-layout > *, .cta .container > *').forEach(target => {
    if (target.getBoundingClientRect().top < innerHeight * .88) return;
    target.classList.add('reveal-next');
    revealObserver.observe(target);
  });
}

const navigation = $('#navigation');
const trainingMenu = $('.training-menu', navigation);
const trainingSummary = $('summary', trainingMenu);
const hoverMenu = matchMedia('(min-width: 781px) and (hover: hover) and (pointer: fine)');
trainingMenu.addEventListener('pointerenter', event => {
  if (event.pointerType === 'mouse' && hoverMenu.matches) trainingMenu.open = true;
});
trainingMenu.addEventListener('pointerleave', () => {
  if (hoverMenu.matches && !trainingMenu.contains(document.activeElement)) trainingMenu.open = false;
});
trainingSummary.addEventListener('click',event => {
  if (event.detail && hoverMenu.matches && trainingMenu.matches(':hover')) {
    event.preventDefault();
    trainingMenu.open = true;
  }
});
trainingMenu.addEventListener('focusout',event => {
  if (!trainingMenu.contains(event.relatedTarget) && !(hoverMenu.matches && trainingMenu.matches(':hover'))) trainingMenu.open = false;
});
document.addEventListener('click',event => {
  if (event.target.closest('a.skip')) {
    event.preventDefault();
    main.focus({preventScroll:true});
    main.scrollIntoView({behavior:'instant',block:'start'});
    return;
  }
  if (!trainingMenu.contains(event.target) || event.target.closest('.training-menu a')) trainingMenu.open = false;
});
document.addEventListener('keydown',event => {
  if (event.key !== 'Escape' || !trainingMenu.open) return;
  trainingMenu.open = false;
  if (trainingMenu.contains(document.activeElement)) trainingSummary.focus();
});

let showcaseObserver;
let showcaseFrame;
let accessObserver;

function setupCreationShowcase() {
  const windows=[...main.querySelectorAll('.showcase-window')];
  if (!windows.length) return;
  const section=windows[0].closest('.preview-showcase');
  const pause=section.querySelector('.preview-pause');
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const all=section.querySelector('[data-creation-filter="all"]');
  const rows=windows.map(el=>({el,repeat:el.querySelector('.showcase-repeat'),direction:Number(el.dataset.galleryDirection),position:0,priorScroll:0,initialized:false}));
  let paused=false, lastAction=-Infinity, previous=0;
  const isLoop=()=>!motion.matches && all.getAttribute('aria-pressed')==='true';
  function step(direction) {
    for(const {el} of rows){
      const max=el.scrollWidth-el.clientWidth,offset=el.scrollLeft;
      const target=direction>0&&offset>=max-3?0:direction<0&&offset<=3?max:offset+direction*el.clientWidth*.75;
      el.scrollTo({left:target,behavior:motion.matches?'instant':'smooth'});
    }
  }
  section.querySelectorAll('[data-gallery-step]').forEach(button=>button.addEventListener('click',()=>{
    lastAction=performance.now(); step(Number(button.dataset.galleryStep));
  }));
  for(const {el} of rows) for(const type of ['pointerdown','pointerup','pointercancel','wheel','keydown'])
    el.addEventListener(type,()=>{lastAction=performance.now();},{passive:true});
  section.querySelectorAll('[data-creation-filter]').forEach(button=>button.addEventListener('click',()=>{
    for(const row of rows){row.initialized=false;row.el.scrollLeft=0;}
    previous=0;
  }));
  pause.hidden=motion.matches;
  pause.addEventListener('click',()=>{
    paused=!paused;previous=0;
    pause.textContent=paused?'Reprendre le défilement':'Mettre le défilement en pause';
  });
  function frame(now) {
    if (isLoop() && !paused && !document.hidden && !modal.open && !windows.some(el=>el.matches(':focus-within')) && now-lastAction>1700) {
      for(const row of rows){
        const {el,repeat,direction}=row,first=repeat.previousElementSibling;
        const loopWidth=repeat.offsetLeft-first.offsetLeft;
        if(loopWidth<=el.clientWidth)continue;
        if(!row.initialized){row.position=direction<0?loopWidth:0;row.initialized=true;el.scrollLeft=row.position;}
        else if(el.scrollLeft!==row.priorScroll)row.position=el.scrollLeft;
        if(previous){row.position=((row.position+direction*Math.min(now-previous,50)*.05)%loopWidth+loopWidth)%loopWidth;el.scrollLeft=row.position;}
        row.priorScroll=el.scrollLeft;
      }
      previous=now;
    } else previous=0;
    showcaseFrame=requestAnimationFrame(frame);
  }
  if(!('IntersectionObserver' in window)){showcaseFrame=requestAnimationFrame(frame);return;}
  showcaseObserver=new IntersectionObserver(([entry])=>{
    cancelAnimationFrame(showcaseFrame);previous=0;
    if(entry.isIntersecting)showcaseFrame=requestAnimationFrame(frame);
  },{threshold:.05});
  showcaseObserver.observe(section);
}

function setupMobileCourseAccess() {
  const bar=main.querySelector('.mobile-course-access');
  const opening=main.querySelector('.course-preview') || main.querySelector('.course-intro');
  const checkout=main.querySelector('.course-enroll');
  if (!bar || !opening || !checkout || !('IntersectionObserver' in window)) return;
  accessObserver=new IntersectionObserver(()=>{
    const afterOpening=opening.getBoundingClientRect().bottom<=0;
    const checkoutBounds=checkout.getBoundingClientRect();
    bar.hidden=!afterOpening || (checkoutBounds.bottom>0 && checkoutBounds.top<innerHeight);
  });
  accessObserver.observe(opening);
  accessObserver.observe(checkout);
}

main.addEventListener('contextmenu',event=>{if(event.target.closest(".course-preview-video"))event.preventDefault();});
main.addEventListener('click',event=>{
  const filterButton=event.target.closest('[data-creation-filter]');
  if (filterButton) {
    const target=document.getElementById(filterButton.getAttribute('aria-controls'));
    const ids=creationCategories.find(([key])=>key===filterButton.dataset.creationFilter)?.[2];
    filterButton.parentElement.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed', String(button===filterButton)));
    target.querySelectorAll('[data-creation-item]').forEach(item=>{item.hidden=Boolean(ids && !ids.includes(item.dataset.creationItem));});
    target.scrollLeft=0;
    target.querySelectorAll('.showcase-window').forEach(el=>{el.scrollLeft=0;});
    return;
  }
  const galleryButton=event.target.closest('[data-creation-preview]');
  if (galleryButton && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    showCreation(galleryButton.dataset.creationPreview);
    return;
  }
  if (event.target.closest('[data-view-program]')) {
    const heading=document.getElementById('course-program-title');
    heading.focus({preventScroll:true});
    heading.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
});

function render() {
  cancelAnimationFrame(showcaseFrame);
  showcaseObserver?.disconnect();
  accessObserver?.disconnect();
  revealObserver?.disconnect();
  const page = location.hash || '#accueil';
  trainingMenu.classList.toggle('training-current', page === '#formations' || page.startsWith('#formation/'));
  navigation.querySelectorAll('a').forEach(link => {
    if (link.hash === page) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  if (location.hash === '#admin-contenu') {
    modal.close();
    clearPlayer();
    document.title = 'Éditeur du site — DULCES VICTORIA';
    if (!currentUser || !admin) {
      main.innerHTML = adminGate();
      return;
    }
    main.innerHTML = '<div class="container dashboard"><div class="dashboard-head"><h1>Contenu du site</h1><a class="btn outline small" href="#admin">Retour à l’administration</a></div><section class="panel" id="site-editor"></section></div>';
    const editorUser = currentUser;
    void mountSiteEditor($('#site-editor'), {
      labels:cmsLabels, template:cmsTemplate,
      allowed:()=>currentUser===editorUser && admin && location.hash==='#admin-contenu',
      load:backend.loadSiteEditor, save:backend.saveSiteEditor
    });
    return;
  }
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.content = cmsDescription;
  renderPage();
  const route = location.hash.slice(1) || 'accueil';
  if (Object.hasOwn(cmsLabels,route) && !Object.hasOwn(cmsChrome,route) && route!=='admin' && route!=='site' && route!=='conditions' &&
    (route!=='espace' || (!authLoading && !currentUser))) applyEditorialPage(main,publishedSiteContent,route);
  animateHomeFacts();
  observeReveals();
  setupCreationShowcase();
  setupMobileCourseAccess();
}
new MutationObserver(()=>{
  if (location.hash!=='#admin' || !currentUser || !admin) return;
  const heading=$('.dashboard-head',main);
  if (!heading || editedDashboardHeads.has(heading)) return;
  editedDashboardHeads.add(heading);
  applyEditorialPage(heading,publishedSiteContent,'admin');
  const link=document.createElement('a');
  link.href='#admin-contenu';
  link.className='btn small';
  link.textContent='Éditer le site';
  heading.append(link);
}).observe(main,{childList:true,subtree:true});
void backend.watchSiteContent(data=>{
  publishedSiteContent=data;
  applyGlobalContent(data);
  if (studentRoute() || /^#(?:admin|admin-contenu)$/.test(location.hash)) return;
  render();
}).catch(()=>{});
setInterval(()=>{
  const countdown = main.querySelector('[data-home-countdown]:not([hidden])');
  if (countdown) updateCountdown(countdown);
}, 1000);
function applyFilters(){const results=courses.filter(c=>(filter==='all'||c.category===filter)&&`${c.title} ${c.short} ${c.groups.flat(2).join(' ')}`.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(search.normalize('NFD').replace(/[\u0300-\u036f]/g,'')));$('#catalog').innerHTML=results.length?results.map(card).join(''):'<p class="empty" role="status">Aucune formation ne correspond à votre recherche.</p>';observeReveals($('#catalog'))}
document.addEventListener('click',async e=>{if(e.target.closest('[data-admin-retry]')){location.reload();return}const authButton=e.target.closest('[data-auth]');if(authButton){auth(authButton.dataset.auth);return}const en=e.target.closest('[data-enroll]');if(en){enroll(en.dataset.enroll,en.hasAttribute('data-resume'),true);return}if(e.target.closest('[data-logout]')){try{await backend.logout();toast('Vous êtes déconnecté.')}catch(err){toast(errorMessage(err))}return}const f=e.target.closest('[data-filter]');if(f){filter=f.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>{x.classList.toggle('active',x===f);x.setAttribute('aria-pressed',String(x===f))});applyFilters();return}if(e.target.closest('[data-refresh]'))render();const d=e.target.closest('[data-decision]');if(d){if(d.dataset.decision==='revoked'&&!confirm('Confirmer le retrait ou le refus de cet accès ?'))return;d.disabled=true;try{await backend.adminUpdateEnrollment(d.dataset.id,d.dataset.decision,initialCatalog());await adminPage();toast('Accès mis à jour.')}catch(err){toast(errorMessage(err));d.disabled=false}}});document.addEventListener('input',e=>{if(e.target.matches('.search')){search=e.target.value.toLocaleLowerCase('fr');applyFilters()}});
$('.menu').onclick=()=>{trainingMenu.open=false;const expanded=$('.menu').getAttribute('aria-expanded')==='true';$('.menu').setAttribute('aria-expanded',String(!expanded));$('.menu').setAttribute('aria-label',expanded?'Ouvrir le menu':'Fermer le menu');$('#navigation').classList.toggle('open',!expanded)};$('#account').onclick=()=>{if(currentUser)location.hash='espace';else auth('login')};window.addEventListener('hashchange',()=>{trainingMenu.open=false;$('#navigation').classList.remove('open');$('.menu').setAttribute('aria-expanded','false');$('.menu').setAttribute('aria-label','Ouvrir le menu');render();window.scrollTo(0,0);main.focus({preventScroll:true})});$('#year').textContent=new Date().getFullYear();render();
try {
  ready = await backend.backendReady();
  if (ready) {
    await backend.watchAuth((user, meta = {}) => {
      authLoading = false;
      if (currentUser !== user) stopWatchingStudent();
      currentUser = user;
      admin = Boolean(meta.isAdmin);
      adminCheckFailed = Boolean(meta.adminCheckFailed);
      void connectPending(user);
          $('#account').textContent = user ? 'Mon espace ↗' : 'Connexion ↗';
      if (studentRoute() || ['#admin','#admin-contenu','#contact'].includes(location.hash)) render();
    });
  }
} catch (error) {
  console.error('Backend unavailable:', error?.code || error?.message);
  ready = false;
}
if (!ready) {
  authLoading = false;
  if (studentRoute() || ['#admin','#admin-contenu'].includes(location.hash)) render();
}
