import {expectPayment} from '../server/reconcile.mjs';
import {checkout,knownCourse,enrollmentReferences} from '../server/gliiz.mjs';
import {enabled} from '../server/paid.mjs';
import {registerOrder} from '../server/grants.mjs';
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).end();
  const course=req.query?.courseId;
  if(!knownCourse(course))return res.status(400).end();
  if (!req.headers?.authorization) return res.status(401).end();
  try {
    const lookup = req.query.lookup === '1';
    const refs = await enrollmentReferences(req.headers,course,process.env,fetch,lookup);
    if (lookup) return res.status(200).json(refs);
    const termsVersion=process.env.DV_TERMS_VERSION;
    if (termsVersion && req.headers['x-dv-terms-version']!==termsVersion)
      return res.status(400).json({error:'Veuillez accepter les conditions d’accès en vigueur.'});
    const {reference} = refs;
    const product = await checkout(course,process.env,fetch);
    const automatic=enabled(process.env);
    if(process.env.GLIIZ_AUTO==='true' && !automatic) throw Error('Configuration incomplète');
    if(automatic) {
      const uid=req.headers['x-enrollment-id'].slice(0,-course.length-1);
      await registerOrder({uid,course,reference,...(termsVersion ? {termsVersion} : {})});
      expectPayment();
    }
    const url = new URL(product.buy_url);
    url.searchParams.set('ref', reference);
    return res.status(200).json({...product,automatic,buy_url:url.href,reference});
  }
  catch{return res.status(503).json({error:'Paiement indisponible'});}
}
