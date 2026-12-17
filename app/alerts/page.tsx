import { headers } from 'next/headers';
import { schoolName } from '@/lib/schools.ts';
import { CATEGORIES, type Category } from '@/lib/text.ts';
import { currentSchool, parseCats } from '@/lib/view.ts';

export const dynamic = 'force-dynamic';

export default async function AlertsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const school = await currentSchool();
  const cats = parseCats(sp.cat);
  const lead = Math.min(Math.max(Number(sp.lead) || 14, 1), 60);
  const h = await headers();
  const host = h.get('x-forwarded-host') || h.get('host') || 'localhost:3000';
  const proto = h.get('x-forwarded-proto') || (host.startsWith('localhost') ? 'http' : 'https');
  const q = new URLSearchParams({ ...(school ? { school } : {}), cat: cats.join(','), lead: String(lead) });
  const feed = `${proto}://${host}/api/calendar?${q}`;
  const webcal = feed.replace(/^https?:/, 'webcal:');

  return (
    <>
      <h1>알림 받기</h1>
      <p className="lead">
        휴대폰 캘린더(구글·애플·삼성)에 구독하면 예상 공고 시기 {lead}일 전과 마감 3일 전에 알림이 와요. 새 예측이 생기면 캘린더에 자동으로 추가돼요.
      </p>

      <form className="panel stack" method="get">
        <div className="small muted">{school ? `${schoolName(school)} 공지 + 외부 공고` : '외부 공고만 (학교를 고르면 학교 공지도 포함)'}</div>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="small muted" style={{ fontWeight: 600 }}>받을 종류</legend>
          <div className="filters">
            {(Object.keys(CATEGORIES) as Category[]).map((c) => (
              <label key={c} className="chip" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" name="cat" value={c} defaultChecked={cats.includes(c)} /> {CATEGORIES[c]}
              </label>
            ))}
          </div>
        </fieldset>
        <label style={{ maxWidth: 240 }}>
          예상 시기 며칠 전에 알릴까요?
          <input type="number" name="lead" min={1} max={60} defaultValue={lead} />
        </label>
        <div><button className="ghost">주소 다시 만들기</button></div>
      </form>

      <h2>구독 주소</h2>
      <div className="panel stack">
        <code>{feed}</code>
        <div className="actions">
          <a className="btn" href={webcal}>캘린더 앱에서 구독</a>
          <a className="btn ghost" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noreferrer">
            구글 캘린더에 추가
          </a>
          <a className="btn ghost" href={feed}>.ics 파일 받기</a>
        </div>
        <p className="small muted">
          구글 캘린더는 PC에서 "다른 캘린더 → URL로 추가"에 위 주소를 붙여 넣어도 돼요. 이 주소는 사이트가 인터넷에 공개되어 있어야 캘린더 앱이 읽을 수 있어요.
        </p>
      </div>
    </>
  );
}
