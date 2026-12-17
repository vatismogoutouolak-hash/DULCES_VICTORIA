import assert from 'node:assert/strict';
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {queuePaymentMail,createGmailSender} from '../server/payment-email.mjs';
const dir=await mkdtemp(join(tmpdir(),'dv-email-'));
try{
  const env={DV_EMAIL_ENABLED:'true',DV_EMAIL_FROM:'school@example.com',DV_EMAIL_ADMIN:'admin@example.com, admin2@example.com,ADMIN@example.com',DV_EMAIL_QUEUE:dir,DV_EMAIL_START_AT:'2026-01-01T00:00:00.000Z',DV_GMAIL_CLIENT_ID:'mock-client',DV_GMAIL_CLIENT_SECRET:'mock-secret',DV_GMAIL_REFRESH_TOKEN:'mock-refresh'};
  const payment={paymentId:'test-payment',course:'chantilly',reference:'DV-100FA0'+'A'.repeat(18)};
  const mail={email:'student@example.com',amount:'100',recordedAt:Date.parse('2026-02-01')};
  assert.equal(await queuePaymentMail(payment,mail,{}),'skipped');
  assert.equal(await queuePaymentMail(payment,{...mail,recordedAt:Date.parse('2025-12-31')},env),'skipped');
  assert.equal(await queuePaymentMail(payment,mail,env),'queued');
  await queuePaymentMail(payment,mail,env);
  const entries=await readdir(dir);
  assert.equal(entries.length,3);
  const jobs=await Promise.all(entries.map(async file=>JSON.parse(await readFile(join(dir,file),'utf8'))));
  assert.deepEqual(jobs.map(j=>j.role).sort(),['admin','admin','student']);
  assert.equal(jobs.find(j=>j.role==='student').to,mail.email);
  assert.deepEqual(jobs.filter(j=>j.role==='admin').map(j=>j.to).sort(),['admin2@example.com','admin@example.com'].sort());
  await assert.rejects(queuePaymentMail(payment,mail,{...env,DV_EMAIL_ADMIN:'admin@example.com,broken'}),/email-config/);
  const calls=[];
  const sender=createGmailSender({from:'school@example.com',clientId:'mock',clientSecret:'mock',refreshToken:'mock'},async (url,options)=>{
    calls.push([url,options]);
    return {ok:true,json:async()=>url.includes('oauth2')?{access_token:'test-token',expires_in:3600}:{id:'accepted'}};
  });
  for(const job of jobs) assert.equal(await sender(job,'1234'),'accepted');
  assert.equal(calls.length,4); // one token refresh, three messages
  const payload=JSON.parse(calls[1][1].body);
  const raw=Buffer.from(payload.raw,'base64url').toString();
  assert.match(raw,/MIME-Version: 1.0/);
  assert.match(raw,/Message-ID: <1234@dulesvictoria.tech>/);
  assert.ok(raw.includes('To: '+jobs[0].to));
  console.log('PASS: payment email disabled, cutoff, persistent queue dedupe, recipient validation and simulated Gmail API.');
} finally{await rm(dir,{recursive:true,force:true});}
