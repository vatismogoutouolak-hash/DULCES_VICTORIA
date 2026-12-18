import {startReconciliation} from './reconcile.mjs';
import {startPaymentEmail} from './payment-email.mjs';
import webhook from './paid.mjs';
import http from 'node:http';
import {isIP} from 'node:net';
import {readFile,realpath,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {resolve,dirname,relative,sep,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import gliiz from '../api/gliiz.js';
import config from '../api/config.js';
import video from '../api/video.js';
import stream from '../api/stream.js';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
// Public assets and explicitly exported introductory clips only.
const PUBLIC=new Map([['/','index.html'],['/index.html','index.html'],['/app.js','app.js'],['/opening.js','opening.js'],['/backend.js','backend.js'],['/site-editor.js','site-editor.js'],['/style.css','style.css'],['/robots.txt','robots.txt'],['/cover.webp','cover.webp'],['/cover-mobile.webp','cover-mobile.webp'],['/logo-dulces-victoria.webp','logo-dulces-victoria.webp'],['/icone-dulces-victoria.webp','icone-dulces-victoria.webp']]);
const PUBLIC_FORMATION = /^\/formation\/(chantilly|creme-au-beurre|gateaux-en-pot|buches-et-biscuits)$/;
const PUBLIC_GUIDE = /^\/fiches\/fiche-decouverte-(chantilly|creme-au-beurre|gateaux-en-pot|buches-et-biscuits)\.pdf$/;
const CREATION_PHOTO = /^\/creations\/(?:gateau-(?:00(?:27|28|30|31|36|39|40|41|43|44|45|48)|atelier-piece-florale|noeud-ivoire|stade-blaugrana|mariage-rose-ivoire|parfum-fleuri|licorne-arc-en-ciel|ordinateur|sac-couture|corset-noir-or|anniversaire-cameroun|banque-trompe-oeil|coeur-rose)|(?:gateau|apercu)-(?:bouquet-rose|licorne-doree|desserts-en-pot|pots-chocolat|piece-florale|ruban-rouge|rose-et-bleu|petites-voitures))\.webp$/;
const PUBLIC_INTRO = /^\/intros\/(chantilly|creme-au-beurre|gateaux-en-pot)\.mp4$/;
const LEGACY = new Map([
  ['/inscription.html','#inscription'], ['/espace.html','#espace'], ['/administration.html','#admin'],
  ['/formations.html','#formations'], ['/creations.html','#creations'], ['/ecole.html','#a-propos'], ['/aide.html','#faq'],
  ['/formation-chantilly.html','#formation/chantilly'], ['/formation-creme-au-beurre.html','#formation/creme-au-beurre'],
  ['/formation-gateaux-en-pot.html','#formation/gateaux-en-pot'],
  ['/formation-buches-et-biscuits.html','#formation/buches-et-biscuits']
]);
const TYPES={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',txt:'text/plain; charset=utf-8',webp:'image/webp',pdf:'application/pdf',xml:'application/xml; charset=utf-8'};
const API=new Map([
  ['/api/gliiz-webhook',{handler:webhook,limit:180}],
  ['/api/gliiz',{handler:gliiz,limit:30}],
  ['/api/config',{handler:config,limit:180}],
  ['/api/video',{handler:video,limit:60}],
  ['/api/stream',{handler:stream,limit:720}]
]);
const SECURITY={
  'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self' https://cdn.jsdelivr.net https://www.gstatic.com https://apis.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://cdn.jsdelivr.net https://*.googleapis.com https://*.firebaseio.com https://*.firebasestorage.app https://*.appspot.com; frame-src https://*.firebaseapp.com https://accounts.google.com; media-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
};
function adapter(res){
  res.status=code=>{res.statusCode=code;return res;};
  res.json=value=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(value));return res;};
  res.send=value=>{res.end(value);return res;};
}
function clientIP(req){
  const address=req.socket.remoteAddress || 'unknown';
  // Only a loopback reverse proxy may supply a client address. It must overwrite this header.
  if(process.env.TRUST_LOOPBACK_PROXY==='true' && ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address)) {
    const forwarded=req.headers['x-real-ip'];
    if(typeof forwarded==='string' && isIP(forwarded))return forwarded;
  }
  return address;
}
function limiter(){
  const counters=new Map();
  let nextSweep=0;
  return (req,route,limit)=>{
    const now=Date.now();
    if(now>=nextSweep){
      for(const [key,value]of counters)if(value.until<=now)counters.delete(key);
      nextSweep=now+5000;
    }
    // Independent limits accommodate HLS segments while bounding token generation.
    const key=`${clientIP(req)}:${route}`;
    let item=counters.get(key);
    if(!item || item.until<=now){if(counters.size>=20000)return false;item={count:0,until:now+60000};counters.set(key,item);}
    return ++item.count<=limit;
  };
}
async function parseJSON(req){
  const length=Number(req.headers['content-length']);
  if(Number.isFinite(length) && length>16384)throw Object.assign(new Error('Corps trop volumineux.'),{status:413});
  const contentType=String(req.headers['content-type']||'').split(';',1)[0].trim().toLowerCase();
  if(contentType!=='application/json')throw Object.assign(new Error('Content-Type application/json requis.'),{status:415});
  let size=0;const chunks=[];
  for await(const chunk of req){size+=chunk.length;if(size>16384)throw Object.assign(new Error('Corps trop volumineux.'),{status:413});chunks.push(chunk);}
  try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value || typeof value!=='object' || Array.isArray(value))throw new Error();return value;}catch{throw Object.assign(new Error('JSON invalide.'),{status:400});}
}
async function serveIntro(req,res,name) {
  if (process.env.VIDEO_STORAGE !== 'local' || !process.env.VIDEO_ROOT) return res.status(404).end();
  const videoRoot=await realpath(process.env.VIDEO_ROOT);
  const directory=resolve(videoRoot,'public-intros');
  const file=resolve(directory,name+'.mp4');
  // An exported preview must be a regular file at its exact path, never a symlink to a lesson.
  if (await realpath(file)!==file) return res.status(404).end();
  const {size}=await stat(file).then(info=>info.isFile()?info:{size:0});
  if (!size) return res.status(404).end();
  let start=0,end=size-1;
  const partial=Boolean(req.headers.range);
  if (partial) {
    const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range?.[1]) {
      start=Number(range[1]);
      if (range[2]) end=Math.min(end,Number(range[2]));
    } else if (range?.[2] && Number(range[2])>0) {
      start=Math.max(0,size-Number(range[2]));
    } else start=size;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start>=size || end<start) {
      res.setHeader('Content-Range',`bytes */${size}`);
      return res.status(416).end();
    }
    res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
  }
  res.status(partial?206:200);
  res.setHeader('Content-Type','video/mp4');
  res.setHeader('Accept-Ranges','bytes');
  res.setHeader('Content-Length',end-start+1);
  res.setHeader('Cache-Control','public, max-age=3600');
  if (req.method==='HEAD') return res.end();
  const source=createReadStream(file,{start,end});
  res.on('close',()=>source.destroy());
  source.on('error',()=>res.destroy());
  source.pipe(res);
}
export function createServer({publicRoot=resolve(ROOT,'public')}={}){
  const allow=limiter();
  const server=http.createServer(async(req,res)=>{
    adapter(res);for(const [key,value]of Object.entries(SECURITY))res.setHeader(key,value);
    try{
      if(!req.url || req.url.length>8192)return res.status(414).end();
      const url=new URL(req.url,'http://localhost');
      const path=decodeURIComponent(url.pathname);
      if(path.includes('\0') || path.includes('\\') || path.split('/').some(p=>p==='..'||p==='.'))return res.status(400).end();
      if(path==='/health'){if(req.method!=='GET'&&req.method!=='HEAD')return res.status(405).end();return req.method==='HEAD'?res.status(200).end():res.status(200).json({status:'ok'});}
      if(path.startsWith('/api/')){
        res.setHeader('Cache-Control','private, no-store');
        const route=API.get(path);
        if(!route)return res.status(404).end();
        if(!allow(req,path,route.limit)){res.setHeader('Retry-After','60');return res.status(429).json({error:'Trop de requêtes. Réessayez dans une minute.'});}
        req.query=Object.fromEntries(url.searchParams);
        // Reject duplicates to avoid ambiguous playback authorization.
        if([...url.searchParams.keys()].some(k=>url.searchParams.getAll(k).length!==1))return res.status(400).end();
        if(path==='/api/video' && req.method==='POST')req.body=await parseJSON(req);
        return await route.handler(req,res);
      }
      if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');return res.status(405).end();}
      const intro=PUBLIC_INTRO.exec(path);
      if(intro)return await serveIntro(req,res,intro[1]);
      if(LEGACY.has(path)){res.setHeader('Location', '/' + LEGACY.get(path));return res.status(302).end();}
      const seo=PUBLIC_FORMATION.exec(path);
      const name=PUBLIC.get(path) ?? (seo ? 'seo/'+seo[1]+'.html' : path==='/sitemap.xml' ? 'seo/sitemap.xml' : (CREATION_PHOTO.test(path) || PUBLIC_GUIDE.test(path)) ? path.slice(1) : null);if(!name)return res.status(404).end();
      const root=await realpath(publicRoot),file=await realpath(resolve(root,name)),rel=relative(root,file);
      if(!rel || rel.startsWith(`..${sep}`)||rel==='..'||isAbsolute(rel))return res.status(404).end();
      const info=await stat(file);if(!info.isFile())return res.status(404).end();
      res.setHeader('Content-Type',TYPES[name.split('.').pop()]||'application/octet-stream');
      if(PUBLIC_GUIDE.test(path))res.setHeader('Content-Disposition','attachment; filename="'+name.split('/').pop()+'"');
      res.setHeader('Content-Length',info.size);res.setHeader('Cache-Control',name.endsWith('.webp')?'public, max-age=86400':'no-cache');
      if(req.method==='HEAD')return res.end();
      const source=createReadStream(file);res.on('close',()=>source.destroy());source.on('error',()=>res.destroy());source.pipe(res);
    }catch(error){
      if(res.headersSent)return res.destroy();
      const status=error.status || (error.code==='ENOENT'?404:error instanceof URIError?400:500);
      res.status(status).json({error:status===500?'Service momentanément indisponible.':status===404?'Page introuvable.':error.message});
    }
  });
  server.requestTimeout=30000;server.headersTimeout=15000;server.keepAliveTimeout=5000;server.maxHeadersCount=60;
  return server;
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT || 3000),host=process.env.HOST || '127.0.0.1';
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PORT invalide.');
  if(process.env.VIDEO_STORAGE==='local'){
    const videos=await realpath(process.env.VIDEO_ROOT || '');
    const web=await realpath(resolve(ROOT,'public'));
    const rel=relative(web,videos);
    if(!rel || (!rel.startsWith(`..${sep}`)&&rel!=='..'&&!isAbsolute(rel)))throw new Error('VIDEO_ROOT doit être hors du dossier public.');
  }
  const server=createServer();server.listen(port,host,()=>console.log(`DULCES VICTORIA écoute sur ${host}:${port}`));
  startReconciliation();
  startPaymentEmail();
  function shutdown(){server.close(()=>process.exit(0));setTimeout(()=>{server.closeAllConnections();process.exit(0);},10000).unref();}
  process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
}
