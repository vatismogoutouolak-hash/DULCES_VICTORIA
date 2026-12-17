import {hosted,coursePrice,testPrefix} from './gliiz.mjs';
import {grantPaid} from './grants.mjs';
import {enabled} from './paid.mjs';

let busyUntil=0;
export function expectPayment(){busyUntil=Date.now()+15*60_000}
export function matchPayment(d,env){
  if(!d||typeof d.id!=='string'||!/^[-\w]{1,128}$/.test(d.id)||d.status!=='completed'||!d.completed_at||
     d.currency!=='XAF'||d.quantity!==1||typeof d.client_reference!=='string'||!/^DV-[A-F0-9]{24}$/.test(d.client_reference))return;
  const course=Object.keys(hosted).find(k=>hosted[k].split('/').pop()===d.product_id);
  if(!course||d.amount!==coursePrice(course,env)||d.client_reference.startsWith(testPrefix)!==(d.amount===100))return;
  return {course,reference:d.client_reference,paymentId:d.id,...(env.DV_ACCESS_TERM_MONTHS==='12'?{completedAt:d.completed_at}:{})};
}
export async function reconcile(env,read,grant=grantPaid,seen=new Set()){
  const {payments}=await read('merchant-payments?status=completed');
  if(!Array.isArray(payments))throw Error('invalid response');
  for(const item of payments){
    const p=matchPayment(item,env);
    if(!p||seen.has(p.paymentId))continue;
    const {payment}=await read('merchant-payments/'+encodeURIComponent(p.paymentId));
    const verified=matchPayment(payment,env);
    if(!verified||verified.paymentId!==p.paymentId||verified.course!==p.course||verified.reference!==p.reference)continue;
    try{
      const result=await grant(verified);
      if(seen.size>1000)seen.clear();
      seen.add(p.paymentId);
      console.info('Gliiz reconciliation',p.course,result.status);
    }catch(e){console.warn('Gliiz reconciliation deferred',p.course,['unmatched-order','order-conflict','protected-enrollment','firestore-403'].includes(e.code)?e.code:'verification')}
  }
}
export function startReconciliation(env=process.env){
  if(!enabled(env)||!env.DV_MERCHANT_KEY?.startsWith('gliiz_')) return;
  let confirmed=false,after=0,next=0;
  const seen=new Set();
  async function read(path){
    const res=await fetch('https://www.gliiz.com/api/public/v1/'+path,{redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+env.DV_MERCHANT_KEY,Accept:'application/json'}});
    if(!res.ok){
      if(res.status===429)after=Date.now()+Math.max(65,Number(res.headers.get('retry-after'))||0)*1000;
      throw Error('http '+res.status);
    }
    return res.json();
  }
  let running=false;
  async function tick(){
    if(running||Date.now()<after||Date.now()<next&&Date.now()>=busyUntil)return;
    running=true;
    try{
      if(!confirmed){
        if((await read('me')).project?.id!==env.GLIIZ_MERCHANT_PROJECT)throw Error('project');
        confirmed=true;
      }
      await reconcile(env,read,grantPaid,seen);
      next=Date.now()+30*60_000;
    }catch{after=Math.max(after,Date.now()+65000);console.warn('Gliiz reconciliation retry scheduled')}
    finally{running=false}
  }
  void tick();
  setInterval(tick,20000).unref();
}
