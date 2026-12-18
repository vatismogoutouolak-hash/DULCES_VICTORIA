const themeLabels = { cocoa: 'Graphite', terra: 'Accent', cream: 'Fond', ink: 'Texte' };
const themeDefaults = { cocoa: '#352735', terra: '#a81f74', cream: '#fff5fb', ink: '#352735' };
const officialLogo = '/logo-dulces-victoria.webp';
const pages = { home: 'accueil', student: 'espace', admin: 'admin' };
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const map = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
const color = value => typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value);

function parse(value) {
  try { return map(JSON.parse(value || '{}')); } catch { return {}; }
}

export function readEditorialPage(document, route) {
  const part = route === 'admin' ? 'admin' : route === 'espace' ? 'student' : 'home';
  return map(parse(document?.pages?.[part]).spa?.routes?.[route]);
}

export function validatedCourseRating(value) {
  const {average, count} = map(value);
  if (!Number.isFinite(average) || average < 1 || average > 5 || !Number.isSafeInteger(count) || count < 1) return null;
  return {average, count};
}

export const reviewCountries = {
  CM:'Cameroun', CI:'Côte d’Ivoire', BJ:'Bénin', TG:'Togo', GQ:'Guinée équatoriale',
  CA:'Canada', FR:'France'
};
const reviewLimit = 20;

export function readStudentReviews(data) {
  if (!Array.isArray(data)) return [];
  return data.slice(0, reviewLimit).flatMap(value => {
    const entry = map(value);
    const name = text(entry.name,80).trim();
    const quote = text(entry.quote,600).trim();
    if (!name || !quote || !validatedCourseRating({average:entry.score,count:1}) || entry.consent!==true) return [];
    return [{name,quote,score:entry.score,country:own(reviewCountries,entry.country)?entry.country:'',
      photo:safeEditorialURL(entry.photo,true), creationPhoto:safeEditorialURL(entry.creationPhoto,true)}];
  });
}

export function contentRevision(document) {
  const revision = parse(document?.pages?.home).spa?.revision;
  if (typeof revision === 'string' && /^[a-f0-9-]{36}$/i.test(revision)) return revision;
  const ts = document?.updatedAt;
  return ts ? `${ts.seconds}.${ts.nanoseconds}` : null;
}

export function safeEditorialURL(value, image = false) {
  if (typeof value !== 'string' || value.length > (image ? 125000 : 2048)) return '';
  if (/[\x00-\x20\x7f<>"'\\]/.test(value)) return '';
  if (/^\/(?!\/)[A-Za-z0-9_./?%&#=+-]+$/.test(value)) return value;
  if (image && /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return value;
  if (!image && /^#[a-z0-9/-]+$/i.test(value)) return value;
  if (!image && /^mailto:[^@?]+@[^@?]+$/i.test(value)) return value;
  if (!image && /^tel:\+?[0-9-]{5,20}$/i.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function idFor(value) {
  let hash = 2166136261;
  for (const c of value) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(36);
}

function inspect(root) {
  const fields = [];
  const counters = new Map();
  const ignore = 'form,script,style,template,svg,video,#account,#year,.menu,[aria-hidden="true"],[data-cms-exclude]';
  const add = (kind, node, original, label) => {
    const fingerprint = `${kind}-${idFor(original.trim())}`;
    const number = counters.get(fingerprint) || 0;
    counters.set(fingerprint, number+1);
    fields.push({id: `${fingerprint}-${number}`, kind, node, original, label});
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    const value = node.textContent.trim();
    if (!value || !parent || parent.closest(ignore)) continue;
    add('text', node, node.textContent, value.slice(0, 85));
  }
  for (const node of root.querySelectorAll('a[href], img[src], picture source[srcset]')) {
    if (node.closest(ignore)) continue;
    const attr = node.tagName === 'A' ? 'href' : node.tagName === 'SOURCE' ? 'srcset' : 'src';
    const label = node.tagName === 'SOURCE' ? 'Image mobile' : node.getAttribute('alt') || node.textContent.trim() || 'Image';
    add(attr, node, node.getAttribute(attr), label);
  }
  return fields;
}

function sectionList(root) {
  const seen = new Map();
  return Array.from(root.children).filter(node => !node.matches('[data-cms-exclude]')).map(node => {
    const label = node.querySelector('h1,h2,h3')?.textContent.trim() || node.textContent.trim().slice(0, 65);
    const token = idFor((node.className || node.tagName) + ':' + label);
    const occurrence = seen.get(token) || 0;
    seen.set(token, occurrence+1);
    return {id:`section-${token}-${occurrence}`, label, node};
  });
}

function applyFields(fields, edits) {
  for (const {id, kind, node, original} of fields) {
    const value = map(edits.fields)[id];
    if (kind === 'text') node.textContent = typeof value === 'string' ? text(value, 10000) : original;
    else node.setAttribute(kind, safeEditorialURL(value, kind !== 'href') || original);
  }
}

function applySections(root, sections, edits) {
  const byId = new Map(sections.map(section => [section.id, section.node]));
  const hidden = Array.isArray(edits.hidden) ? edits.hidden : [];
  const order = Array.isArray(edits.order) ? edits.order : [];
  for (const {id,node} of sections) node.hidden = hidden.includes(id);
  for (const id of new Set([...order, ...byId.keys()])) {
    const node = byId.get(id);
    if (node?.parentNode === root) root.append(node);
  }
  root.querySelectorAll(':scope > [data-cms-block]').forEach(node => node.remove());
  for (const block of (Array.isArray(edits.blocks) ? edits.blocks : []).slice(0, 12)) {
    const data = map(block);
    const section = document.createElement('section');
    section.className = 'container section cms-block';
    section.dataset.cmsBlock = '';
    const heading = document.createElement('h2');
    heading.textContent = text(data.title, 200);
    const paragraph = document.createElement('p');
    paragraph.textContent = text(data.text, 10000);
    section.append(heading, paragraph);
    const image = safeEditorialURL(data.image, true);
    if (image) {
      const img = document.createElement('img');
      img.src = image;
      img.alt = text(data.title, 200);
      img.loading = 'lazy';
      section.append(img);
    }
    const link = safeEditorialURL(data.link);
    if (link) {
      const a = document.createElement('a');
      a.href = link;
      a.className = 'btn outline';
      a.textContent = text(data.label, 100) || 'En savoir plus';
      section.append(a);
    }
    root.append(section);
  }
}

const defaultCountdownDeadline = '2026-12-04T08:16';
const countdownDateFormat = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Malabo'
});

function countdownDeadline(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return NaN;
  // Malabo uses UTC+01 year-round. Round-trip to reject nonexistent dates.
  const local = Date.parse(`${value}Z`);
  if (!Number.isFinite(local) || new Date(local).toISOString().slice(0, 16) !== value) return NaN;
  return local - 3600000;
}

export function updateCountdown(section, now = Date.now()) {
  const deadline = countdownDeadline(section.dataset.deadline);
  const remaining = section.dataset.pausedRemaining === '' || section.dataset.pausedRemaining === undefined
    ? Math.ceil((deadline - now) / 1000) : Number(section.dataset.pausedRemaining);
  section.hidden = !(remaining > 0);
  if (section.hidden) return;
  const values = [Math.floor(remaining / 3600),
    Math.floor(remaining / 60) % 60, remaining % 60];
  section.querySelectorAll('[data-countdown-unit]').forEach((node, index) => {
    const value = String(values[index]).padStart(2, '0');
    if (node.textContent === value) return;
    node.textContent = value;
    if (node.animate && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      node.animate([{opacity: .55, transform:'translateY(3px)'}, {opacity: 1, transform:'translateY(0)'}],
        {duration: 220, easing: 'ease-out'});
    }
  });
}

function configureCountdown(root, edits) {
  const section = root.querySelector('[data-home-countdown]');
  if (!section) return;
  const countdown = map(edits.countdown);
  section.dataset.deadline = section.hidden || countdown.enabled === false ? '' : (countdown.deadline ?? defaultCountdownDeadline);
  const paused = section.dataset.deadline && Number.isSafeInteger(countdown.pausedRemaining)
    && countdown.pausedRemaining > 0;
  section.dataset.pausedRemaining = paused ? String(countdown.pausedRemaining) : '';
  const deadline = countdownDeadline(section.dataset.deadline);
  const caption = section.querySelector('[data-countdown-caption]');
  caption.hidden = paused;
  if (!paused && Number.isFinite(deadline)) {
    const date = section.querySelector('[data-countdown-date]');
    date.dateTime = new Date(deadline).toISOString();
    date.textContent = countdownDateFormat.format(deadline);
  }
  updateCountdown(section);
}

export function applyEditorialPage(root, data, route) {
  const edits = readEditorialPage(data, route);
  const sections = sectionList(root);
  applyFields(inspect(root), edits);
  if (route !== 'admin' && route !== 'espace') applySections(root, sections, edits);
  if (route === 'accueil') configureCountdown(root, edits);
  if (typeof edits.title === 'string' && edits.title.trim()) document.title = text(edits.title, 180);
  if (typeof edits.description === 'string') {
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.content = text(edits.description, 500);
  }
}

export function applyGlobalContent(data) {
  const legacyHome = parse(data?.pages?.home);
  const global = {...legacyHome, ...readEditorialPage(data, 'site')};
  const theme = global.brandPalette === 'official' ? map(data?.theme) : {};
  for (const name of Object.keys(themeLabels)) {
    if (color(theme[name])) document.documentElement.style.setProperty(`--${name}`, theme[name]);
    else document.documentElement.style.removeProperty(`--${name}`);
  }
  for (const [tag, route] of [['header', 'entete'], ['footer', 'pied-de-page']]) {
    const root = document.querySelector(tag);
    if (!root) continue;
    if (!globalFields.has(root)) globalFields.set(root, inspect(root));
    applyFields(globalFields.get(root), readEditorialPage(data, route));
    root.querySelectorAll('.brand').forEach(brand => {
      const image = brand.querySelector('img');
      if (!image) return;
      image.src = safeEditorialURL(global.brandLogo, true) || officialLogo;
      image.alt = text(global.brandLogoAlt, 120) || 'Dulces Victoria';
    });
  }
}

const globalFields = new WeakMap();

export function validateEditorDocument(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !data.pages || !data.theme) return false;
  return Object.keys(data.pages).length === 3 && Object.keys(pages).every(key => {
    if (typeof data.pages[key] !== 'string' || data.pages[key].length > 250000) return false;
    try {
      const parsed = JSON.parse(data.pages[key]);
      return !!parsed && typeof parsed === 'object' && !Array.isArray(parsed);
    } catch { return false; }
  }) && typeof data.theme === 'object' && !Array.isArray(data.theme) &&
    Object.entries(data.theme).every(([key, value]) => own(themeLabels, key) && color(value));
}

async function imageData(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 15000000) {
    throw Error('Choisissez une image PNG, JPG ou WebP de moins de 15 Mo.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.68, 0.53, 0.4]) {
      const data = canvas.toDataURL('image/webp', quality);
      if (data.length <= 125000 && safeEditorialURL(data, true)) return data;
    }
    throw Error('L’image reste trop lourde. Utilisez une version plus légère ou une adresse HTTPS.');
  } finally { bitmap.close(); }
}

export async function mountSiteEditor(target, opts) {
  let draft;
  let revisions;
  let published;
  let active = 'accueil';
  let busy = false;
  let dirty = false;
  let changeSerial = 0;
  let snapshot = {};
  let source;
  target.innerHTML = '<h2>Éditer le site</h2><p role="status">Chargement du contenu…</p>';
  const alive = () => target.isConnected && opts.allowed();
  try {
    const data = await opts.load();
    if (!alive()) return;
    published = data.published;
    const saved = data.draft || published;
    draft = {pages: {home: '{}', student: '{}', admin: '{}', ...saved?.pages}, theme: {...saved?.theme}};
    revisions = {draft:contentRevision(data.draft), published:contentRevision(published)};
  } catch {
    if (alive()) target.innerHTML = '<h2>Éditer le site</h2><p role="status">Impossible de charger l’éditeur. Vérifiez les droits du compte et la publication des règles Firebase.</p>';
    return;
  }
  target.innerHTML = `<h2>Éditer le site</h2>
    <p>Modifiez les textes, images et liens, vérifiez l’aperçu, puis publiez vos changements.</p>
    <div class="cms-actions">
      <label>Page ou zone<select data-cms-tab></select></label>
      <button class="btn outline small" type="button" data-cms-save>Enregistrer le brouillon</button>
      <button class="btn small" type="button" data-cms-publish>Publier</button>
      <button class="btn outline small" type="button" data-cms-export>Exporter</button>
      <button class="btn outline small" type="button" data-cms-revert>Reprendre la version publiée</button>
      <label class="cms-import">Importer une sauvegarde JSON<input type="file" accept=".json,application/json" data-cms-import></label>
    </div>
    <p role="status" aria-live="polite" data-cms-status></p>
    <div class="cms-grid"><div data-cms-fields></div><div class="cms-preview"><h3>Aperçu</h3><div data-cms-preview inert></div></div></div>`;
  const $ = selector => target.querySelector(selector);
  const fields = $('[data-cms-fields]');
  const preview = $('[data-cms-preview]');
  const menu = $('[data-cms-tab]');
  const say = value => { $('[data-cms-status]').textContent = value; };
  const part = () => active === 'admin' ? 'admin' : active === 'espace' ? 'student' : 'home';
  const selected = () => readEditorialPage(draft, active);
  function record(change) {
    const key = part();
    const value = parse(draft.pages[key]);
    value.spa = map(value.spa);
    value.spa.routes = map(value.spa.routes);
    value.spa.routes[active] = {...selected(), ...change};
    draft.pages[key] = JSON.stringify(value);
    dirty = true;
    changeSerial++;
    say('Modifications non enregistrées.');
    paint();
  }
  function control(label, value, setter, kind='text', max=10000) {
    const labelNode = document.createElement('label');
    const input = document.createElement(kind === 'textarea' ? 'textarea' : 'input');
    if (kind !== 'textarea') input.type = kind === 'color' ? 'color' : 'text';
    input.value = value || '';
    input.maxLength = max;
    input.oninput = () => setter(input.value);
    labelNode.append(label, input);
    return labelNode;
  }
  function imageControl(label, value, setter) {
    const box = document.createElement('div');
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = 'image/png,image/jpeg,image/webp';
    file.setAttribute('aria-label', `Importer ${label}`);
    const address = control(label, value.startsWith('data:') ? '' : value, setter, 'text', 2048);
    file.onchange = async () => {
      if (!file.files[0]) return;
      const page = active;
      try {
        const data = await imageData(file.files[0]);
        if (!alive() || page !== active) return;
        address.querySelector('input').value = '';
        setter(data);
      } catch (error) { if (alive()) say(error.message); }
    };
    box.append(address, file);
    return box;
  }
  function paint() {
    if (active === 'site') {
      preview.replaceChildren();
      for (const key of ['cocoa','terra','cream','ink']) preview.style.setProperty(`--${key}`, readEditorialPage(draft,'site').brandPalette === 'official' && color(draft.theme[key]) ? draft.theme[key] : themeDefaults[key]);
      const heading = document.createElement('h3');
      heading.textContent = 'Dulces Victoria';
      const logo = safeEditorialURL(selected().brandLogo, true) || officialLogo;
      if (logo) {
        const image = document.createElement('img');
        image.src = logo;
        image.alt = text(selected().brandLogoAlt, 120) || 'Dulces Victoria';
        preview.append(image);
      } else preview.append(heading);
      return;
    }
    for (const key of Object.keys(themeLabels)) preview.style.setProperty(`--${key}`, readEditorialPage(draft,'site').brandPalette === 'official' && color(draft.theme[key]) ? draft.theme[key] : themeDefaults[key]);
    preview.replaceChildren(source.cloneNode(true));
    const root = preview.firstElementChild;
    const sections = sectionList(root);
    applyFields(inspect(root), selected());
    if (!['entete','pied-de-page','espace','admin'].includes(active)) applySections(root, sections, selected());
    if (active === 'accueil') configureCountdown(root, selected());
    root.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  }
  function group(label) {
    const section = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = label;
    section.append(summary);
    fields.append(section);
    return section;
  }
  function draw() {
    fields.replaceChildren();
    const data = selected();
    if (active === 'site') {
      fields.append(imageControl('Logo', text(data.brandLogo, 125000) || officialLogo, value => record({brandLogo:value})));
      fields.append(control('Description du logo', data.brandLogoAlt, value => record({brandLogoAlt:value}), 'text', 120));
      const theme = group('Couleurs globales');
      theme.open = true;
      for (const [key,label] of Object.entries(themeLabels)) theme.append(control(label, (data.brandPalette === 'official' && draft.theme[key]) || themeDefaults[key], value => {
        if (selected().brandPalette !== 'official') draft.theme = {...themeDefaults};
        draft.theme[key]=value;
        record({brandPalette:'official'});
      }, 'color'));
      paint();
      return;
    }
    source = document.createElement('div');
    source.innerHTML = opts.template(active);
    snapshot = {fields:inspect(source),sections:sectionList(source)};
    if (!['entete','pied-de-page'].includes(active)) {
      const seo = group('Titre et description de la page');
      seo.append(control('Titre', data.title || '', value=>record({title:value}), 'text', 180),
        control('Description', data.description || '', value=>record({description:value}), 'textarea', 500));
    }
    if (active.startsWith('formation/')) {
      const box = group('Avis sur la formation');
      const rating = map(data.rating);
      for (const [key, label, max, step] of [
        ['average', 'Note moyenne sur 5', 5, 'any'],
        ['count', 'Nombre d’avis publiés', Number.MAX_SAFE_INTEGER, '1']
      ]) {
        const field = document.createElement('label');
        field.textContent = label;
        const input = document.createElement('input');
        input.type = 'number';
        input.min = '1';
        input.max = String(max);
        input.step = step;
        input.value = rating[key] ?? '';
        input.oninput = () => record({rating:{...map(selected().rating), [key]:input.value === '' ? null : input.valueAsNumber}});
        field.append(input);
        box.append(field);
      }
      const written = group('Témoignages des élèves');
      const reviews = Array.isArray(data.reviews) ? data.reviews.slice(0,reviewLimit) : [];
      const update = (index, patch) => {
        const entries = selected().reviews.slice();
        entries[index] = {...entries[index],...patch};
        record({reviews:entries});
      };
      reviews.forEach((value,index) => {
        const review = map(value);
        const fieldset = document.createElement('fieldset');
        const heading = document.createElement('legend');
        heading.textContent = `Témoignage ${index+1}`;
        fieldset.append(heading,
          control('Nom à afficher',review.name,value=>update(index,{name:value}),'text',80),
          control('Témoignage',review.quote,value=>update(index,{quote:value}),'textarea',600));
        const country = document.createElement('select');
        for (const [key,label] of [['','Pays non indiqué'],...Object.entries(reviewCountries)]) country.add(new Option(label,key));
        country.value = review.country || '';
        country.onchange = () => update(index,{country:country.value});
        const countryLabel = document.createElement('label');
        countryLabel.append('Pays',country);
        const score = document.createElement('input');
        score.type='number';
        score.min='1';
        score.max='5';
        score.step='0.1';
        score.value=review.score ?? '';
        score.oninput=()=>update(index,{score:score.valueAsNumber});
        const scoreLabel=document.createElement('label');
        scoreLabel.append('Note sur 5',score);
        const consent=document.createElement('input');
        consent.type='checkbox';
        consent.checked=review.consent===true;
        consent.onchange=()=>update(index,{consent:consent.checked});
        const consentLabel=document.createElement('label');
        consentLabel.append(consent,' Accord de publication du texte et des photos ajoutées');
        const remove=document.createElement('button');
        remove.type='button';
        remove.textContent='Retirer ce témoignage';
        remove.onclick=()=>{record({reviews:selected().reviews.filter((_,i)=>i!==index)});draw();fields.querySelector('[data-student-reviews]').open=true;};
        fieldset.append(countryLabel,scoreLabel,
          imageControl('Photo facultative',text(review.photo,125000),value=>update(index,{photo:value})),
          imageControl('Photo de la réalisation (facultative)',text(review.creationPhoto,125000),value=>update(index,{creationPhoto:value})),consentLabel,remove);
        written.append(fieldset);
      });
      const add=document.createElement('button');
      add.type='button';
      add.textContent='Ajouter un témoignage';
      add.disabled=reviews.length>=reviewLimit;
      add.onclick=()=>{record({reviews:[...reviews,{}]});draw();fields.querySelector('[data-student-reviews]').open=true;};
      written.dataset.studentReviews='';
      written.append(add);
      const hint = document.createElement('p');
      hint.textContent = 'Renseignez la moyenne et le nombre d’avis recueillis. Laissez les deux champs vides si aucun avis n’est publié.';
      box.append(hint);
    }
    if (active === 'accueil') {
      const countdown = map(data.countdown);
      const box = group('Compte à rebours');
      box.open = true;
      const enabled = document.createElement('label');
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = countdown.enabled !== false;
      toggle.onchange = () => record({countdown:{...map(selected().countdown), enabled:toggle.checked}});
      enabled.append(toggle, 'Afficher le compte à rebours');
      const deadline = document.createElement('label');
      const date = document.createElement('input');
      date.type = 'datetime-local';
      date.value = countdown.deadline ?? defaultCountdownDeadline;
      date.oninput = () => record({countdown:{...map(selected().countdown), deadline:date.value, pausedRemaining:null}});
      deadline.append('Échéance (heure de Guinée équatoriale)', date);
      const malaboInput = milliseconds => new Date(milliseconds + 3600000).toISOString().slice(0,16);
      function timerButton(label, action) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn outline small';
        button.textContent = label;
        button.onclick = () => { action(map(selected().countdown)); draw(); };
        return button;
      }
      const restart = timerButton('Relancer pour 16 heures', settings =>
        record({countdown:{...settings, enabled:true, pausedRemaining:null,
          deadline:malaboInput(Date.now() + 16 * 3600000)}}));
      const pause = timerButton(countdown.pausedRemaining ? 'Reprendre le compteur' : 'Mettre le compteur en pause', settings => {
        if (settings.pausedRemaining) {
          record({countdown:{...settings, pausedRemaining:null,
            deadline:malaboInput(Date.now() + settings.pausedRemaining * 1000)}});
        } else {
          const remaining = Math.ceil((countdownDeadline(settings.deadline ?? defaultCountdownDeadline) - Date.now()) / 1000);
          if (remaining > 0) record({countdown:{...settings, pausedRemaining:remaining}});
        }
      });
      box.append(enabled, deadline, restart, ' ', pause);
    }
    for (const [kind,label] of [['text','Textes'],['href','Liens'],['src','Images'],['srcset','Images mobiles']]) {
      const selectedFields = snapshot.fields.filter(field => field.kind === kind);
      if (!selectedFields.length) continue;
      const box = group(label);
      if (kind === 'text') box.open = true;
      for (const field of selectedFields) {
        const set = value => record({fields:{...map(selected().fields),[field.id]:value}});
        const current = typeof data.fields?.[field.id] === 'string' ? data.fields[field.id] : field.original;
        box.append(kind === 'src' || kind === 'srcset' ? imageControl(field.label, current, set) :
          control(field.label, current, set, kind === 'text' ? 'textarea' : 'text', kind === 'text' ? 10000 : 2048));
      }
    }
    if (!['entete','pied-de-page','espace','admin'].includes(active)) {
      const layout = group('Ordre et visibilité des sections');
      const ordered = [...new Set([...(Array.isArray(data.order) ? data.order : []),...snapshot.sections.map(s=>s.id)])]
        .map(id => snapshot.sections.find(s=>s.id===id)).filter(Boolean);
      for (const [i,section] of ordered.entries()) {
        const row = document.createElement('div');
        row.className = 'cms-section-order';
        const label = document.createElement('label');
        const shown = document.createElement('input');
        shown.type = 'checkbox';
        shown.checked = !(Array.isArray(data.hidden) && data.hidden.includes(section.id));
        shown.onchange = () => {
          const hidden = new Set(Array.isArray(selected().hidden) ? selected().hidden : []);
          if (shown.checked) hidden.delete(section.id);
          else hidden.add(section.id);
          record({hidden:[...hidden]});
        };
        label.append(shown, section.label || 'Section');
        row.append(label);
        for (const [step,caption] of [[-1,'Monter'],[1,'Descendre']]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = caption;
          button.disabled = i+step < 0 || i+step >= ordered.length;
          button.onclick = () => {
            const ids = ordered.map(s=>s.id);
            [ids[i],ids[i+step]]=[ids[i+step],ids[i]];
            record({order:ids});
            draw();
          };
          row.append(button);
        }
        layout.append(row);
      }
      const extras = group('Sections de contenu supplémentaires');
      const blocks = Array.isArray(data.blocks) ? data.blocks : [];
      for (const [i,entry] of blocks.slice(0,12).entries()) {
        const block = map(entry);
        const box = document.createElement('fieldset');
        const legend = document.createElement('legend');
        legend.textContent = `Section ${i+1}`;
        const update = (key,value) => {
          const items = [...selected().blocks];
          items[i] = {...map(items[i]),[key]:value};
          record({blocks:items});
        };
        box.append(legend,
          control('Titre',block.title,v=>update('title',v),'text',200),
          control('Texte',block.text,v=>update('text',v),'textarea'),
          imageControl('Image',text(block.image,125000),v=>update('image',v)),
          control('Lien',block.link,v=>update('link',v),'text',2048),
          control('Libellé du lien',block.label,v=>update('label',v),'text',100));
        const remove = document.createElement('button');
        remove.type='button'; remove.textContent='Retirer cette section';
        remove.onclick=()=>{record({blocks:selected().blocks.filter((_,idx)=>idx!==i)});draw();};
        box.append(remove);
        extras.append(box);
      }
      const add = document.createElement('button');
      add.type='button'; add.textContent='Ajouter une section';
      add.disabled = blocks.length >= 12;
      add.onclick=()=>{record({blocks:[...(selected().blocks || []),{title:'Nouvelle section'}]});draw();};
      extras.append(add);
    }
    paint();
  }
  for (const [route,label] of Object.entries(opts.labels)) {
    const option = document.createElement('option');
    option.value=route;
    option.textContent=label;
    menu.append(option);
  }
  menu.value=active;
  menu.onchange=()=>{active=menu.value;draw();};
  async function save(publish) {
    if (busy || !alive()) return;
    const countdown = map(readEditorialPage(draft, 'accueil').countdown);
    if (countdown.enabled !== false && !Number.isFinite(countdownDeadline(countdown.deadline ?? defaultCountdownDeadline))) {
      say('Renseignez une échéance valide pour le compte à rebours ou désactivez-le.');
      return;
    }
    for (const route of Object.keys(opts.labels).filter(key => key.startsWith('formation/'))) {
      const rating = map(readEditorialPage(draft, route).rating);
      if ((rating.average != null || rating.count != null) && !validatedCourseRating(rating)) {
        say(`Renseignez une note de 1 à 5 et un nombre entier d’avis pour ${opts.labels[route]}, ou videz les deux champs.`);
        return;
      }
    }
    if (!validateEditorDocument(draft)) { say('Le contenu dépasse la limite de 250 000 caractères par page. Allégez les images.'); return; }
    const value = structuredClone(draft);
    const savedSerial = changeSerial;
    const home = parse(value.pages.home);
    home.spa={...map(home.spa),revision:crypto.randomUUID()};
    value.pages.home=JSON.stringify(home);
    if (!validateEditorDocument(value)) { say('Le contenu dépasse la limite autorisée.'); return; }
    busy=true;
    const buttons = Array.from(target.querySelectorAll('button'));
    for (const b of buttons) if (!b.disabled) {b.disabled=true;b.dataset.cmsBusy='';}
    say(publish ? 'Publication…' : 'Enregistrement…');
    try {
      await opts.save(value,revisions,publish);
      if (!alive()) return;
      const revision=contentRevision(value);
      revisions = {...revisions,draft:revision,...(publish?{published:revision}:{})};
      if (publish) published=value;
      dirty = changeSerial !== savedSerial;
      say((publish ? 'Contenu publié.' : 'Brouillon enregistré.') + (dirty ? ' Des modifications plus récentes restent à enregistrer.' : ''));
    } catch (error) {
      if (alive()) say(error.code === 'cms-conflict' ? 'Le contenu a changé dans une autre fenêtre. Exportez vos modifications, puis rechargez l’éditeur.' : 'Enregistrement impossible. Vérifiez la connexion et les règles Firebase.');
    } finally {
      busy=false;
      if (alive()) for (const b of target.querySelectorAll('[data-cms-busy]')) {b.disabled=false;delete b.dataset.cmsBusy;}
    }
  }
  $('[data-cms-save]').onclick=()=>save(false);
  $('[data-cms-publish]').onclick=()=>save(true);
  $('[data-cms-export]').onclick=()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'}));
    const a=document.createElement('a');
    a.href=url;a.download='dulces-victoria-contenu.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  $('[data-cms-import]').onchange=async event=>{
    const file=event.target.files[0];
    if (!file) return;
    try {
      if (file.size>1000000) throw Error();
      const payload=JSON.parse(await file.text());
      if (!validateEditorDocument(payload)) throw Error();
      if (alive()) {draft=payload;dirty=true;changeSerial++;draw();say('Sauvegarde chargée dans l’aperçu. Enregistrez-la ou publiez-la.');}
    } catch {if (alive()) say('Sauvegarde JSON invalide.');}
    finally {event.target.value='';}
  };
  $('[data-cms-revert]').onclick=()=>{
    if (dirty && !window.confirm('Remplacer les modifications locales par le contenu publié ?')) return;
    draft={pages:{home:'{}',student:'{}',admin:'{}',...published?.pages},theme:{...published?.theme}};
    dirty=true;changeSerial++;draw();say('Version publiée chargée dans l’aperçu.');
  };
  draw();
}
