const VERSION = '12.6.0';
let setup;
const allowedCourses = ['chantilly', 'creme-au-beurre', 'gateaux-en-pot', 'buches-et-biscuits'];
export async function backendReady() {
  if (!setup) setup = (async () => {
    try {
      const response = await fetch('/api/config', { cache: 'no-store' });
      if (!response.ok) return null;
      const result = await response.json();
      if (!result.configured) return null;
      const [app, auth, db, storage] = await Promise.all(['firebase-app', 'firebase-auth', 'firebase-firestore', 'firebase-storage'].map(name => import(`https://www.gstatic.com/firebasejs/${VERSION}/${name}.js`)));
      const instance = app.initializeApp(result.config);
      return { auth, db, storage, a: auth.getAuth(instance), d: db.getFirestore(instance), s: storage.getStorage(instance) };
    } catch { return null; }
  })();
  return !!(await setup);
}
async function services() {
  if (!(await backendReady())) throw new Error('Les inscriptions seront ouvertes après activation de l’espace formation.');
  return setup;
}
async function current() {
  const s = await services();
  await s.a.authStateReady();
  if (!s.a.currentUser) throw new Error('Connectez-vous pour continuer.');
  return { ...s, user: s.a.currentUser };
}
function courseCheck(id) { if (!allowedCourses.includes(id)) throw new Error('Formation inconnue.'); }
async function isActiveAdmin(s, user) {
  const [membership, profile] = await Promise.all([
    s.db.getDocFromServer(s.db.doc(s.d, 'admins', user.uid)),
    s.db.getDocFromServer(s.db.doc(s.d, 'users', user.uid))
  ]);
  return membership.exists() && profile.data()?.status === 'active';
}
export async function watchAuth(callback) {
  if (!(await backendReady())) { callback(null, { isAdmin: false }); return () => {}; }
  const s = await setup;
  return s.auth.onAuthStateChanged(s.a, async user => {
    let admin = false;
    let adminCheckFailed = false;
    if (user) {
      try { admin = await isActiveAdmin(s, user); }
      catch (error) {
        adminCheckFailed = true;
        console.warn('Vérification des droits différée', error.code);
      }
    }
    if (s.a.currentUser === user) callback(user, { isAdmin: admin, adminCheckFailed });
  });
}
// Indicatifs du plan de numérotation libphonenumber-js 1.13.18.
export const phoneRegions = {
  AC: ['247',''], AD: ['376',''], AE: ['971','0'], AF: ['93','0'], AG: ['1',''], AI: ['1',''], AL: ['355','0'], AM: ['374','0'],
  AO: ['244',''], AR: ['54','0'], AS: ['1',''], AT: ['43','0'], AU: ['61','0'], AW: ['297',''], AX: ['358','0'], AZ: ['994','0'],
  BA: ['387','0'], BB: ['1',''], BD: ['880','0'], BE: ['32','0'], BF: ['226',''], BG: ['359','0'], BH: ['973',''], BI: ['257',''],
  BJ: ['229',''], BL: ['590','0'], BM: ['1',''], BN: ['673',''], BO: ['591','0'], BQ: ['599',''], BR: ['55','0'], BS: ['1',''],
  BT: ['975',''], BW: ['267',''], BY: ['375',''], BZ: ['501',''], CA: ['1',''], CC: ['61','0'], CD: ['243','0'], CF: ['236',''],
  CG: ['242',''], CH: ['41','0'], CI: ['225',''], CK: ['682',''], CL: ['56',''], CM: ['237',''], CN: ['86','0'], CO: ['57','0'],
  CR: ['506',''], CU: ['53','0'], CV: ['238',''], CW: ['599',''], CX: ['61','0'], CY: ['357',''], CZ: ['420',''], DE: ['49','0'],
  DJ: ['253',''], DK: ['45',''], DM: ['1',''], DO: ['1',''], DZ: ['213','0'], EC: ['593','0'], EE: ['372',''], EG: ['20','0'],
  EH: ['212','0'], ER: ['291','0'], ES: ['34',''], ET: ['251','0'], FI: ['358','0'], FJ: ['679',''], FK: ['500',''], FM: ['691',''],
  FO: ['298',''], FR: ['33','0'], GA: ['241',''], GB: ['44','0'], GD: ['1',''], GE: ['995','0'], GF: ['594','0'], GG: ['44','0'],
  GH: ['233','0'], GI: ['350',''], GL: ['299',''], GM: ['220',''], GN: ['224',''], GP: ['590','0'], GQ: ['240',''], GR: ['30',''],
  GT: ['502',''], GU: ['1',''], GW: ['245',''], GY: ['592',''], HK: ['852',''], HN: ['504',''], HR: ['385','0'], HT: ['509',''],
  HU: ['36',''], ID: ['62','0'], IE: ['353','0'], IL: ['972','0'], IM: ['44','0'], IN: ['91','0'], IO: ['246',''], IQ: ['964','0'],
  IR: ['98','0'], IS: ['354',''], IT: ['39',''], JE: ['44','0'], JM: ['1',''], JO: ['962','0'], JP: ['81','0'], KE: ['254','0'],
  KG: ['996','0'], KH: ['855','0'], KI: ['686','0'], KM: ['269',''], KN: ['1',''], KP: ['850','0'], KR: ['82','0'], KW: ['965',''],
  KY: ['1',''], KZ: ['7',''], LA: ['856','0'], LB: ['961','0'], LC: ['1',''], LI: ['423','0'], LK: ['94','0'], LR: ['231','0'],
  LS: ['266',''], LT: ['370','0'], LU: ['352',''], LV: ['371',''], LY: ['218','0'], MA: ['212','0'], MC: ['377','0'], MD: ['373','0'],
  ME: ['382','0'], MF: ['590','0'], MG: ['261','0'], MH: ['692',''], MK: ['389','0'], ML: ['223',''], MM: ['95','0'], MN: ['976','0'],
  MO: ['853',''], MP: ['1',''], MQ: ['596','0'], MR: ['222',''], MS: ['1',''], MT: ['356',''], MU: ['230',''], MV: ['960',''],
  MW: ['265','0'], MX: ['52',''], MY: ['60','0'], MZ: ['258',''], NA: ['264','0'], NC: ['687',''], NE: ['227',''], NF: ['672',''],
  NG: ['234','0'], NI: ['505',''], NL: ['31','0'], NO: ['47',''], NP: ['977','0'], NR: ['674',''], NU: ['683',''], NZ: ['64','0'],
  OM: ['968',''], PA: ['507',''], PE: ['51','0'], PF: ['689',''], PG: ['675',''], PH: ['63','0'], PK: ['92','0'], PL: ['48',''],
  PM: ['508','0'], PR: ['1',''], PS: ['970','0'], PT: ['351',''], PW: ['680',''], PY: ['595','0'], QA: ['974',''], RE: ['262','0'],
  RO: ['40','0'], RS: ['381','0'], RU: ['7',''], RW: ['250','0'], SA: ['966','0'], SB: ['677',''], SC: ['248',''], SD: ['249','0'],
  SE: ['46','0'], SG: ['65',''], SH: ['290',''], SI: ['386','0'], SJ: ['47',''], SK: ['421','0'], SL: ['232','0'], SM: ['378',''],
  SN: ['221',''], SO: ['252','0'], SR: ['597',''], SS: ['211','0'], ST: ['239',''], SV: ['503',''], SX: ['1',''], SY: ['963','0'],
  SZ: ['268',''], TA: ['290',''], TC: ['1',''], TD: ['235',''], TG: ['228',''], TH: ['66','0'], TJ: ['992',''], TK: ['690',''],
  TL: ['670',''], TM: ['993',''], TN: ['216',''], TO: ['676',''], TR: ['90','0'], TT: ['1',''], TV: ['688',''], TW: ['886','0'],
  TZ: ['255','0'], UA: ['380','0'], UG: ['256','0'], US: ['1',''], UY: ['598','0'], UZ: ['998',''], VA: ['39',''], VC: ['1',''],
  VE: ['58','0'], VG: ['1',''], VI: ['1',''], VN: ['84','0'], VU: ['678',''], WF: ['681',''], WS: ['685',''], XK: ['383','0'],
  YE: ['967','0'], YT: ['262','0'], ZA: ['27','0'], ZM: ['260','0'], ZW: ['263','0'],
};
const regionNames = new Intl.DisplayNames(['fr'], {type:'region'});
export const regionName = code => regionNames.of(code);

export function normalizePhone(code, value) {
  if (!Object.hasOwn(phoneRegions, code)) return null;
  const [prefix, trunk] = phoneRegions[code];
  let local = String(value ?? '').trim().replace(/[ ().–-]/g,'');
  if (local.startsWith('00')) local = '+' + local.slice(2);
  if (local.startsWith('+')) {
    if (!local.startsWith('+' + prefix)) return null;
    local = local.slice(prefix.length + 1);
  } else if (trunk && local.startsWith(trunk)) {
    local = local.slice(trunk.length);
  }
  return /^\d{4,14}$/.test(local) && prefix.length + local.length <= 15 ? '+' + prefix + local : null;
}

function profileDetails(form) {
  const name = String(form.get('name') || '').trim();
  const code = String(form.get('country') || '');
  const telephone = normalizePhone(code, form.get('telephone'));
  if (!name || name.length > 120 || !telephone) {
    throw Object.assign(new Error('Profil invalide'), {code:'invalid-profile'});
  }
  return { name, telephone, country:regionName(code) };
}
export async function getProfile() {
  const s = await current();
  const snapshot = await s.db.getDoc(s.db.doc(s.d, 'users', s.user.uid));
  return snapshot.exists() ? snapshot.data() : null;
}
async function createProfile(s, user, details) {
  const ref = s.db.doc(s.d, 'users', user.uid);
  await s.db.runTransaction(s.d, async transaction => {
    if ((await transaction.get(ref)).exists()) return;
    transaction.set(ref, {
      ...details, email: user.email, role: 'student', status: 'active',
      createdAt: s.db.serverTimestamp(), updatedAt: s.db.serverTimestamp()
    });
  });
}
export async function saveProfile(form) {
  const details = profileDetails(form);
  const s = await current();
  await createProfile(s, s.user, details);
}
export async function signup(form) {
  const details = profileDetails(form);
  const s = await services();
  const credential = await s.auth.createUserWithEmailAndPassword(s.a, form.get('email').trim(), form.get('password'));
  await s.auth.updateProfile(credential.user, {displayName: details.name});
  await createProfile(s, credential.user, details);
  try { await s.auth.sendEmailVerification(credential.user); }
  catch (error) { console.warn('Envoi de vérification différé', error.code); }
  return credential.user;
}
export async function login(email, password) { const s = await services(); return s.auth.signInWithEmailAndPassword(s.a, email, password); }
export async function loginGoogle() {
  const s = await services();
  const provider = new s.auth.GoogleAuthProvider();
  provider.setCustomParameters({prompt: 'select_account'});
  return s.auth.signInWithPopup(s.a, provider);
}
export async function logout() { const s = await services(); return s.auth.signOut(s.a); }
export async function resetPassword(email) { const s = await services(); return s.auth.sendPasswordResetEmail(s.a, email); }
export async function requestEnrollment(courseId) {
  courseCheck(courseId);
  const s = await current();
  const ref = s.db.doc(s.d, 'enrollments', `${s.user.uid}_${courseId}`);
  return s.db.runTransaction(s.d, async transaction => {
    const existing = await transaction.get(ref);
    if (existing.exists()) return existing.data();
    const value = {
      userId: s.user.uid, courseId, status: 'pending',
      createdAt: s.db.serverTimestamp(), updatedAt: s.db.serverTimestamp()
    };
    transaction.set(ref, value);
    return value;
  });
}
export async function watchStudentEnrollments(callback, onError) {
  const s = await current();
  const query = s.db.query(s.db.collection(s.d, 'enrollments'), s.db.where('userId', '==', s.user.uid));
  return s.db.onSnapshot(query, {includeMetadataChanges:true}, snapshot => {
    if (!snapshot.metadata.fromCache) callback(snapshot.docs.map(doc => ({id:doc.id, ...doc.data()})));
  }, onError);
}

export async function getStudentData() {
  const s = await current();
  const [enrollments, progress] = await Promise.all([
    s.db.getDocs(s.db.query(s.db.collection(s.d, 'enrollments'), s.db.where('userId', '==', s.user.uid))),
    s.db.getDocs(s.db.collection(s.d, 'users', s.user.uid, 'progress'))
  ]);
  const result = {};
  progress.forEach(d => { const p = d.data(); if (p.completed) (result[p.courseId] ||= []).push(p.lessonId); });
  return { enrollments: enrollments.docs.map(d => ({id:d.id,...d.data()})), progress:result };
}
export async function getLessons(courseId) {
  courseCheck(courseId); const s = await current();
  const docs = await s.db.getDocs(s.db.collection(s.d, 'courses', courseId, 'lessons'));
  return docs.docs.map(d => ({id:d.id,...d.data()})).sort((a,b)=>a.order-b.order);
}
export async function saveProgress(courseId, lessonId, completed) {
  courseCheck(courseId); const s = await current();
  await s.db.setDoc(s.db.doc(s.d, 'users', s.user.uid, 'progress', `${courseId}_${lessonId}`), {courseId,lessonId,completed:!!completed,updatedAt:s.db.serverTimestamp()});
}
export async function getLessonVideo(courseId, lessonId) {
  courseCheck(courseId); const s = await current();
  const response = await fetch('/api/video', {method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${await s.user.getIdToken()}`},body:JSON.stringify({courseId,lessonId})});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Vidéo indisponible.');
  return result;
}

async function adminServices() {
  const s = await current();
  if (!(await isActiveAdmin(s, s.user))) throw new Error('Accès administrateur requis.');
  return s;
}
export async function watchPendingEnrollments(callback, onError) {
  const s = await adminServices();
  const pending = s.db.query(s.db.collection(s.d, 'enrollments'), s.db.where('status', '==', 'pending'));
  return s.db.onSnapshot(pending, {includeMetadataChanges:true}, snapshot => {
    if (!snapshot.metadata.fromCache) callback(snapshot.docs.map(doc => doc.id));
  }, onError);
}

async function ensureCourse(s, entry) {
  courseCheck(entry.id);
  const ref = s.db.doc(s.d, 'courses', entry.id);
  return s.db.runTransaction(s.d, async transaction => {
    if ((await transaction.get(ref)).exists()) return 0;
    transaction.set(ref, {
      ...entry.course, createdAt: s.db.serverTimestamp(), updatedAt: s.db.serverTimestamp()
    });
    return 1;
  });
}

export async function adminInitializeCatalog(entries) {
  const s = await adminServices();
  let created = 0;
  for (const entry of entries) {
    created += await ensureCourse(s, entry);
    created += await s.db.runTransaction(s.d, async tx => {
      const refs = entry.lessons.map(lesson => s.db.doc(s.d, 'courses', entry.id, 'lessons', lesson.videoAssetId));
      const snapshots = await Promise.all(refs.map(ref => tx.get(ref)));
      let additions = 0;
      for (const [index, lesson] of entry.lessons.entries()) {
        if (snapshots[index].exists()) continue;
        tx.set(refs[index], {...lesson, createdAt:s.db.serverTimestamp(), updatedAt:s.db.serverTimestamp()});
        additions++;
      }
      return additions;
    });
  }
  return created;
}

export async function adminGetData() {
  const s = await adminServices();
  const [docs, users] = await Promise.all([
    s.db.getDocsFromServer(s.db.collection(s.d, 'enrollments')),
    s.db.getDocsFromServer(s.db.collection(s.d, 'users'))
  ]);
  const enrollments = docs.docs.map(d => ({ id: d.id, ...d.data() }));
  const profiles = new Map(users.docs.map(doc => [doc.id, doc.data()]));
  return {
    students: [...profiles].filter(([uid, profile]) => uid !== s.user.uid && profile.role === 'student')
      .map(([uid, { name, email, status, createdAt }]) => ({ uid, name, email, status, createdAt })),
    enrollments: enrollments.map(enrollment => {
      const profile = profiles.get(enrollment.userId);
      return { ...enrollment, displayName: profile?.name, email: profile?.email };
    }),
    courses: allowedCourses.map(id => ({ id }))
  };
}
// New manual authorizations receive a year of access. Do not shorten active historical rights.
function adminAnnualExpiry(db) {
  const d = new Date(), day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCFullYear(d.getUTCFullYear()+1);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
  return db.Timestamp.fromDate(d);
}

export async function adminUpdateEnrollment(id, status, catalog) {
  if (!['active','revoked'].includes(status)) throw new Error('Statut invalide.');
  const s = await adminServices();
  const ref = s.db.doc(s.d, 'enrollments', id);
  const enrollment = (await s.db.getDocFromServer(ref)).data();
  if (!enrollment) {
    throw Object.assign(new Error('Demande introuvable'), {code:'enrollment-missing'});
  }
  const entry = catalog.find(item => item.id === enrollment.courseId);
  // The access rules require a course document, regardless of video publication.
  if (entry) await ensureCourse(s, entry);
  return s.db.runTransaction(s.d, async tx => {
    const enrollment = (await tx.get(ref)).data();
    if (!enrollment) throw Object.assign(new Error('Demande introuvable'), {code:'enrollment-missing'});
    if (status === 'active') {
      const course = (await tx.get(s.db.doc(s.d, 'courses', enrollment.courseId))).data();
      if (course?.status !== 'published') {
        throw Object.assign(new Error('Module indisponible'), {code:'course-not-published'});
      }
      const profile = (await tx.get(s.db.doc(s.d, 'users', enrollment.userId))).data();
      if (profile?.status !== 'active') {
        throw Object.assign(new Error('Profil inactif'), {code:'student-inactive'});
      }
    }
    if (enrollment.status !== status) tx.update(ref, {status, updatedAt:s.db.serverTimestamp(), ...(status === "active" && enrollment.status === "pending" ? {expiresAt:adminAnnualExpiry(s.db)} : {})});
    return status;
  });
}
export async function adminGrantEnrollment(uid, courseId, catalog, address) {
  courseCheck(courseId);
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new Error('Étudiant invalide.');
  const s = await adminServices();
  if (uid === s.user.uid) throw new Error('Sélectionnez un compte étudiant.');
  const entry = catalog.find(item => item.id === courseId);
  if (entry) await ensureCourse(s,entry);

  const profile = s.db.doc(s.d,'users',uid);
  const course = s.db.doc(s.d,'courses',courseId);
  const enrollment = s.db.doc(s.d,'enrollments',`${uid}_${courseId}`);
  await s.db.runTransaction(s.d,async transaction => {
    const [userDoc,courseDoc,enrollmentDoc] = await Promise.all([
      transaction.get(profile),transaction.get(course),transaction.get(enrollment)
    ]);
    const student = userDoc.data();
    if (student?.email?.trim().toLowerCase() !== address) {
      throw Object.assign(new Error('Adresse modifiée'),{code:'enrollment-missing'});
    }
    if (student?.status !== 'active' || student?.role !== 'student') {
      throw Object.assign(new Error('Profil inactif'),{code:'student-inactive'});
    }
    if (courseDoc.data()?.status !== 'published') {
      throw Object.assign(new Error('Module indisponible'),{code:'course-not-published'});
    }
    const updatedAt = s.db.serverTimestamp();
    if (!enrollmentDoc.exists()) {
      transaction.set(enrollment,{userId:uid,courseId,status:'active',createdAt:updatedAt,updatedAt,expiresAt:adminAnnualExpiry(s.db)});
    } else if (enrollmentDoc.data()?.status !== 'active') {
      transaction.update(enrollment,{status:'active',updatedAt,...(enrollmentDoc.data()?.status === 'pending' ? {expiresAt:adminAnnualExpiry(s.db)} : {})});
    }
  });
}

export async function adminSaveLesson(courseId, lesson) {
  courseCheck(courseId);
  const s = await adminServices();
  const title = lesson.title?.trim();
  const module = lesson.module?.trim();
  const duration = lesson.duration?.trim();
  const videoAssetId = lesson.videoAssetId?.trim();
  const order = Number(lesson.order);
  if (!/^[a-z0-9-]{1,80}$/.test(lesson.id) || !title || title.length > 200 ||
      !module || module.length > 200 || !duration || duration.length > 80 ||
      !Number.isInteger(order) || order < 0 || order > 10000 ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(videoAssetId || '')) {
    throw new Error('Vérifiez les informations de la leçon et son identifiant vidéo.');
  }
  const ref = s.db.doc(s.d, 'courses', courseId, 'lessons', lesson.id);
  await s.db.runTransaction(s.d, async transaction => {
    const existing = await transaction.get(ref);
    const values = { title, module, duration, order, videoAssetId, updatedAt: s.db.serverTimestamp() };
    if (existing.exists()) transaction.update(ref, values);
    else transaction.set(ref, { ...values, createdAt: s.db.serverTimestamp() });
  });
}

export async function watchSiteContent(callback) {
  const s = await services();
  return s.db.onSnapshot(s.db.doc(s.d, 'siteContent', 'published'),
    snapshot => callback(snapshot.exists() ? snapshot.data() : null),
    () => callback(null));
}

export async function loadSiteEditor() {
  const s = await current();
  const [draft, published] = await Promise.all(['draft', 'published'].map(id =>
    s.db.getDocFromServer(s.db.doc(s.d, 'siteContent', id))));
  return { draft: draft.exists() ? draft.data() : null, published: published.exists() ? published.data() : null };
}

export async function saveSiteEditor(value, expected, publish = false) {
  const { validateEditorDocument, contentRevision } = await import('./site-editor.js');
  if (!validateEditorDocument(value)) throw new Error('Contenu non valide.');
  const s = await current();
  const draft = s.db.doc(s.d, 'siteContent', 'draft');
  const published = s.db.doc(s.d, 'siteContent', 'published');
  await s.db.runTransaction(s.d, async transaction => {
    const snapshot = await transaction.get(draft);
    const publishedSnapshot = publish ? await transaction.get(published) : null;
    if (contentRevision(snapshot.data()) !== expected.draft ||
      (publish && contentRevision(publishedSnapshot.data()) !== expected.published)) {
      throw Object.assign(new Error('Contenu modifié ailleurs.'), {code: 'cms-conflict'});
    }
    const data = {pages:value.pages,theme:value.theme,updatedBy:s.user.uid,updatedAt:s.db.serverTimestamp()};
    transaction.set(draft, data);
    if (publish) transaction.set(published, data);
  });
}

export async function watchReceipts(onRows,onError) {
  const s=await adminServices();
  const query=s.db.query(s.db.collection(s.d,'gliizReceipts'),s.db.orderBy('recordedAt','desc'),s.db.limit(100));
  return s.db.onSnapshot(query,{includeMetadataChanges:true},async snapshot=>{
    if(snapshot.metadata.fromCache)return;
    try {
      const rows=await Promise.all(snapshot.docs.map(async doc=>{
        const row=doc.data();
        if(!row.uid && /^DV-[A-F0-9]{24}$/.test(row.reference)) {
          const order=await s.db.getDocFromServer(s.db.doc(s.d,'gliizOrders',row.reference));
          row.uid=order.data()?.uid;
        }
        return row;
      }));
      onRows(rows);
    } catch(e){onError(e)}
  },onError);
}
