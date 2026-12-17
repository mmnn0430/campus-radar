import { buildIcs } from '@/lib/ics.ts';
import { SCHOOLS } from '@/lib/schools.ts';
import { dashboard, parseCats } from '@/lib/view.ts';

export const dynamic = 'force-dynamic';

// /api/calendar?school=knu&cat=contest,scholarship&lead=14
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const school = SCHOOLS.some((s) => s.id === q.get('school')) ? q.get('school') : null;
  const lead = Math.min(Math.max(Number(q.get('lead')) || 14, 1), 60);
  const d = await dashboard(school, parseCats(q.get('cat') ?? undefined));
  return new Response(buildIcs(d.forecasts, d.open, lead), {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'inline; filename="campus-radar.ics"',
      'cache-control': 'public, max-age=3600',
    },
  });
}
