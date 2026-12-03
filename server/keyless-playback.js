import { randomBytes } from 'node:crypto';
import { createLocalStorage } from './local-storage.js';
import { getPlaybackPath, PlaybackAccessError } from './video-access.js';

const MAX_TOKEN_LENGTH = 8192;
const RECHECK_INTERVAL_MS = 10_000;
const PLAYBACK_LIMIT_MS = 15 * 60_000;
const MAX_GRANTS_PER_ACCOUNT = 3;
const INVALID_ACCOUNT = /^(?:INVALID_ID_TOKEN|TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND)(?:\s|$)/;

export function keylessPlaybackEnabled() {
  return process.env.FIREBASE_VIDEO_AUTH_MODE === 'keyless';
}

export function keylessPlaybackConfigured() {
  return process.env.FIRESTORE_ACCESS_MODEL === 'advanced'
    && process.env.VIDEO_STORAGE === 'local'
    && /^[a-z][a-z0-9-]{5,29}$/.test(process.env.FIREBASE_PROJECT_ID || '')
    && Boolean(process.env.FIREBASE_API_KEY);
}

function denied() {
  return new PlaybackAccessError(403, 'Accès vidéo suspendu.');
}

function decodeFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([name, value]) => {
    if ('stringValue' in value) return [name, value.stringValue];
    if ('timestampValue' in value) return [name, { toMillis: () => Date.parse(value.timestampValue) }];
    if ('nullValue' in value) return [name, null];
    // Unknown expiry types fail closed rather than being treated as no expiry.
    return [name, value];
  }));
}

export function createKeylessPlayback({
  projectId, apiKey, verifyIdentity, fetcher = fetch, clock = Date.now, capacity = 256,
}) {
  const grants = new Map();
  const docsURL = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  const accountURL = new URL('https://identitytoolkit.googleapis.com/v1/accounts:lookup');
  accountURL.searchParams.set('key', apiKey);

  async function request(url, options) {
    return fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(4000) });
  }

  async function checkAccount(token, identity) {
    const response = await request(accountURL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
    });
    const body = await response.json();
    if (!response.ok) {
      if (INVALID_ACCOUNT.test(body.error?.message || '')) throw denied();
      throw new Error('Contrôle Firebase Authentication indisponible.');
    }
    // accounts.lookup is authenticated by the end user's ID token.
    // Require the same account as the independently validated JWT.
    const account = body.users?.length === 1 && body.users[0];
    const validSince = typeof account?.validSince === 'string' && /^\d+$/.test(account.validSince) ? Number(account.validSince) : NaN;
    if (!account || account.localId !== identity.uid || account.disabled === true
      || !Number.isSafeInteger(validSince) || validSince < 0 || identity.auth_time < validSince) {
      throw denied();
    }
  }

  async function readDoc(path, token) {
    const url = `${docsURL}/${path.split('/').map(encodeURIComponent).join('/')}`;
    const response = await request(url, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 404) return { exists: false, data: () => undefined };
    if (response.status === 401 || response.status === 403) throw denied();
    if (!response.ok) throw new Error('Lecture Firestore indisponible.');
    const data = decodeFields((await response.json()).fields);
    return { exists: true, data: () => data };
  }

  function lookupPath(token, details, now) {
    const db = {
      doc: (path) => path,
      getAll: (...paths) => Promise.all(paths.map(path => readDoc(path, token))),
    };
    return getPlaybackPath(db, details, now);
  }

  async function begin(token, { courseId, lessonId }) {
    if (typeof token !== 'string' || !token || token.length > MAX_TOKEN_LENGTH) {
      throw new PlaybackAccessError(401, 'Session expirée. Reconnectez-vous.');
    }
    let identity;
    try {
      identity = await verifyIdentity(token);
    } catch {
      throw new PlaybackAccessError(401, 'Session expirée. Reconnectez-vous.');
    }
    const now = clock();
    if (!identity || typeof identity.uid !== 'string' || !identity.uid || identity.uid.length > 128
      || ['.', '..'].includes(identity.uid) || identity.uid.includes('/') || !Number.isSafeInteger(identity.auth_time)
      || !Number.isSafeInteger(identity.exp) || identity.exp * 1000 <= now) throw denied();
    await checkAccount(token, identity);
    const path = await lookupPath(token, { uid: identity.uid, courseId, lessonId }, now);
    return { token, identity, path, now, expiresAt: Math.min(now + PLAYBACK_LIMIT_MS, identity.exp * 1000) };
  }

  function save({ token, identity, path, now, expiresAt }, { courseId, lessonId, session }) {
    const current = clock();
    if (!session || expiresAt <= current) throw denied();
    let accountGrants = 0;
    for (const [key, grant] of grants) {
      if (grant.expiresAt <= current || (grant.identity.uid === identity.uid && grant.session === session)) {
        grants.delete(key);
      } else if (grant.identity.uid === identity.uid) {
        accountGrants += 1;
      }
    }
    if (accountGrants >= MAX_GRANTS_PER_ACCOUNT) throw new PlaybackAccessError(429, 'Trop de sessions vidéo actives pour ce compte.');
    if (grants.size >= capacity) throw new PlaybackAccessError(503, 'Lecteur temporairement saturé.');
    const id = randomBytes(24).toString('hex');
    grants.set(id, { token, identity, path, courseId, lessonId, session, expiresAt, checkedAt: now });
    return id;
  }

  async function authorize(payload) {
    const grant = grants.get(payload.grant);
    const now = clock();
    if (!grant || grant.expiresAt <= now) {
      grants.delete(payload.grant);
      throw denied();
    }
    if (grant.identity.uid !== payload.uid || grant.session !== payload.session
      || grant.path !== payload.path || grant.courseId !== payload.courseId || grant.lessonId !== payload.lessonId) {
      throw denied();
    }
    if (now - grant.checkedAt < RECHECK_INTERVAL_MS) return;
    // Share a single recheck for simultaneous segment requests.
    grant.pending ||= (async () => {
      try {
        await checkAccount(grant.token, grant.identity);
        const path = await lookupPath(grant.token, payload, now);
        if (path !== grant.path || clock() >= grant.expiresAt) throw denied();
        grant.checkedAt = now;
      } catch (error) {
        grants.delete(payload.grant);
        throw error;
      } finally {
        grant.pending = null;
      }
    })();
    await grant.pending;
  }

  return { begin, save, authorize };
}

let verifier;
let playback;
export function getKeylessPlayback() {
  if (!keylessPlaybackConfigured()) throw new Error('Configuration de lecture Firebase incomplète.');
  const projectId = process.env.FIREBASE_PROJECT_ID;
  playback ||= createKeylessPlayback({
    projectId,
    apiKey: process.env.FIREBASE_API_KEY,
    async verifyIdentity(token) {
      // Public signing certificates suffice when checkRevoked is false.
      verifier ||= (async () => {
        const [{ initializeApp }, { getAuth }] = await Promise.all([
          import('firebase-admin/app'), import('firebase-admin/auth'),
        ]);
        return getAuth(initializeApp({ projectId }, 'dv-keyless-verifier'));
      })();
      return (await verifier).verifyIdToken(token);
    },
  });
  return playback;
}

export function getKeylessStorage() {
  if (!keylessPlaybackConfigured()) throw new Error('Configuration de stockage Firebase incomplète.');
  return createLocalStorage();
}
