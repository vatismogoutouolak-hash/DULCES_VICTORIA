import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {delivery} from '../server/paid.mjs';
import {hosted} from '../server/gliiz.mjs';
import {createServer} from '../server/hostinger.mjs';
const env={GLIIZ_AUTO:'true',FIREBASE_PROJECT_ID:'dulces-victoria-7cf8f',GLIIZ_MERCHANT_PROJECT:'9883cf41-be50-4611-a41c-e46f5f35cf0e',GLIIZ_REFERENCE_SECRET:randomBytes(32).toString('hex'),GLIIZ_WEBHOOK_SECRET:'whsec_'+randomBytes(32).toString('hex')};
const now=Date.now(), ts=String(Math.floor(now/1000));
function sign(raw,t=ts){
  return {'x-gliiz-timestamp':t,'x-gliiz-signature':'sha256='+createHmac('sha256',env.GLIIZ_WEBHOOK_SECRET).update(t+'.').update(raw).digest('hex')};
}
const calls=[];
const grant=async p=>calls.push(p);
for(const [course,url] of Object.entries(hosted)){
  const d={id:'payment-'+course,product_id:url.split('/').pop(),client_reference:'DV-F'+randomBytes(12).toString('hex').toUpperCase().slice(1),amount:course==='chantilly'?19990:9990,quantity:1,currency:'XAF',status:'completed'};
  const event={event:'merchant.payment.completed',id:'event-'+course,project_id:env.GLIIZ_MERCHANT_PROJECT,data:d};
  const raw=Buffer.from(JSON.stringify(event));
  const test=(body,headers=sign(body))=>delivery(body,headers,env,grant,now);
  const trial={...env,DV_CHANTILLY_TEST:'true'};
  const checkTrial=async (change,settings=trial)=>{
    const body=JSON.stringify({...event,data:{...d,...change}});
    return delivery(body,sign(body),settings,async()=>{},now);
  };
  const testRef='DV-100FA0'+'F'.repeat(18);
  assert.equal(await checkTrial({amount:100,client_reference:testRef}),course==='chantilly'?204:422);
  assert.equal(await checkTrial({amount:100,client_reference:testRef},env),422);
  assert.equal(await checkTrial({amount:100}),422);
  assert.equal(await checkTrial({client_reference:testRef},env),422);
  assert.equal(await checkTrial({}),course==='chantilly'?422:204);
  assert.equal(await test(raw),204);
  assert.deepEqual(calls.at(-1),{paymentId:d.id,reference:d.client_reference,eventId:event.id,course,amount:d.amount});
  assert.equal(await test(raw,{}),401);
  assert.equal(await test(raw,sign(raw,String(Number(ts)-310))),401);
  assert.equal(await test(Buffer.concat([raw,Buffer.from(' ')]),sign(raw)),401);
  assert.equal(await test(JSON.stringify({...event,project_id:'another'})),403);
  assert.equal(await test(JSON.stringify({...event,event:'merchant.payment.failed'})),204);
  for(const change of [{status:'pending'},{amount:100},{currency:'XOF'},{quantity:2},{product_id:'other'},{client_reference:'bad'},{id:''}])
    assert.equal(await test(JSON.stringify({...event,data:{...d,...change}})),422);
}
assert.equal(calls.length,4);
const paidAt=new Date(now-1000).toISOString();
const termEvent={event:'merchant.payment.completed',id:'signed-term-event',project_id:env.GLIIZ_MERCHANT_PROJECT,created_at:paidAt,data:{id:'term-payment',product_id:hosted.chantilly.split('/').pop(),client_reference:'DV-F'+'A'.repeat(23),amount:19990,quantity:1,currency:'XAF',status:'completed'}};
const termRaw=JSON.stringify(termEvent);
const termCalls=[];
assert.equal(await delivery(termRaw,sign(termRaw),{...env,DV_ACCESS_TERM_MONTHS:'12'},async p=>termCalls.push(p),now),204);
assert.equal(termCalls[0].completedAt,paidAt);
const exact=JSON.stringify({...termEvent,data:{...termEvent.data,completed_at:new Date(now-2000).toISOString()}});
assert.equal(await delivery(exact,sign(exact),{...env,DV_ACCESS_TERM_MONTHS:'12'},async p=>termCalls.push(p),now),204);
assert.equal(termCalls[1].completedAt,new Date(now-2000).toISOString());

Object.assign(process.env,env);
const server=createServer();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 const url='http://127.0.0.1:'+server.address().port+'/api/gliiz-webhook';
 const body=JSON.stringify({event:'webhook.test',project_id:env.GLIIZ_MERCHANT_PROJECT});
 assert.equal((await fetch(url,{method:'POST',body,headers:sign(body)})).status,204);
 assert.equal((await fetch(url,{method:'POST',body})).status,401);
 assert.equal((await fetch(url,{method:'POST',body:'x'.repeat(33000)})).status,413);
 assert.equal((await fetch(url)).status,405);
}finally{server.close()}
console.log('PASS: 4 modules, signature, expiration, montant, devise, quantité, référence, projet, événement et routage HTTP.');

