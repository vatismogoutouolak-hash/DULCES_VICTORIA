const VERSION = '12.6.0';
let setup;
const allowedCourses = ['chantilly', 'creme-au-beurre', 'gateaux-en-pot'];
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
function profileDetails(form) {
  const details = {};
  for (const [key, limit] of Object.entries({ name: 120, telephone: 40, country: 100 })) {
    const value = String(form.get(key) || '').trim();
    if (!value || value.length > limit) throw Object.assign(new Error('Profil invalide'), {code: 'invalid-profile'});
    details[key] = value;
  }
  return details;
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
  const docs = await s.db.getDocs(s.db.collection(s.d, 'enrollments'));
  const enrollments = docs.docs.map(d => ({ id: d.id, ...d.data() }));
  const ids = [...new Set(enrollments.map(e => e.userId).filter(Boolean))];
  const profiles = new Map(await Promise.all(ids.map(async uid => {
    const profile = await s.db.getDoc(s.db.doc(s.d, 'users', uid));
    return [uid, profile.data()];
  })));
  return {
    enrollments: enrollments.map(enrollment => {
      const profile = profiles.get(enrollment.userId);
      return { ...enrollment, displayName: profile?.name, email: profile?.email };
    }),
    courses: allowedCourses.map(id => ({ id }))
  };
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
    if (enrollment.status !== status) tx.update(ref, {status, updatedAt:s.db.serverTimestamp()});
    return status;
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
