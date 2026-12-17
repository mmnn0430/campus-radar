import { collectAll } from '@/lib/collect.ts';
import { ensureDefaults } from '@/lib/setup.ts';

export const dynamic = 'force-dynamic';

// For a scheduler (cron, GitHub Actions): POST with "Authorization: Bearer $COLLECT_TOKEN".
export async function POST(req: Request) {
  const token = process.env.COLLECT_TOKEN;
  if (!token || req.headers.get('authorization') !== `Bearer ${token}`)
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  ensureDefaults();
  return Response.json({ results: await collectAll({ scheduled: true }) });
}
