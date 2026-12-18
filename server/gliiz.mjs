import {createHmac,createHash} from 'node:crypto';

// Public hosted checkout URLs from the verified Dulces Victoria catalogue.
// These never grant course access. The school verifies the receipt separately.
export const hosted = Object.freeze({
  "chantilly": "https://www.gliiz.com/buy/d6eb444f-e92a-4efc-9a06-d5661342dc38",
  "creme-au-beurre": "https://www.gliiz.com/buy/2fe9ff08-7b44-40c1-b5ac-4f1ac4d18ad3",
  "gateaux-en-pot": "https://www.gliiz.com/buy/0037bc3e-521d-49a8-91da-4aa41153bab8",
  "buches-et-biscuits": "https://www.gliiz.com/buy/11f5dc5d-14de-43c8-a61e-4bbce920a192"
});
const hostedMode = env => env.FIREBASE_PROJECT_ID === 'dulces-victoria-7cf8f' &&
  !env.GLIIZ_API_KEY && !env.GLIIZ_PROJECT_ID && !Object.keys(env).some(k=>k.startsWith('GLIIZ_PRODUCT_') && env[k]);
const courses = new Set(['chantilly','creme-au-beurre','gateaux-en-pot','buches-et-biscuits']);
export const knownCourse = course => courses.has(course);

export function coursePrice(course,env) {
  return course==='chantilly' ? (env.GLIIZ_AUTO==='true' && env.DV_CHANTILLY_TEST==='true' ? 100 : 19990) : 9990;
}
// Historical higher-price receipts remain valid, and retain their actual paid amount.
export function validPaymentAmount(course,amount,env) {
  return amount===coursePrice(course,env) || (course!=='chantilly' && knownCourse(course) && amount===19990);
}
export const testPrefix='DV-100FA0';

export async function checkout(course, env, request) {
  if (!knownCourse(course)) throw Error('Module inconnu');
  if (env.GLIIZ_DISABLED === 'true') throw Error('Paiement suspendu');
  if (hostedMode(env)) return {buy_url:hosted[course],price:coursePrice(course,env),currency:'XAF'};
  const id = env['GLIIZ_PRODUCT_'+course.replaceAll('-','_').toUpperCase()];
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ||
      !env.GLIIZ_API_KEY?.startsWith('gliiz_') || !env.GLIIZ_PROJECT_ID)
    throw Error('Configuration manquante');
  const signal=AbortSignal.timeout(8000);
  async function read(path) {
    const res=await request('https://www.gliiz.com/api/public/v1/'+path,{
      headers:{Authorization:'Bearer '+env.GLIIZ_API_KEY,Accept:'application/json'},
      redirect:'error',signal
    });
    if(!res.ok) throw Error('Connexion impossible');
    return res.json();
  }
  if ((await read('me')).project?.id!==env.GLIIZ_PROJECT_ID) throw Error('Projet incorrect');
  const data=await read('products');
  const product=data.products.find(p=>(p.product_id ?? p.id)===id);
  if(data.payment_collection_active!==true || data.hosted_checkout_available!==true ||
     product?.payable===false || product?.currency!=='XAF' || Number(product.price)!==coursePrice(course,env) ||
     product.buy_url!=='https://www.gliiz.com/buy/'+id) throw Error('Paiement indisponible');
  return {buy_url:product.buy_url,price:coursePrice(course,env),currency:'XAF'};
}



// Firestore validates the caller's Firebase ID token and applies enrollment
// read rules (active owner or admin). Never use service credentials here.
export async function enrollmentReferences(headers, course, env, request, lookup = false) {
  const id = headers['x-enrollment-id'];
  const auth = headers.authorization;
  const project = env.FIREBASE_PROJECT_ID;
  const key = env.GLIIZ_REFERENCE_SECRET;
  if (!knownCourse(course) || !project || (key ? key.length < 32 : !hostedMode(env)) ||
      typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(id) ||
      typeof auth !== 'string' || auth.length > 8192 ||
      !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) throw Error('Demande invalide');
  const suffix = '_' + course;
  if (!id.endsWith(suffix) || id.length <= suffix.length) throw Error('Identifiant invalide');
  const uid = id.slice(0,-suffix.length);
  const root = 'projects/'+project+'/databases/(default)/documents/';
  const signal = AbortSignal.timeout(5000);
  async function read(path, optional = false) {
    const response = await request('https://firestore.googleapis.com/v1/'+path, {
      headers:{Authorization:auth}, redirect:'error', signal
    });
    if (optional && response.status === 404) return null;
    if (!response.ok) throw Error('Accès refusé');
    const doc = await response.json();
    if (doc.name !== path || !doc.createTime || !doc.fields) throw Error('Document invalide');
    return doc;
  }
  const path = root + 'enrollments/' + id;
  const doc = await read(path, !lookup);
  if (doc && (doc.fields.userId?.stringValue !== uid ||
              doc.fields.courseId?.stringValue !== course ||
              (!lookup && doc.fields.status?.stringValue !== 'pending'))) throw Error('Inscription invalide');
  const profile = await read(root + 'users/' + uid);
  if (!lookup && profile.fields.status?.stringValue !== 'active') throw Error('Compte inactif');
  function digest(value) {
    const hash = key ? createHmac('sha256',key) : createHash('sha256');
    return 'DV-'+hash.update(value).digest('hex').slice(0,24).toUpperCase();
  }
  // Match the student and course before and after the school receives a declaration.
  const base = profile.name+'|'+profile.createTime+'|'+course;
  let reference = digest(base);
  if (coursePrice(course,env)===100) reference=testPrefix+digest(base+'|XAF:100').slice(-18);
  else if (reference.startsWith(testPrefix)) reference='DV-F'+reference.slice(4);
  return lookup ? {reference, legacyReference:digest(path+'|'+doc.createTime)} : {reference};
}

export async function enrollmentReference(headers, course, env, request, lookup=false, legacy=false) {
  const refs = await enrollmentReferences(headers, course, env, request, lookup);
  return lookup && legacy ? refs.legacyReference : refs.reference;
}

