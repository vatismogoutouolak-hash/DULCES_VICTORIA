const courses = new Set(['chantilly','creme-au-beurre','gateaux-en-pot','buches-et-biscuits']);
export const knownCourse = course => courses.has(course);

export async function checkout(course, env, request) {
  if (!knownCourse(course)) throw Error('Module inconnu');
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
