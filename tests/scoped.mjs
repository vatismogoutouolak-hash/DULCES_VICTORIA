import assert from 'node:assert/strict';
import {createGrantStore} from '../server/grants.mjs';
import {createScoped} from '../server/scoped.mjs';
const env = {FIREBASE_PROJECT_ID:'demo-live',FIREBASE_API_KEY:'demo',GLIIZ_BOT_EMAIL:'test@example.invalid',GLIIZ_BOT_PASSWORD:'fake'};
const docs = new Map(), root='projects/demo-live/databases/(default)/documents/';
const now = '2026-12-01T12:30:00.001234Z';
const uid = 'student', course = 'chantilly', reference='DV-'+'A'.repeat(24);
function seed(path,values) {
  const name = root+path;
  docs.set(name,{name,fields:Object.fromEntries(Object.entries(values).map(([key,stringValue])=>[key,{stringValue}])),createTime:now,updateTime:now});
}
seed('users/student',{status:'active',role:'student'});
seed('courses/chantilly',{status:'published'});
seed('enrollments/student_chantilly',{status:'pending',userId:uid,courseId:course});
let logins=0, commits=0, tx=0, rollbacks=0, conflict=true;
async function mock(url, options) {
  const body=JSON.parse(options.body);
  assert.equal(options.redirect,'error');
  if (url.startsWith('https://identitytoolkit.googleapis.com/')) {
    logins++;
    assert.equal(body.email,env.GLIIZ_BOT_EMAIL);
    assert.equal(body.password,env.GLIIZ_BOT_PASSWORD);
    return Response.json({idToken:'mock-token',expiresIn:'3600'});
  }
  assert.equal(options.headers.Authorization,'Bearer mock-token');
  const method=url.split(':').at(-1);
  if (method==='beginTransaction') return Response.json({transaction:String(++tx)});
  assert.equal(body.transaction,String(tx));
  if (method==='rollback') {rollbacks++;return Response.json({});}
  if (method==='batchGet') return Response.json(body.documents.reverse().map(name=>docs.has(name)?{found:docs.get(name)}:{missing:name}));
  assert.equal(method,'commit');
  if (conflict) { conflict=false; return Response.json({}, {status:409}); }
  commits++;
  for (const w of body.writes) {
    const {name,fields}=w.update;
    const prior=docs.get(name);
    assert.deepEqual(w.currentDocument,prior?{updateTime:prior.updateTime}:{exists:false});
    if (w.updateMask) assert.deepEqual(w.updateMask.fieldPaths,Object.keys(fields));
    const result=w.updateMask?{...prior.fields,...fields}:fields;
    for (const transform of w.updateTransforms) {
      assert.equal(transform.setToServerValue,'REQUEST_TIME');
      result[transform.fieldPath]={timestampValue:now};
    }
    docs.set(name,{name,fields:result,createTime:now,updateTime:now});
  }
  return Response.json({commitTime:now,writeResults:body.writes.map(()=>({}))});
}
const {db,stamp}=createScoped(env,mock);
const store=createGrantStore(db,stamp);
assert.equal(await store.checkStore(),true);
await store.registerOrder({uid,course,reference});
const payment={course,reference,paymentId:'payment1',eventId:'event1'};
assert.equal((await store.grantPaid(payment)).status,'granted');
assert.equal(docs.get(root+'enrollments/student_chantilly').fields.status.stringValue,'active');
assert.equal(docs.get(root+'enrollments/student_chantilly').fields.userId.stringValue,uid);
assert.ok([...docs.keys()].some(name=>name.startsWith(root+'gliizEvents/')));
assert.equal((await store.grantPaid(payment)).status,'duplicate');
assert.equal(logins,1);
assert.equal(commits,3);
assert.equal(rollbacks,2);
assert.throws(()=>createScoped({...env,GLIIZ_BOT_PASSWORD:''}));
console.log('PASS: scoped Firestore REST with simulated auth, conflict retry, timestamps, order, event, grant and duplicate.');
