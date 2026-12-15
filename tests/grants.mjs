import assert from 'node:assert/strict';
import {createGrantStore} from '../server/grants.mjs';

const uid = 'student1', course = 'chantilly', reference = 'DV-'+'1'.repeat(24);
const order = {uid, course, reference};
const payment = {course, reference, paymentId:'test-payment-1'};
const path = 'enrollments/'+uid+'_'+course;
const profile = 'users/'+uid;
const enrollment = {userId:uid, courseId:course, createdAt:1, status:'pending'};
function fixture() {
  const rows = new Map([[profile,{status:'active',role:'student'}], ['courses/'+course, {status:'published'}]]);
  let creation = {isEqual(other){return this === other;}};
  const db = {
    doc: key => key,
    async runTransaction(callback) {
      const next = new Map(rows);
      const get = key => ({exists:rows.has(key), data:()=>rows.get(key), createTime:creation});
      const result = await callback({
        get, getAll:(...keys)=>keys.map(get), set:(k,v)=>next.set(k,v),
        create(k,v){assert.ok(!next.has(k));next.set(k,v);},
        update(k,v){assert.ok(next.has(k));next.set(k,{...next.get(k),...v});}
      });
      for (const [k,v] of next) rows.set(k,v);
      return result;
    }
  };
  return {rows, ...createGrantStore(db,()=>42), replaceProfile(){creation={...creation};}};
}
const f=fixture();
assert.equal(await f.checkStore(),true);
assert.deepEqual(f.rows.get('gliizSystem/writeCheck'),{checkedAt:42});
await assert.rejects(f.grantPaid(payment), /unmatched-order/);
for (const change of [{uid:'bad/path'}, {reference:'invalid'}, {course:'unknown'}])
  await assert.rejects(f.registerOrder({...order,...change}));
await f.registerOrder(order);
await f.registerOrder(order);
assert.ok(!f.rows.has(path));
await assert.rejects(f.grantPaid({...payment,course:'creme-au-beurre'}));
await assert.rejects(f.grantPaid({...payment,paymentId:''}));
assert.equal((await f.grantPaid(payment)).status,'granted');
assert.deepEqual(f.rows.get(path),{...enrollment,status:'active',createdAt:42,updatedAt:42});
f.rows.set(path,{...enrollment,status:'revoked'});
assert.equal((await f.grantPaid(payment)).status,'duplicate');
assert.equal(f.rows.get(path).status,'revoked');
await assert.rejects(f.grantPaid({...payment,paymentId:'other'}));
const second = 'DV-'+'2'.repeat(24);
f.rows.set('users/second',f.rows.get(profile));
await f.registerOrder({...order,uid:'second',reference:second});
await assert.rejects(f.grantPaid({...payment,reference:second}),/payment-conflict/);
assert.ok(!f.rows.has('enrollments/second_'+course));
for (const mutate of [
  g=>g.rows.set(path,{...enrollment,status:'revoked'}),
  g=>g.rows.set(path,{...enrollment,expiresAt:1}),
  g=>g.rows.set(path,{...enrollment,userId:'other'}),
  g=>g.rows.set(profile,{status:'suspended',role:'student'}),
  g=>g.rows.set('courses/'+course,{status:'hidden'}),
  g=>g.replaceProfile()
]) {
  const g=fixture();
  await g.registerOrder(order);
  mutate(g);
  await assert.rejects(g.grantPaid(payment));
  assert.equal(g.rows.get('gliizOrders/'+reference).status,'pending');
  assert.ok(![...g.rows.keys()].some(k=>k.startsWith('gliizReceipts/')));
}
for (const status of ['pending','active']) {
  const g=fixture();
  await g.registerOrder(order);
  g.rows.set(path,{...enrollment,status});
  assert.equal((await g.grantPaid(payment)).status,status==='pending'?'granted':'already_active');
  assert.equal(g.rows.get(path).createdAt,1);
  assert.equal(g.rows.get(path).status,'active');
}
console.log('PASS: simulated Firestore grants, mapping, idempotency, revocation, suspension, expiry and replay.');
