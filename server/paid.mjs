import {createHmac,timingSafeEqual} from 'node:crypto';
import {grantPaid} from './grants.mjs';
import {hosted,validPaymentAmount,testPrefix} from './gliiz.mjs';

export function enabled(env) {
  return env.GLIIZ_AUTO === 'true' && env.FIREBASE_PROJECT_ID==='dulces-victoria-7cf8f' &&
    env.GLIIZ_MERCHANT_PROJECT==='9883cf41-be50-4611-a41c-e46f5f35cf0e' &&
    /^whsec_\S{20,}$/.test(env.GLIIZ_WEBHOOK_SECRET||'') && env.GLIIZ_REFERENCE_SECRET?.length>=32;
}

// Verify the exact bytes before decoding JSON. Never trust a redirect or student declaration.
export async function delivery(raw,headers,env,grant=grantPaid,now=Date.now()){
  if (!enabled(env)) return 503;
  const ts=headers['x-gliiz-timestamp'], sig=headers['x-gliiz-signature'];
  if (!/^\d{10}(?:\d{3})?$/.test(ts)||!/^sha256=[a-f0-9]{64}$/.test(sig)) return 401;
  const at=Number(ts)*(ts.length===10?1000:1);
  const mac=createHmac('sha256',env.GLIIZ_WEBHOOK_SECRET).update(ts+'.').update(raw).digest();
  if (!timingSafeEqual(mac,Buffer.from(sig.slice(7),'hex'))||Math.abs(now-at)>300000) return 401;
  let e;
  try { e=JSON.parse(raw); } catch { return 400; }
  if(e?.project_id!==env.GLIIZ_MERCHANT_PROJECT) return 403;
  if(e.event!=='merchant.payment.completed') return 204;
  const d=e.data;
  const course=Object.keys(hosted).find(k=>hosted[k].endsWith('/'+d?.product_id));
  if(!course || typeof d.product_id!=='string'||d.product_id!==hosted[course].split('/').pop()||
    !/^[\w-]{1,128}$/.test(e.id||'')||typeof e.id!=='string'||typeof d.id!=='string'||!/^[-\w]{1,128}$/.test(d.id)||
    d.status!=='completed'||d.quantity!==1||!validPaymentAmount(course,d.amount,env)||d.currency!=='XAF'||
    typeof d.client_reference!=='string'||d.client_reference.startsWith(testPrefix)!==(d.amount===100)||!/^DV-[A-F0-9]{24}$/.test(d.client_reference)) return 422;
  try {
    await grant({paymentId:d.id,course,amount:d.amount,reference:d.client_reference,eventId:e.id,...(env.DV_ACCESS_TERM_MONTHS==='12'?{completedAt:d.completed_at??e.created_at}:{})});
    return 204;
  } catch(err) {
    console.error('Gliiz: activation non effectuée',Number.isInteger(err.code)?err.code:'verification');
    return 503;
  }
}
export default async function webhook(req,res){
  if(req.method!=='POST')return res.status(405).end();
  const parts=[];let n=0;
  for await(const part of req){n+=part.length;if(n>32768)return res.status(413).end();parts.push(part);}
  const status=await delivery(Buffer.concat(parts),req.headers,process.env);
  // Operational health only. No body, identifiers, signatures or buyer data.
  if (req.headers['x-gliiz-signature']) console.info('Gliiz notification HTTP',status);
  return res.status(status).end();
}
