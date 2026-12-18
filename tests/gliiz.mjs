import assert from 'node:assert/strict';
import {checkout} from '../server/gliiz.mjs';
const env={GLIIZ_API_KEY:'gliiz_mock',GLIIZ_PROJECT_ID:'test'};
const id='12345678-1234-1234-1234-123456789012';
const product={id,price:19990,currency:'XAF',buy_url:'https://www.gliiz.com/buy/'+id};
const catalog={products:[product],payment_collection_active:true,hosted_checkout_available:true};
const mock=async url=>Response.json(url.endsWith('/me')?{project:{id:'test'}}:catalog);
for(const course of ['chantilly','creme-au-beurre','gateaux-en-pot','buches-et-biscuits']){
  env['GLIIZ_PRODUCT_'+course.replaceAll('-','_').toUpperCase()]=id;
  product.price=course==='chantilly'?19990:9990;
  assert.deepEqual(await checkout(course,env,mock),{price:product.price,currency:'XAF',buy_url:product.buy_url});
}
product.price=19990;
await assert.rejects(checkout('chantilly',{},mock));
await assert.rejects(checkout('chantilly',{...env,GLIIZ_PROJECT_ID:'other'},mock));
await assert.rejects(checkout('chantilly',env,async()=>new Response('',{status:401})));
for(const change of [{price:1},{buy_url:'https://example.org'},{payable:false},{currency:'USD'},{id:'wrong'}]){
  catalog.products=[{...product,...change}];
  await assert.rejects(checkout('chantilly',env,mock));
}
catalog.products=[product];
catalog.payment_collection_active=false;
await assert.rejects(checkout('chantilly',env,mock));

import {enrollmentReference} from '../server/gliiz.mjs';
const config={FIREBASE_PROJECT_ID:'demo',GLIIZ_REFERENCE_SECRET:'k'.repeat(32)};
const headers={authorization:'Bearer a.b.c','x-enrollment-id':'student_chantilly'};
let status='pending', profileStatus='active';
const firestore=async (url,opts)=>{
  assert.equal(opts.headers.Authorization,headers.authorization);
  if (url.includes('/users/')) return Response.json({name:url.split('/v1/')[1],
    createTime:'2025-01-01T00:00:00Z',fields:{status:{stringValue:profileStatus}}});
  if (status==='missing') return new Response('',{status:404});
  return Response.json({name:url.split('/v1/')[1],createTime:'2026-01-01T00:00:00Z',
    fields:{userId:{stringValue:'student'},courseId:{stringValue:'chantilly'},status:{stringValue:status}}});
};
const ref=await enrollmentReference(headers,'chantilly',config,firestore);
assert.match(ref,/^DV-[A-F0-9]{24}$/);
await assert.rejects(enrollmentReference({},'chantilly',config,firestore));
await assert.rejects(enrollmentReference(headers,'chantilly',config,async()=>new Response('',{status:403})));
await assert.rejects(enrollmentReference(headers,'gateaux-en-pot',config,firestore));
await assert.rejects(enrollmentReference(headers,'chantilly',{},firestore));
status='active';
await assert.rejects(enrollmentReference(headers,'chantilly',config,firestore));
assert.equal(await enrollmentReference(headers,'chantilly',config,firestore,true),ref);

import handler from '../api/gliiz.js';
status='pending';
catalog.payment_collection_active=true;
const savedFetch=globalThis.fetch;
const savedEnv=process.env;
try {
  process.env={...savedEnv,...config,...env};
  globalThis.fetch=(url,opts)=>url.startsWith('https://firestore.googleapis.com/')?firestore(url,opts):mock(url);
  const req={method:'GET',headers,query:{courseId:'chantilly',ref:'untrusted'}};
  const res={setHeader(){},status(code){this.code=code;return this},json(value){return value}};
  const result=await handler(req,res);
  assert.equal(res.code,200);
  assert.equal(result.buy_url,product.buy_url+'?ref='+ref);
  assert.equal(result.reference,ref);
  catalog.products=[{...product,buy_url:product.buy_url+'?ref=untrusted'}];
  await handler(req,res);
  assert.equal(res.code,503);
} finally {
  process.env=savedEnv;
  globalThis.fetch=savedFetch;
}

const local={FIREBASE_PROJECT_ID:'dulces-victoria-7cf8f'};
const links=new Set();
for (const slug of ['chantilly','creme-au-beurre','gateaux-en-pot','buches-et-biscuits']){
  const offer=await checkout(slug,local);
  assert.equal(offer.price,slug==='chantilly'?19990:9990);
  assert.match(offer.buy_url,/^https:\/\/www\.gliiz\.com\/buy\/[a-f0-9-]{36}$/);
  links.add(offer.buy_url);
}
assert.equal(links.size,4);
await assert.rejects(checkout('unknown',local));
await assert.rejects(checkout('chantilly',{...local,GLIIZ_DISABLED:'true'}));
await assert.rejects(checkout('chantilly',{...local,GLIIZ_PROJECT_ID:'other'}));
const studentRef=await enrollmentReference(headers,'chantilly',local,firestore);
assert.equal(studentRef,await enrollmentReference(headers,'chantilly',local,firestore,true));
await assert.rejects(enrollmentReference(headers,'chantilly',local,async()=>new Response('',{status:403})));

import {enrollmentReferences} from '../server/gliiz.mjs';
import {createHmac} from 'node:crypto';
status='missing';
assert.equal(await enrollmentReference(headers,'chantilly',config,firestore),ref);
await assert.rejects(enrollmentReference(headers,'chantilly',config,firestore,true));
const other={...headers,'x-enrollment-id':'student_gateaux-en-pot'};
assert.notEqual(await enrollmentReference(other,'gateaux-en-pot',config,firestore),ref);
profileStatus='suspended';
await assert.rejects(enrollmentReference(headers,'chantilly',config,firestore));
profileStatus='active';
status='revoked';
await assert.rejects(enrollmentReference(headers,'chantilly',config,firestore));
status='pending';
const old='DV-'+createHmac('sha256',config.GLIIZ_REFERENCE_SECRET)
  .update('projects/demo/databases/(default)/documents/enrollments/student_chantilly|2026-01-01T00:00:00Z')
  .digest('hex').slice(0,24).toUpperCase();
assert.deepEqual(await enrollmentReferences(headers,'chantilly',config,firestore,true),
  {reference:ref,legacyReference:old});
assert.equal(await enrollmentReference(headers,'chantilly',config,firestore,true,true),old);

const trial={...local,DV_CHANTILLY_TEST:'true',GLIIZ_AUTO:'true'};
assert.equal((await checkout('chantilly',trial)).price,100);
assert.equal((await checkout('chantilly',{...trial,GLIIZ_AUTO:'false'})).price,19990);
assert.equal((await checkout('chantilly',{...trial,DV_CHANTILLY_TEST:'false'})).price,19990);
assert.equal((await checkout('gateaux-en-pot',trial)).price,9990);
const trialRef=await enrollmentReference(headers,'chantilly',trial,firestore);
assert.match(trialRef,/^DV-100FA0[A-F0-9]{18}$/);
assert.notEqual(studentRef,trialRef);
assert.equal(trialRef,await enrollmentReference(headers,'chantilly',trial,firestore,true));

