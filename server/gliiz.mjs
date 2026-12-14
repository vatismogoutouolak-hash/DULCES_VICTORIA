import {createHmac,createHash} from 'node:crypto';

// Public hosted checkout URLs from the verified Dulces Victoria catalogue.
// These never grant course access. The school verifies the receipt separately.
const hosted = Object.freeze({
  "chantilly": "https://www.gliiz.com/buy/d6eb444f-e92a-4efc-9a06-d5661342dc38",
  "creme-au-beurre": "https://www.gliiz.com/buy/2fe9ff08-7b44-40c1-b5ac-4f1ac4d18ad3",
  "gateaux-en-pot": "https://www.gliiz.com/buy/0037bc3e-521d-49a8-91da-4aa41153bab8",
  "buches-et-biscuits": "https://www.gliiz.com/buy/11f5dc5d-14de-43c8-a61e-4bbce920a192"
});
const hostedMode = env => env.FIREBASE_PROJECT_ID === 'dulces-victoria-7cf8f' &&
  !env.GLIIZ_API_KEY && !env.GLIIZ_PROJECT_ID && !Object.keys(env).some(k=>k.startsWith('GLIIZ_PRODUCT_') && env[k]);
const courses = new Set(['chantilly','creme-au-beurre','gateaux-en-pot','buches-et-biscuits']);
export const knownCourse = course => courses.has(course);

export async function checkout(course, env, request) {
  if (!knownCourse(course)) throw Error('Module inconnu');
  if (env.GLIIZ_DISABLED === 'true') throw Error('Paiement suspendu');
  if (hostedMode(env)) return {buy_url:hosted[course],price:19990,currency:'XAF'};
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
     product?.payable===false || product?.currency!=='XAF' || Number(product.price)!==19990 ||
     product.buy_url!=='https://www.gliiz.com/buy/'+id) throw Error('Paiement indisponible');
  return {buy_url:product.buy_url,price:19990,currency:'XAF'};
}



// Firestore validates the caller's Firebase ID token and applies enrollment
// read rules (active owner or admin). Never use service credentials here.
export async function enrollmentReference(headers, course, env, request, lookup = false) {
  const id = headers['x-enrollment-id'];
  const auth = headers.authorization;
  const project = env.FIREBASE_PROJECT_ID;
  const key = env.GLIIZ_REFERENCE_SECRET;
  if (!knownCourse(course) || !project || (key ? key.length < 32 : !hostedMode(env)) ||
      typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(id) ||
      typeof auth !== 'string' || auth.length > 8192 ||
      !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) throw Error('Demande invalide');
  const path = 'projects/'+project+'/databases/(default)/documents/enrollments/'+id;
  const response = await request('https://firestore.googleapis.com/v1/'+path, {
    headers:{Authorization:auth}, redirect:'error', signal:AbortSignal.timeout(4000)
  });
  if (!response.ok) throw Error('Accès refusé');
  const doc = await response.json();
  const fields = doc.fields;
  if (doc.name !== path || !doc.createTime || !fields?.userId?.stringValue ||
      id !== fields.userId.stringValue+'_'+course || fields.courseId?.stringValue !== course ||
      (!lookup && fields.status?.stringValue !== 'pending')) throw Error('Inscription invalide');
  // Reference for matching only. Firestore's creation time is immutable.
  const digest=key ? createHmac('sha256',key) : createHash('sha256');
  return 'DV-'+digest.update(path+'|'+doc.createTime)
    .digest('hex').slice(0,24).toUpperCase();
}
