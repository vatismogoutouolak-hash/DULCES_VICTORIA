import assert from 'node:assert/strict';
import {reconcile,cooldown429,ACTIVE_POLL_MS,IDLE_POLL_MS} from '../server/reconcile.mjs';
import {hosted} from '../server/gliiz.mjs';
const env={GLIIZ_AUTO:'true',DV_CHANTILLY_TEST:'true'};
const sale={id:'a1',product_id:hosted.chantilly.split('/').pop(),amount:100,currency:'XAF',quantity:1,status:'completed',completed_at:'2026-12-15T06:14:09Z',client_reference:'DV-100FA0'+'A'.repeat(18)};
const seen=new Set(),calls=[];
async function run(change){
  await reconcile(env,async path=>path.includes('?')?{payments:[sale]}:{payment:{...sale,...change}},async p=>{calls.push(p);return {status:'granted'}},seen);
}
for(const change of [{id:'bad'},{currency:'USD'},{amount:1},{quantity:2},{status:'pending'},{client_reference:'DV-100FA0'+'B'.repeat(18)},{product_id:'bad'}])await run(change);
assert.equal(calls.length,0);
await run({});await run({});
assert.deepEqual(calls,[{course:'chantilly',reference:sale.client_reference,paymentId:sale.id,amount:100}]);


const now=Date.parse('2026-12-17T18:20:00Z');
assert.equal(cooldown429(now,null,true),Date.parse('2026-12-18T00:00:30Z'));
assert.equal(cooldown429(now,'120',false),now+ACTIVE_POLL_MS);
assert.equal(cooldown429(now,'3600',false),now+3600000);
assert.equal(IDLE_POLL_MS,14400000);
console.log('PASS: reconciliation, active/idle quota control, UTC daily-reset cooldown');
