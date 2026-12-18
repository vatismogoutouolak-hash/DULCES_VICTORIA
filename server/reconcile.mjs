import {hosted,validPaymentAmount,testPrefix} from './gliiz.mjs';
import {grantPaid} from './grants.mjs';
import {enabled} from './paid.mjs';

let busyUntil=0;
export function expectPayment(){busyUntil=Date.now()+25*60_000}
export const ACTIVE_POLL_MS=10*60_000, IDLE_POLL_MS=4*60*60_000;
export function cooldown429(now, retryAfter, daily=false){
  const retry=Number(retryAfter);
  const date=Date.parse(retryAfter||"");
  const retryAt=Number.isFinite(retry)&&retry>0?now+retry*1000:Number.isFinite(date)&&date>now?date:0;
  const midnight=new Date(now); midnight.setUTCHours(24,0,30,0);
  return Math.max(now+ACTIVE_POLL_MS,retryAt,daily?midnight.getTime():0);
}
export function matchPayment(d,env){
  if(!d||typeof d.id!=='string'||!/^[-\w]{1,128}$/.test(d.id)||d.status!=='completed'||!d.completed_at||
     d.currency!=='XAF'||d.quantity!==1||typeof d.client_reference!=='string'||!/^DV-[A-F0-9]{24}$/.test(d.client_reference))return;
  const course=Object.keys(hosted).find(k=>hosted[k].split('/').pop()===d.product_id);
  if(!course||!validPaymentAmount(course,d.amount,env)||d.client_reference.startsWith(testPrefix)!==(d.amount===100))return;
  return {course,reference:d.client_reference,paymentId:d.id,amount:d.amount,...(env.DV_ACCESS_TERM_MONTHS==='12'?{completedAt:d.completed_at}:{})};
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
  let confirmed=false,after=Date.parse(env.DV_RECONCILE_PAUSE_UNTIL||"")||0,lastPoll=0;
  const seen=new Set();
  async function read(path){
    const res=await fetch('https://www.gliiz.com/api/public/v1/'+path,{redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+env.DV_MERCHANT_KEY,Accept:'application/json'}});
    if(!res.ok){
      if(res.status===429){
        const error=await res.json().catch(()=>({}));
        const daily=typeof error.error==='string'&&/daily request limit|midnight utc/i.test(error.error);
        after=cooldown429(Date.now(),res.headers.get('retry-after'),daily);
        console.warn('Gliiz reconciliation rate limited; deferred until',new Date(after).toISOString());
      }
      throw Error('http '+res.status);
    }
    return res.json();
  }
  let running=false;
  async function tick(){
    const now=Date.now(), interval=now<busyUntil?ACTIVE_POLL_MS:IDLE_POLL_MS;
    if(running||now<after||now-lastPoll<interval)return;
    running=true;lastPoll=now;
    try{
      if(!confirmed){
        if((await read('me')).project?.id!==env.GLIIZ_MERCHANT_PROJECT)throw Error('project');
        confirmed=true;
      }
      await reconcile(env,read,grantPaid,seen);
    }catch{after=Math.max(after,Date.now()+ACTIVE_POLL_MS);console.warn('Gliiz reconciliation retry scheduled')}
    finally{running=false}
  }
  void tick();
  setInterval(tick,60000).unref();
}
