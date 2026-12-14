import assert from 'node:assert/strict';
import {checkout} from '../server/gliiz.mjs';
const env={GLIIZ_API_KEY:'gliiz_mock',GLIIZ_PROJECT_ID:'test'};
const id='12345678-1234-1234-1234-123456789012';
const product={id,price:19990,currency:'XAF',buy_url:'https://www.gliiz.com/buy/'+id};
const catalog={products:[product],payment_collection_active:true,hosted_checkout_available:true};
const mock=async url=>Response.json(url.endsWith('/me')?{project:{id:'test'}}:catalog);
for(const course of ['chantilly','creme-au-beurre','gateaux-en-pot','buches-et-biscuits']){
  env['GLIIZ_PRODUCT_'+course.replaceAll('-','_').toUpperCase()]=id;
  assert.deepEqual(await checkout(course,env,mock),{price:19990,currency:'XAF',buy_url:product.buy_url});
}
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
