import assert from 'node:assert/strict';
import { createKeylessPlayback } from '../server/keyless-playback.js';
import { bindPlaybackSession, signPlayback, verifyPlayback, validPlaybackSession } from '../server/video-access.js';
import video from '../api/video.js';

process.env.FIRESTORE_ACCESS_MODEL = 'advanced';
process.env.VIDEO_STORAGE = 'local';
process.env.VIDEO_TOKEN_SECRET = 'unit-secret-that-is-at-least-32-characters';

const now = 1_800_000_000_000;
let clock = now;
const TOKEN = 'firebase-id-token-test';
const uid = 'test-user';
const courseId = 'chantilly';
const lessonId = 'intro';
const email = 'test@example.com';
const identity = { uid, email, auth_time: now / 1_000 - 10, exp: now / 1_000 + 120 };
const enrollmentPath = `enrollments/${uid}_${courseId}`;
const lessonPath = `courses/${courseId}/lessons/${lessonId}`;
const accounts = [{ localId: uid, validSince: String(identity.auth_time) }];
const documents = new Map([
  [`users/${uid}`, { status: { stringValue: 'active' } }],
  [enrollmentPath, { userId: { stringValue: uid }, courseId: { stringValue: courseId }, status: { stringValue: 'active' } }],
  [`courses/${courseId}`, { status: { stringValue: 'published' } }],
  [lessonPath, { videoAssetId: { stringValue: 'intro-asset' } }],
]);
let accountFailure;
let firestoreDenied;
let accountCalls = 0;
let firestoreCalls = 0;
const playback = createKeylessPlayback({
  projectId: 'dulces-victoria-7cf8f',
  apiKey: 'public-test-key',
  clock: () => clock,
  capacity: 3,
  verifyIdentity: async token => {
    assert.equal(token, TOKEN);
    return identity;
  },
  fetcher: async (target, options) => {
    const url = new URL(target);
    assert.equal(url.protocol, 'https:');
    assert.ok(!url.href.includes(TOKEN));
    assert.equal(options.redirect, 'error');
    if (url.hostname === 'identitytoolkit.googleapis.com') {
      accountCalls += 1;
      assert.equal(url.pathname, '/v1/accounts:lookup');
      assert.deepEqual(JSON.parse(options.body), { idToken: TOKEN });
      return accountFailure
        ? Response.json({ error: { message: accountFailure } }, { status: 400 })
        : Response.json({ users: accounts });
    }
    firestoreCalls += 1;
    assert.equal(url.hostname, 'firestore.googleapis.com');
    assert.equal(options.headers.Authorization, `Bearer ${TOKEN}`);
    const path = url.pathname.split('/documents/')[1];
    if (path === firestoreDenied) return Response.json({ error: {} }, { status: 403 });
    if (!documents.has(path)) return Response.json({ error: {} }, { status: 404 });
    return Response.json({ fields: documents.get(path) });
  },
});
const details = { courseId, lessonId };
const request = { headers: {} };
let cookie;
const session = bindPlaybackSession(request, { setHeader: (_, value) => { cookie = value.split(';')[0]; } });
async function issue(currentSession = session) {
  const initial = await playback.begin(TOKEN, details);
  const grant = playback.save(initial, { ...details, session: currentSession });
  const payload = { uid, ...details, grant, session: currentSession, path: initial.path, iat: Date.now(), exp: Date.now() + 60000 };
  const signed = signPlayback(payload);
  assert.ok(!JSON.stringify(verifyPlayback(signed)).includes(TOKEN));
  assert.equal(initial.expiresAt, identity.exp * 1000);
  return payload;
}

let payload = await issue();
assert.equal(payload.path, 'courses/chantilly/intro-asset/index.m3u8');
assert.equal(validPlaybackSession({ headers: { cookie } }, payload), true);
assert.equal(validPlaybackSession({ headers: {} }, payload), false);
assert.equal(accountCalls, 1);
assert.equal(firestoreCalls, 5);
await playback.authorize(payload);
assert.equal(accountCalls, 1);
await assert.rejects(playback.authorize({ ...payload, grant: 'invalid' }), { status: 403 });
await assert.rejects(playback.authorize({ ...payload, session: 'other' }), { status: 403 });
clock += 10_000;
await Promise.all([playback.authorize(payload), playback.authorize(payload)]);
assert.equal(accountCalls, 2);
assert.equal(firestoreCalls, 10);

documents.get(enrollmentPath).status.stringValue = 'revoked';
clock += 10_000;
await assert.rejects(playback.authorize(payload), { status: 403 });
await assert.rejects(issue(), { status: 403 });
documents.get(enrollmentPath).status.stringValue = 'active';
documents.get(enrollmentPath).expiresAt = { stringValue: 'bad-format' };
await assert.rejects(issue(), { status: 403 });
delete documents.get(enrollmentPath).expiresAt;

payload = await issue();
firestoreDenied = lessonPath;
clock += 10_000;
await assert.rejects(playback.authorize(payload), { status: 403 });
firestoreDenied = null;
await assert.rejects(playback.authorize(payload), { status: 403 });

payload = await issue();
documents.get(lessonPath).videoAssetId.stringValue = 'changed';
clock += 10_000;
await assert.rejects(playback.authorize(payload), { status: 403 });

for (const failure of ['INVALID_ID_TOKEN', 'TOKEN_EXPIRED', 'USER_DISABLED', 'USER_NOT_FOUND']) {
  accountFailure = failure;
  await assert.rejects(issue(), { status: 403 });
}
accountFailure = 'API_KEY_INVALID';
await assert.rejects(issue(), /Firebase Authentication indisponible/);
accountFailure = undefined;
accounts[0].validSince = String(identity.auth_time + 1);
await assert.rejects(issue(), { status: 403 });
delete accounts[0].validSince;
await assert.rejects(issue(), { status: 403 });
accounts[0].validSince = String(identity.auth_time);
accounts[0].localId = 'different-user';
await assert.rejects(issue(), { status: 403 });
accounts[0].localId = uid;
accounts[0].disabled = true;
await assert.rejects(issue(), { status: 403 });
accounts[0].disabled = false;

payload = await issue();
const replacement = await issue();
await assert.rejects(playback.authorize(payload), { status: 403 });
await playback.authorize(replacement);
await issue('additional-session-one');
await issue('additional-session-two');
await assert.rejects(issue('overflow-session'), { status: 429 });
clock = identity.exp * 1000;
await assert.rejects(playback.authorize(replacement), { status: 403 });
await assert.rejects(issue(), { status: 403 });

process.env.FIREBASE_VIDEO_AUTH_MODE = 'keyless';
process.env.FIREBASE_PROJECT_ID = 'dulces-victoria-7cf8f';
process.env.FIREBASE_API_KEY = 'public-test-key';
const result = { setHeader() {}, status(code) { this.statusCode = code; return this; }, json() {} };
await video({ method: 'POST', headers: {} }, result);
assert.equal(result.statusCode, 401);
process.env.VIDEO_STORAGE = 'firebase';
await video({ method: 'POST', headers: {} }, result);
assert.equal(result.statusCode, 503);

console.log('PASS: keyless playback uses caller credentials, bounds grants, checks expiry, rejects copied sessions and revalidates access and revocation.');
