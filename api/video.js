import {createHmac} from 'node:crypto';
import {getServices,signPlayback,bindPlaybackSession,getPlaybackPath,PlaybackAccessError} from '../server/video-access.js';
import { getKeylessPlayback, getKeylessStorage, keylessPlaybackConfigured, keylessPlaybackEnabled } from '../server/keyless-playback.js';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='POST') return res.status(405).json({error:'Méthode non autorisée'});
  const keyless = keylessPlaybackEnabled();
  const configured = keyless ? keylessPlaybackConfigured() : process.env.FIREBASE_PRIVATE_KEY && process.env.FIREBASE_CLIENT_EMAIL;
  if(!configured || !process.env.VIDEO_TOKEN_SECRET || process.env.VIDEO_TOKEN_SECRET.length < 32) return res.status(503).json({error:'La diffusion vidéo sera disponible après activation de l’espace formation.'});
  const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if(!token) return res.status(401).json({error:'Connexion requise.'});
  const {courseId,lessonId}=req.body || {};
  const advanced=process.env.FIRESTORE_ACCESS_MODEL==='advanced';
  const validLesson=advanced?/^[A-Za-z0-9_-]{1,128}$/:/^[a-z0-9-]{1,80}$/;
  if(!['chantilly','creme-au-beurre','gateaux-en-pot','buches-et-biscuits'].includes(courseId) || typeof lessonId!=='string' || !validLesson.test(lessonId)) return res.status(400).json({error:'Leçon invalide.'});
  try {
    let identity, path, storage, keylessGrant;
    if (keyless) {
      keylessGrant = await getKeylessPlayback().begin(token, { courseId, lessonId });
      ({ identity, path } = keylessGrant);
      storage = getKeylessStorage();
    } else {
      const services = await getServices();
      try {identity=await services.auth.verifyIdToken(token,true);} catch {return res.status(401).json({error:'Session expirée. Reconnectez-vous.'});}
      path = await getPlaybackPath(services.db, { uid:identity.uid, courseId, lessonId, legacyAdmin:identity.admin===true });
      storage = services.storage;
    }
    if(advanced) {
      try {await storage.bucket().file(path).getMetadata();}
      catch {return res.status(404).json({error:'Vidéo indisponible.'});}
    }
    const iat = Date.now();
    const expiresAt = keylessGrant?.expiresAt ?? iat + 15 * 60 * 1000;
    const session = bindPlaybackSession(req, res);
    const grant = keylessGrant ? getKeylessPlayback().save(keylessGrant, { courseId, lessonId, session }) : undefined;
    const playback = signPlayback({ uid: identity.uid, courseId, lessonId, path, iat, exp: expiresAt, session, grant });
    const asset=path.slice(path.lastIndexOf('/')+1);
    const studentCode = createHmac('sha256',process.env.VIDEO_TOKEN_SECRET).update(identity.uid).digest('hex').slice(0,10).toUpperCase();
    return res.status(200).json({url:`/api/stream?token=${encodeURIComponent(playback)}&asset=${encodeURIComponent(asset)}`,type:/\.m3u8$/i.test(path)?'hls':'mp4',expiresAt,watermark:`DV · ${studentCode}`});
  } catch(error) {
    if(error instanceof PlaybackAccessError) return res.status(error.status).json({error:error.message});
    return res.status(503).json({error:'La vidéo est momentanément indisponible. Réessayez dans quelques instants.'});
  }
}
