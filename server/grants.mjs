// Server-only. The caller MUST authenticate and validate the Gliiz payment,
// merchant, amount, currency and product before calling grantPaid.
import {notifySale} from './payment-alert.mjs';
import {queuePaymentMail} from './payment-email.mjs';
import {annualExpiry} from './payment-term.mjs';
import {createHash} from 'node:crypto';
import {coursePrice} from './gliiz.mjs';

const modules = new Set(['chantilly','creme-au-beurre','gateaux-en-pot','buches-et-biscuits']);
const digest = value => createHash('sha256').update(value).digest('hex');
function requireState(condition, code) {
  if (!condition) throw Object.assign(new Error(code), {code});
}
function validOrder(reference, course) {
  requireState(typeof reference === 'string' && /^[a-zA-Z0-9_-]{16,128}$/.test(reference)
    && modules.has(course), 'invalid-order');
}
function validUser(uid) {
  requireState(typeof uid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(uid), 'invalid-student');
}
async function student(tx, db, uid, course) {
  validUser(uid);
  const ref = db.doc('enrollments/'+uid+'_'+course);
  const [profile, module, enrollment] = await tx.getAll(db.doc('users/'+uid), db.doc('courses/'+course), ref);
  requireState(profile.data()?.role === 'student' && profile.data()?.status === 'active'
    && profile.createTime, 'inactive-student');
  requireState(module.data()?.status === 'published', 'unpublished-course');
  const access = enrollment.data();
  if (enrollment.exists) {
    requireState(access?.userId === uid && access.courseId === course, 'inconsistent-enrollment');
    requireState(['active','pending'].includes(access.status) && access.expiresAt == null, 'protected-enrollment');
  }
  return {ref, access, email:profile.data()?.email, profileTime:profile.createTime};
}

// Use a separate collection for receipts. The enrollment schema must remain
// compatible with the student listener and administrator security rules.
export function createGrantStore(db, stamp, {expiryTimestamp,env=process.env}={}) {
  return {
    async checkStore() {
      const probe = db.doc('gliizSystem/writeCheck');
      await db.runTransaction(async tx => {
        await tx.get(probe);
        tx.set(probe, {checkedAt:stamp()});
      });
      return true;
    },
    async registerOrder({uid, course, reference, termsVersion}) {
      validOrder(reference, course);
      validUser(uid);
      if (env.DV_TERMS_VERSION) requireState(termsVersion===env.DV_TERMS_VERSION && /^\d{4}-\d{2}-\d{2}(?:-v\d+)?$/.test(termsVersion),'terms-version');
      return db.runTransaction(async tx => {
        const order = db.doc('gliizOrders/'+reference);
        const prior = await tx.get(order);
        const {access, profileTime} = await student(tx, db, uid, course);
        requireState(!access || access.status === 'pending', 'already-enrolled');
        if (prior.exists) {
          const row = prior.data();
          requireState(row.uid === uid && row.course === course && row.status === 'pending'
            && profileTime.isEqual(row.profileTime), 'order-conflict');
        } else {
          tx.create(order, {uid, course, profileTime, status:'pending', createdAt:stamp(),
            ...((env.DV_TERMS_VERSION || termsVersion === '2026-12-18-v2') ? {termsVersion,termsAcceptedAt:stamp()} : {})});
        }
        return {status:'registered'};
      });
    },
    async grantPaid({reference, course, paymentId,eventId,completedAt,amount}) {
      validOrder(reference, course);
      requireState(typeof paymentId === 'string' && paymentId.length <= 256
        && paymentId.trim().length && paymentId.trim() === paymentId
        && !/[\x00-\x1f\x7f]/.test(paymentId), 'invalid-payment');
      const paymentHash = digest(paymentId);
      return db.runTransaction(async tx => {
        const order = db.doc('gliizOrders/'+reference);
        const receipt = db.doc('gliizReceipts/'+paymentHash);
        const [orderDoc, receiptDoc] = await tx.getAll(order, receipt);
        const event = eventId && db.doc('gliizEvents/'+digest(eventId));
        const prior = event && await tx.get(event);
        if(prior?.exists) requireState(prior.data().paymentHash===paymentHash && receiptDoc.exists,'event-conflict');
        const row = orderDoc.data();
        requireState(row?.course === course, 'unmatched-order');
        if (receiptDoc.exists) {
          requireState(receiptDoc.data()?.reference === reference && row.status === 'paid'
            && row.paymentHash === paymentHash, 'payment-conflict');
          if(process.env.DV_EMAIL_ENABLED!=='true')return {status:'duplicate'};
          const profile = await tx.get(db.doc('users/'+row.uid));
          const existing = receiptDoc.data();
          return {status:'duplicate', mail:profile.createTime?.isEqual(row.profileTime)
            ? {email:profile.data()?.email, recordedAt:existing.recordedAt, amount:existing.amount} : null};
        }
        requireState(row.status === 'pending', 'order-conflict');
        const {uid} = row;
        const {ref, access, email, profileTime} = await student(tx, db, uid, course);
        requireState(profileTime.isEqual(row.profileTime), 'profile-changed');
        const updatedAt = stamp();
        // Preserve all previously active historical grants. New purchases
        // receive an expiry only when this option is deliberately enabled.
        const term = access?.status === 'active' || (row.termsVersion === '2026-12-18' || (!row.termsVersion && env.DV_TERMS_VERSION === '2026-12-18-v2')) ? null : row.termsVersion === '2026-12-18-v2' ? annualExpiry(completedAt,{DV_ACCESS_TERM_MONTHS:'12',DV_ACCESS_TERM_START_AT:'2026-12-18T00:00:00Z'}) : annualExpiry(completedAt,env);
        requireState(row.termsVersion !== '2026-12-18-v2' || access?.status === 'active' || term != null,'expiry-config');
        requireState(term == null || typeof expiryTimestamp === 'function','expiry-config');
        const expiry = term == null ? {} : {expiresAt:expiryTimestamp(term)};
        if (!access) tx.create(ref, {userId:uid, courseId:course, status:'active', createdAt:updatedAt, updatedAt,...expiry});
        else if (access.status === 'pending') tx.update(ref, {status:'active', updatedAt,...expiry});
        const status = access?.status === 'active' ? 'already_active' : 'granted';
        if(event) tx.create(event,{paymentHash,updatedAt});
        // Scoped REST writes monetary amounts as decimal strings.
        tx.create(receipt, {reference, course, uid, status, paymentId, ...(eventId ? {eventId} : {}),
          amount:String(amount ?? coursePrice(course,env)), currency:'XAF', recordedAt:updatedAt});
        tx.update(order, {status:'paid', paymentHash, updatedAt});
        return {status,mail:{email, recordedAt:Date.now(), amount:String(amount ?? coursePrice(course,env))}};
      });
    }
  };
}

let store;
async function connect() {
  if (process.env.GLIIZ_BOT_EMAIL || process.env.GLIIZ_BOT_PASSWORD) {
    const {createScoped} = await import('./scoped.mjs');
    const {db,stamp,expiryTimestamp} = createScoped();
    return createGrantStore(db,stamp,{expiryTimestamp});
  }
  const {FIREBASE_PROJECT_ID:projectId, FIREBASE_CLIENT_EMAIL:clientEmail, FIREBASE_PRIVATE_KEY:key} = process.env;
  requireState(projectId && Boolean(clientEmail) === Boolean(key), 'firebase-config');
  const [{initializeApp,getApps,cert,applicationDefault},{getFirestore,FieldValue,Timestamp}] = await Promise.all([
    import('firebase-admin/app'), import('firebase-admin/firestore')
  ]);
  const name = 'dv-gliiz-orders';
  const app = getApps().find(a => a.name === name) || initializeApp({
    projectId, credential:key ? cert({projectId, clientEmail, privateKey:key.replace(/\\n/g,'\n')}) : applicationDefault()
  }, name);
  return createGrantStore(getFirestore(app), () => FieldValue.serverTimestamp(),{expiryTimestamp:ms=>Timestamp.fromMillis(ms)});
}
function getStore() {
  return store ||= connect().catch(error => { store = undefined; throw error; });
}
export async function registerOrder(order) { return (await getStore()).registerOrder(order); }
export async function grantPaid(payment) { 
  const result=await (await getStore()).grantPaid(payment);
  // Only after Firestore commits, never during a transaction retry.
  try {
    const state=await notifySale(result,payment.course,payment.amount ?? coursePrice(payment.course,process.env));
    if(state!=='skipped')console.info('WhatsApp payment notification',state);
  }catch{console.warn('WhatsApp payment notification failed')}
  // A persisted queue accepts new and duplicate delivery callbacks. A failed queue
  // causes the webhook/reconciler to retry without granting the access twice.
  // Email acceptance is processed asynchronously; it never delays the grant.
  await queuePaymentMail(payment,result.mail);
  return {status:result.status};
 }
export async function checkStore() { return (await getStore()).checkStore(); }
