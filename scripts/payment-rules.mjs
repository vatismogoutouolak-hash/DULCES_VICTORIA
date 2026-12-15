// Generate a reviewable proposal from a copy of the LIVE rules. No deployment.
import {readFileSync} from 'node:fs';
const [, , file, uid] = process.argv;
if (!file || !/^[A-Za-z0-9_-]{20,64}$/.test(uid||'')) throw Error('Expected live rules file and Firebase bot uid');
const rules=readFileSync(file,'utf8');
const point='  function signed()';
if(rules.split(point).length!==2 || rules.includes('paymentWorker(') || !rules.includes('function enrollmentValid(')) throw Error('Unexpected rules');
const block=`  function paymentWorker() {
   return request.auth != null && request.auth.uid == '${uid}'
    && request.auth.token.firebase.sign_in_provider == 'password';
  }
  function paidEnrollment(id) {
   let d=request.resource.data;
   return paymentWorker() && d.status == 'active' && enrollmentValid(d,id)
    && d.get('expiresAt',null) == null
    && d.courseId in ['chantilly','creme-au-beurre','gateaux-en-pot','buches-et-biscuits']
    && get(/databases/$(database)/documents/users/$(d.userId)).data.status == 'active'
    && get(/databases/$(database)/documents/users/$(d.userId)).data.role == 'student'
    && get(/databases/$(database)/documents/courses/$(d.courseId)).data.status == 'published';
  }
  match /users/{uid} { allow get: if paymentWorker(); }
  match /enrollments/{id} {
   allow get: if paymentWorker();
   allow create: if paidEnrollment(id) && request.resource.data.createdAt == request.time;
   allow update: if paidEnrollment(id) && resource.data.status == 'pending'
    && resource.data.get('expiresAt',null) == null
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['updatedAt','status']);
  }
  match /gliizSystem/writeCheck {
   allow get, create, update: if paymentWorker();
  }
  match /gliizOrders/{ref} {
   allow get: if admin();
   allow get: if paymentWorker();
   allow create: if paymentWorker() && ref.matches('^DV-[0-9A-F]{24}$') && request.resource.data.status == 'pending';
   allow update: if paymentWorker() && resource.data.status == 'pending' && request.resource.data.status == 'paid'
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['updatedAt','status','paymentHash']);
  }
  match /gliizReceipts/{hash} { allow get, create: if paymentWorker(); allow read: if admin(); }
  match /gliizEvents/{hash} { allow get, create: if paymentWorker(); }
`;
process.stdout.write(rules.replace(point,()=>block+point));
