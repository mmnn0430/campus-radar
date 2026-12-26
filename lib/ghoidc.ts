import { createPublicKey, verify, type JsonWebKey } from 'node:crypto';

/**
 * Lets the hourly GitHub Actions job call /api/collect without a shared
 * secret. GitHub signs a short-lived token (OpenID Connect) that names the
 * repository and branch the job runs from; the site checks the signature with
 * GitHub's public keys and accepts only its own repository and branch.
 */
export const GITHUB_ISSUER = 'https://token.actions.githubusercontent.com';
export const COLLECT_AUDIENCE = 'campus-radar-collect';

export type Jwk = JsonWebKey & { kid?: string };
export type KeyLookup = (kid: string) => Promise<Jwk | undefined>;
export type Expect = { audience: string; repositoryId: string; ref: string };
export type Checked = { ok: true; claims: Record<string, unknown> } | { ok: false; reason: string };

const SKEW_S = 60;
let cache: { at: number; keys: Jwk[] } | null = null;

/** GitHub's signing keys, kept for an hour; an unknown key id refetches at most once a minute. */
export const githubKeys: KeyLookup = async (kid) => {
  const age = cache ? Date.now() - cache.at : Infinity;
  const known = cache?.keys.some((k) => k.kid === kid);
  if (age > 3600_000 || (!known && age > 60_000)) {
    const res = await fetch(`${GITHUB_ISSUER}/.well-known/jwks`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`GitHub 공개 키를 받지 못했습니다 (${res.status})`);
    cache = { at: Date.now(), keys: ((await res.json()) as { keys: Jwk[] }).keys };
  }
  return cache?.keys.find((k) => k.kid === kid);
};

function part(s: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

export async function verifyGithubToken(
  token: string,
  expect: Expect,
  keys: KeyLookup = githubKeys,
  nowMs = Date.now(),
): Promise<Checked> {
  const bits = token.split('.');
  if (bits.length !== 3) return { ok: false, reason: 'not a token' };
  const [h, p, s] = bits;
  const header = part(h);
  const claims = part(p);
  if (!header || !claims) return { ok: false, reason: 'not a token' };
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return { ok: false, reason: 'unsupported key' };
  const jwk = await keys(header.kid);
  if (!jwk || jwk.kty !== 'RSA') return { ok: false, reason: 'unknown key' };
  let good = false;
  try {
    good = verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'));
  } catch {
    good = false;
  }
  if (!good) return { ok: false, reason: 'bad signature' };

  const now = nowMs / 1000;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.iss !== GITHUB_ISSUER) return { ok: false, reason: 'wrong issuer' };
  if (!aud.includes(expect.audience)) return { ok: false, reason: 'wrong audience' };
  if (typeof claims.exp !== 'number' || claims.exp + SKEW_S < now) return { ok: false, reason: 'expired' };
  if (typeof claims.nbf === 'number' && claims.nbf - SKEW_S > now) return { ok: false, reason: 'not yet valid' };
  if (String(claims.repository_id) !== expect.repositoryId) return { ok: false, reason: 'wrong repository' };
  if (claims.ref !== expect.ref) return { ok: false, reason: 'wrong branch' };
  return { ok: true, claims };
}

/**
 * What this deployment accepts: the repository and branch Vercel built it
 * from (production is built from main, a preview from its own branch).
 * Elsewhere, set COLLECT_GITHUB_REPO_ID and COLLECT_GITHUB_BRANCH.
 */
export function expectedHere(env: Record<string, string | undefined> = process.env): Expect | null {
  if (env.VERCEL_GIT_PROVIDER && env.VERCEL_GIT_PROVIDER !== 'github') return null;
  const repositoryId = env.COLLECT_GITHUB_REPO_ID || env.VERCEL_GIT_REPO_ID;
  const branch = env.COLLECT_GITHUB_BRANCH || env.VERCEL_GIT_COMMIT_REF;
  if (!repositoryId || !branch) return null;
  return { audience: COLLECT_AUDIENCE, repositoryId, ref: `refs/heads/${branch}` };
}
