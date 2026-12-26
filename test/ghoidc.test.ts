import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { COLLECT_AUDIENCE, expectedHere, GITHUB_ISSUER, verifyGithubToken, type Jwk } from '../lib/ghoidc.ts';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk: Jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
const keys = async (kid: string) => (kid === 'k1' ? jwk : undefined);

const NOW = Date.parse('2026-12-26T13:00:00Z');
const expect = { audience: COLLECT_AUDIENCE, repositoryId: '1499489729', ref: 'refs/heads/main' };
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

function token(claims: Record<string, unknown> = {}, { kid = 'k1', alg = 'RS256', key = privateKey } = {}) {
  const head = b64({ alg, kid, typ: 'JWT' });
  const body = b64({
    iss: GITHUB_ISSUER,
    aud: COLLECT_AUDIENCE,
    repository: 'mmnn0430/campus-radar',
    repository_id: '1499489729',
    ref: 'refs/heads/main',
    event_name: 'schedule',
    nbf: NOW / 1000 - 10,
    iat: NOW / 1000 - 10,
    exp: NOW / 1000 + 300,
    ...claims,
  });
  return `${head}.${body}.${sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url')}`;
}

const check = (t: string) => verifyGithubToken(t, expect, keys, NOW);

test('a token GitHub signed for this repository and branch is accepted', async () => {
  const r = await check(token());
  assert.equal(r.ok, true);
});

test('a token from another repository, branch or audience is refused', async () => {
  assert.deepEqual(await check(token({ repository_id: '42', repository: 'someone/campus-radar' })), { ok: false, reason: 'wrong repository' });
  assert.deepEqual(await check(token({ ref: 'refs/heads/feature' })), { ok: false, reason: 'wrong branch' });
  assert.deepEqual(await check(token({ aud: 'sts.amazonaws.com' })), { ok: false, reason: 'wrong audience' });
  assert.deepEqual(await check(token({ iss: 'https://example.com' })), { ok: false, reason: 'wrong issuer' });
});

test('an expired, forged or unsigned token is refused', async () => {
  assert.deepEqual(await check(token({ exp: NOW / 1000 - 120 })), { ok: false, reason: 'expired' });
  assert.deepEqual(await check(token({}, { key: other.privateKey })), { ok: false, reason: 'bad signature' });
  assert.deepEqual(await check(token({}, { kid: 'nope' })), { ok: false, reason: 'unknown key' });
  assert.deepEqual(await check(token({}, { alg: 'none' })), { ok: false, reason: 'unsupported key' });
  // Changing the claims after signing breaks the signature.
  const [h, , s] = token().split('.');
  assert.deepEqual(await check(`${h}.${b64({ iss: GITHUB_ISSUER, aud: COLLECT_AUDIENCE, repository_id: '1499489729', ref: 'refs/heads/main', exp: NOW / 1000 + 300 })}.${s}`), { ok: false, reason: 'bad signature' });
  assert.deepEqual(await check('not-a-token'), { ok: false, reason: 'not a token' });
});

test('a deployment accepts the repository and branch it was built from', () => {
  assert.deepEqual(expectedHere({ VERCEL_GIT_PROVIDER: 'github', VERCEL_GIT_REPO_ID: '1499489729', VERCEL_GIT_COMMIT_REF: 'main' }), expect);
  assert.equal(expectedHere({ VERCEL_GIT_PROVIDER: 'github', VERCEL_GIT_COMMIT_REF: 'preview' })?.ref ?? null, null);
  assert.equal(expectedHere({ VERCEL_GIT_PROVIDER: 'gitlab', VERCEL_GIT_REPO_ID: '1', VERCEL_GIT_COMMIT_REF: 'main' }), null);
  assert.equal(expectedHere({}), null);
});
