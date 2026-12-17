import { revalidateTag } from 'next/cache';
import { POSTINGS_TAG } from '@/lib/view.ts';
import { collectAll } from '@/lib/collect.ts';
import { ensureDefaults } from '@/lib/setup.ts';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Called by Vercel Cron (GET, "Authorization: Bearer $CRON_SECRET") or any
// scheduler that sends the same header.
async function run(req: Request) {
  const secret = process.env.CRON_SECRET || process.env.COLLECT_TOKEN;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`)
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  await ensureDefaults();
  const results = await collectAll({ scheduled: true, budgetMs: 50_000 });
  revalidateTag(POSTINGS_TAG);
  return Response.json({ results });
}
export const GET = run;
export const POST = run;
