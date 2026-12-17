import { headers } from 'next/headers';
import { countOwned } from '@/lib/db.ts';
import { myId } from '@/lib/me.ts';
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
  const me = await myId();
  const hasMine = me ? (await countOwned(me)) > 0 : false;
  const q = new URLSearchParams({ ...(school ? { school } : {}), cat: cats.join(','), lead: String(lead), ...(hasMine ? { me: me! } : {}) });
  const feed = `${proto}://${host}/api/calendar?${q}`;
  const webcal = feed.replace(/^https?:/, 'webcal:');

  return (
    <>
      <div className="cover">
        <div className="inner page-head">
          <h1>알림 받기</h1>
          <p>쓰던 캘린더 앱에 구독해 두면, 공고가 열리기 {lead}일 전과 마감 3일 전에 휴대폰으로 알려 드려요.</p>
        </div>
      </div>
      <div className="inner">
        <ol className="steps">
          <li>
            <div>
              <h2>받을 공고 고르기</h2>
              <p className="sub">{school ? `${schoolName(school)} 공지와 외부 공고를 함께 받아요.` : '지금은 외부 공고만 받아요. 학교를 고르면 학교 공지도 함께 와요.'}
                {hasMine && ' 내가 연결한 게시판의 공고도 들어 있어요.'}</p>
              <form className="grid" method="get">
                <div className="checks" role="group" aria-label="받을 종류">
                  {(Object.keys(CATEGORIES) as Category[]).map((c) => (
                    <label key={c}>
                      <input id={`cat-${c}`} type="checkbox" name="cat" value={c} defaultChecked={cats.includes(c)} />
                      <i className={`c-${c}`} style={{ width: 12, height: 12, borderRadius: 3, display: 'inline-block' }} />
                      {CATEGORIES[c]}
                    </label>
                  ))}
                </div>
                <label style={{ maxWidth: 260 }}>
                  공고가 열리기 며칠 전에 알릴까요
                  <input id="lead" type="number" name="lead" min={1} max={60} defaultValue={lead} />
                </label>
                <div><button className="line">구독 주소 다시 만들기</button></div>
              </form>
            </div>
          </li>
          <li>
            <div>
              <h2>캘린더에 추가하기</h2>
              <p className="sub">새 예상 일정이 생기면 캘린더에 저절로 들어가요.</p>
              <div className="feed">
                <code>{feed}</code>
                <div className="row-actions">
                  <a className="btn" href={webcal}>캘린더 앱으로 구독</a>
                  <a className="btn line" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noreferrer">구글 캘린더에 추가</a>
                  <a className="btn line" href={feed}>.ics 파일 받기</a>
                </div>
                {hasMine && <p className="hint">이 주소로 내가 연결한 게시판의 일정도 받아요. 다른 사람에게는 보내지 마세요.</p>}
                <p className="hint">구글 캘린더는 PC에서 다른 캘린더 추가 → URL로 추가에 위 주소를 붙여 넣어도 돼요. 사이트가 인터넷에 공개되어 있어야 캘린더 앱이 이 주소를 읽을 수 있어요.</p>
              </div>
            </div>
          </li>
        </ol>
      </div>
    </>
  );
}
