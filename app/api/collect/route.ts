import { createHash, timingSafeEqual } from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { POSTINGS_TAG } from '@/lib/view.ts';
import { collectAll } from '@/lib/collect.ts';
import { ensureDefaults } from '@/lib/setup.ts';
import { expectedHere, verifyGithubToken } from '@/lib/ghoidc.ts';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const digest = (s: string) => createHash('sha256').update(s).digest();

/**
 * Who may start a collection: Vercel Cron and any scheduler that sends
 * "Authorization: Bearer $CRON_SECRET", or this repository's own GitHub
 * Actions job with a GitHub-signed token (no secret to copy; see lib/ghoidc.ts).
 * Returns null when allowed, otherwise why not.
 */
async function refused(req: Request): Promise<string | null> {
  const header = req.headers.get('authorization') ?? '';
  const secret = process.env.CRON_SECRET || process.env.COLLECT_TOKEN;
  if (secret && timingSafeEqual(digest(header), digest(`Bearer ${secret}`))) return null;
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (token.split('.').length !== 3) return 'missing or wrong secret';
  const expect = expectedHere();
  if (!expect) return 'GitHub tokens are not accepted on this deployment';
  try {
    const checked = await verifyGithubToken(token, expect);
    return checked.ok ? null : checked.reason;
  } catch (e) {
    return (e as Error).message;
  }
}

async function run(req: Request) {
  const why = await refused(req);
  if (why) return Response.json({ error: 'unauthorized', reason: why }, { status: 401 });
  await ensureDefaults();
  const results = await collectAll({ scheduled: true, budgetMs: 50_000 });
  revalidateTag(POSTINGS_TAG);
  return Response.json({ results });
}
export const GET = run;
export const POST = run;
