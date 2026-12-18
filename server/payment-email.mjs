// Transactional email via Gmail API only, with server-private persistent outbox.
// OAuth scope: https://www.googleapis.com/auth/gmail.send
import {mkdir,open,readFile,writeFile,rename,readdir} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
const courseNames={chantilly:'Gâteau à la chantilly','creme-au-beurre':'Gâteau à la crème au beurre','gateaux-en-pot':'Gâteaux en pot et biscuits','buches-et-biscuits':'Bûches et biscuits'};
const emailOK=v=>typeof v==='string'&&v.length<=254&&/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(v);
const sha = v=>createHash('sha256').update(v).digest('hex');
function dateMillis(v){
  if(typeof v==='number')return v;
  if(v&&typeof v.toMillis==='function')return v.toMillis();
  if(v&&typeof v.value==='string')return Date.parse(v.value);
  return NaN;
}
function settings(env){
  if(env.DV_EMAIL_ENABLED!=='true')return null;
  const {DV_EMAIL_FROM, DV_EMAIL_ADMIN, DV_EMAIL_QUEUE, DV_EMAIL_START_AT, DV_GMAIL_CLIENT_ID, DV_GMAIL_CLIENT_SECRET, DV_GMAIL_REFRESH_TOKEN}=env;
  const since=Date.parse(DV_EMAIL_START_AT);
  const admins=[...new Set(String(DV_EMAIL_ADMIN||'').split(',').map(v=>v.trim().toLowerCase()).filter(Boolean))];
  if(!emailOK(DV_EMAIL_FROM)||admins.length<1||admins.length>5||!admins.every(emailOK)||!DV_EMAIL_QUEUE||!isAbsolute(DV_EMAIL_QUEUE)||
     !Number.isFinite(since)||!DV_GMAIL_CLIENT_ID||!DV_GMAIL_CLIENT_SECRET||!DV_GMAIL_REFRESH_TOKEN)
    throw Error('email-config');
  return {from:DV_EMAIL_FROM,admins,dir:DV_EMAIL_QUEUE,since,
    clientId:DV_GMAIL_CLIENT_ID,clientSecret:DV_GMAIL_CLIENT_SECRET,refreshToken:DV_GMAIL_REFRESH_TOKEN};
}
const validJob=j=>j&&emailOK(j.to)&&typeof j.course==='string'&&Object.hasOwn(courseNames,j.course)&&
  /^(100|9990|19990)$/.test(String(j.amount))&&/^DV-[A-F0-9]{24}$/.test(j.reference)&&
  ['student','admin'].includes(j.role)&&['pending','sent'].includes(j.status)&&
  Number.isSafeInteger(j.attempts)&&j.attempts>=0&&Number.isFinite(j.nextAt);
async function update(path,job){
  const tmp=path+'.'+randomUUID()+'.tmp';
  await writeFile(tmp,JSON.stringify(job),{mode:0o600,flag:'wx'});
  await rename(tmp,path);
}
export async function queuePaymentMail(payment,mail,env=process.env){
  const config=settings(env);
  if(!config||!mail)return 'skipped';
  const time=dateMillis(mail.recordedAt);
  // No email blasts for historical payments on activation.
  if(!Number.isFinite(time)||time<config.since)return 'skipped';
  if(!Object.hasOwn(courseNames,payment.course)||! /^(100|9990|19990)$/.test(String(mail.amount))||
     !/^DV-[A-F0-9]{24}$/.test(payment.reference))throw Error('email-payment-invalid');
  await mkdir(config.dir,{recursive:true,mode:0o700});
  for(const [role,to] of [['student',mail.email],...config.admins.map(to=>['admin',to])]){
    if(!emailOK(to)){console.warn('Payment email invalid recipient',role);continue;}
    const file=join(config.dir,sha(payment.paymentId+'|'+role+(role==='admin'?'|'+to:''))+'.json');
    const job={role,to,course:payment.course,amount:String(mail.amount),reference:payment.reference,
      status:'pending',attempts:0,nextAt:Date.now()};
    // Atomic publication: readers never see an incomplete JSON file. link fails
    // when the same payment/role was queued previously; existing marker remains.
    const tmp=file+'.'+randomUUID()+'.tmp';
    const h=await open(tmp,'wx',0o600);
    try {await h.writeFile(JSON.stringify(job));await h.sync();} finally {await h.close();}
    const {link,unlink}=await import('node:fs/promises');
    try{await link(tmp,file);}catch(err){if(err.code!=='EEXIST')throw err;}finally{await unlink(tmp);}
  }
  return 'queued';
}
const encode=s=>'=?UTF-8?B?'+Buffer.from(s).toString('base64')+'?=';
function rawMail(job,from,messageId){
  const name=courseNames[job.course];
  const subject=job.role==='student'?'Dulces Victoria — accès à votre formation confirmé':'Dulces Victoria — nouveau paiement confirmé';
  const body=job.role==='student'
    ? `Bonjour,\n\nVotre paiement de ${job.amount} FCFA pour la formation « ${name} » a été confirmé. Votre accès a été activé.\n\nRéférence : ${job.reference}\nAccéder à ma formation : https://dulesvictoria.tech/#espace/${job.course}\n\nMerci,\nDulces Victoria`
    : `Un paiement de ${job.amount} FCFA pour « ${name} » a été confirmé et l’accès traité.\nRéférence : ${job.reference}\nConsultez le tableau de bord : https://dulesvictoria.tech/#admin`;
  return Buffer.from([`From: Dulces Victoria <${from}>`,`To: ${job.to}`,`Subject: ${encode(subject)}`,
    `Message-ID: <${messageId}@dulesvictoria.tech>`,'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64','',Buffer.from(body).toString('base64').match(/.{1,76}/g).join('\r\n')].join('\r\n')).toString('base64url');
}
export function createGmailSender(config,request=fetch){
  let token='',expiry=0;
  return async (job,id)=>{
    if(!validJob(job))throw Error('email-job-invalid');
    if(Date.now()>=expiry){
      const response=await request('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{'content-type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,refresh_token:config.refreshToken,grant_type:'refresh_token'})});
      if(!response.ok)throw Error('email-auth-'+response.status);
      const result=await response.json();
      if(!result.access_token||!(Number(result.expires_in)>60))throw Error('email-auth-invalid');
      token=result.access_token;expiry=Date.now()+(Math.min(Number(result.expires_in),3600)-60)*1000;
    }
    const response=await request('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',redirect:'error',
      signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+token,'content-type':'application/json'},
      body:JSON.stringify({raw:rawMail(job,config.from,id)})});
    if(!response.ok){if(response.status===401)expiry=0;throw Error('email-send-'+response.status);}
    const result=await response.json();
    if(typeof result.id!=='string'||!result.id)throw Error('email-send-invalid');
    return result.id;
  };
}
export function startPaymentEmail(env=process.env){
  let config;
  try{config=settings(env);}catch{console.error('Payment email configuration incomplete');return;}
  if(!config)return;
  const send=createGmailSender(config);
  let busy=false;
  async function tick(){
    if(busy)return;
    busy=true;
    try{
      await mkdir(config.dir,{recursive:true,mode:0o700});
      for(const name of (await readdir(config.dir)).filter(n=>/^[a-f0-9]{64}\.json$/.test(n))){
        const file=join(config.dir,name);
        let job;
        try{job=JSON.parse(await readFile(file,'utf8'));}catch{console.warn('Payment email unreadable job');continue;}
        if(!validJob(job)||job.status==='sent'||job.nextAt>Date.now())continue;
        try{
          const id=await send(job,name.slice(0,-5));
          // Remove recipient and transaction references when sent; retain only a
          // deduplication marker. Reconciliation may safely re-queue a duplicate.
          await update(file,{status:'sent',sentAt:Date.now(),providerId:id});
          console.info('Payment email accepted',job.role);
        }catch{
          const attempts=job.attempts+1;
          await update(file,{...job,attempts,nextAt:Date.now()+Math.min(86400000,60000*2**Math.min(attempts,10))});
          console.warn('Payment email retry scheduled',job.role);
        }
      }
    }catch{console.warn('Payment email worker retry scheduled');}
    finally{busy=false;}
  }
  void tick();setInterval(tick,30000).unref();
}
