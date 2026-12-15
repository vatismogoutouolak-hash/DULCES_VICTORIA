export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Méthode non autorisée' });
  const config = {
    apiKey: process.env.FIREBASE_API_KEY || '',
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || '',
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
    appId: process.env.FIREBASE_APP_ID || ''
  };
  const configured = Object.values(config).every(Boolean);
  const test = process.env.DV_CHANTILLY_TEST === 'true' && process.env.GLIIZ_AUTO === 'true';
  res.status(200).json({ ...(test ? {chantillyTest:true} : {}), configured, config: configured ? config : null });
}
