// Narrow Firestore REST adapter for createGrantStore. Firebase ID tokens are
// evaluated against Firestore rules, unlike service-account access tokens.
const SERVER_TIME = Symbol('server-time');
const fail = code => { throw Object.assign(new Error(code), {code}); };
class Time {
  constructor(value) {
    if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) fail('invalid-time');
    this.value = value;
  }
  isEqual(other) { return other instanceof Time && other.value === this.value; }
}
function decode(value) {
  if ('stringValue' in value) return value.stringValue;
  if ('timestampValue' in value) return new Time(value.timestampValue);
  if ('nullValue' in value) return null;
  // Other fields (e.g. numeric course prices) are not used by createGrantStore.
  // Never map an unsupported type to null, especially for expiresAt.
  return Symbol('unsupported-value');
}
function snapshot(doc) {
  if (!doc) return {exists:false, data:()=>undefined};
  const values = Object.fromEntries(Object.entries(doc.fields || {}).map(([k,v])=>[k,decode(v)]));
  return {exists:true, createTime:new Time(doc.createTime), data:()=>values};
}
function write(mode, name, data, read) {
  if (!read.has(name)) fail('read-required');
  const version = read.get(name);
  if ((mode === 'create' && version) || (mode === 'update' && !version)) fail('write-conflict');
  const fields = {}, transforms = [];
  for (const [fieldPath, value] of Object.entries(data)) {
    if (value === SERVER_TIME) transforms.push({fieldPath, setToServerValue:'REQUEST_TIME'});
    else if (typeof value === 'string') fields[fieldPath] = {stringValue:value};
    else if (value instanceof Time) fields[fieldPath] = {timestampValue:value.value};
    else fail('unsupported-field');
  }
  const mutation = {update:{name, fields}, currentDocument:version ? {updateTime:version} : {exists:false}};
  if (mode === 'update') mutation.updateMask = {fieldPaths:Object.keys(fields)};
  if (transforms.length) mutation.updateTransforms = transforms;
  return mutation;
}

export function createScoped(env=process.env, request=fetch) {
  const {FIREBASE_PROJECT_ID:project, FIREBASE_API_KEY:key, GLIIZ_BOT_EMAIL:email, GLIIZ_BOT_PASSWORD:password} = env;
  if (!/^[a-z][a-z0-9-]{5,29}$/.test(project || '') || !key || !email || !password) fail('bot-config');
  const root = 'projects/'+project+'/databases/(default)/documents';
  let session, pending;
  async function post(url, body, token) {
    const headers = {'Content-Type':'application/json'};
    if (token) headers.Authorization = 'Bearer '+token;
    let response;
    try {
      response = await request(url,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(7500)});
    } catch { fail('bot-network'); }
    if (!response.ok) {
      if (token && response.status === 401) session = undefined;
      if (token && response.status === 409) fail('transaction-aborted');
      fail((token ? 'firestore-' : 'bot-auth-')+response.status);
    }
    try { return await response.json(); } catch { fail('invalid-response'); }
  }
  async function login() {
    const result = await post('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(key),
      {email,password,returnSecureToken:true});
    if (!result.idToken || !(Number(result.expiresIn)>60)) fail('bot-auth');
    session = {token:result.idToken, until:Date.now()+(Math.min(3600,Number(result.expiresIn))-60)*1000};
    return session.token;
  }
  async function transact(fn) {
    const token = session?.until > Date.now() ? session.token : await (pending ||= login().finally(()=>{pending=undefined;}));
    const call = (method,data) => post('https://firestore.googleapis.com/v1/'+root+':'+method,data,token);
    const {transaction} = await call('beginTransaction',{options:{readWrite:{}}});
    if (!transaction) fail('invalid-transaction');
    const read = new Map(), writes = [];
    // Every batch uses the same read-write transaction, including profile and
    // course reads. Firestore protects these reads without writing to them.
    async function getAll(...documents) {
      if (writes.length) fail('read-after-write');
      const result = await call('batchGet',{documents,transaction});
      const snapshots = new Map();
      if (!Array.isArray(result)) fail('invalid-batch');
      for (const row of result) {
        const name = row.found?.name || row.missing;
        if (!documents.includes(name) || snapshots.has(name) || (row.found && !row.found.updateTime)) fail('invalid-document');
        snapshots.set(name,snapshot(row.found));
        read.set(name,row.found?.updateTime || null);
      }
      return documents.map(name=>snapshots.get(name) || fail('incomplete-batch'));
    }
    try {
      const result = await fn({
        getAll, get:async name=>(await getAll(name))[0],
        create:(name,data)=>writes.push(write('create',name,data,read)),
        update:(name,data)=>writes.push(write('update',name,data,read)),
        set:(name,data)=>writes.push(write('set',name,data,read))
      });
      if (!writes.length) await call('rollback',{transaction});
      else {
        const ack = await call('commit',{transaction,writes});
        if (!ack?.commitTime || ack.writeResults?.length !== writes.length) fail('invalid-commit');
      }
      return result;
    } catch (error) {
      await call('rollback',{transaction}).catch(()=>{});
      throw error;
    }
  }
  const db = {
    doc(path) {
      if (!/^(?:users|courses|enrollments|gliizSystem|gliizOrders|gliizReceipts|gliizEvents)\/[a-zA-Z0-9_-]{1,180}$/.test(path)) fail('invalid-path');
      return root+'/'+path;
    },
    async runTransaction(fn) {
      for (let i=0; ; i++) {
        try { return await transact(fn); }
        catch (error) {
          if (i>=2 || !['transaction-aborted','firestore-401'].includes(error.code)) throw error;
          await new Promise(resolve=>setTimeout(resolve,50*(i+1)+Math.random()*100));
        }
      }
    }
  };
  return {db,stamp:()=>SERVER_TIME};
}
