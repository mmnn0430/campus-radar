import Link from 'next/link';
import { myId } from '@/lib/me.ts';
import { schoolName } from '@/lib/schools.ts';
import { CATEGORIES, type Category } from '@/lib/text.ts';
import { currentSchool, dashboard, parseCats } from '@/lib/view.ts';
import { Flash, OpenTable, PrepRow, Ribbon } from './ui.tsx';

export const dynamic = 'force-dynamic';

const OPEN_SHOWN = 15;

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const school = await currentSchool();
  const cats = parseCats(sp.cat);
  const one = sp.cat && cats.length === 1 ? cats[0] : null;
  const q = (sp.q ?? '').trim().slice(0, 40);
  const d = await dashboard(school, cats, { owner: await myId(), q });
  const later = d.forecasts.filter((f) => !d.prepareNow.includes(f)).slice(0, 10);
  const allOpen = sp.open === 'all';
  const params = (extra: Record<string, string>) => {
    const u = new URLSearchParams({ ...(one ? { cat: one } : {}), ...(q ? { q } : {}), ...extra });
    const s = u.toString();
    return s ? `/?${s}` : '/';
  };
  const back = params(allOpen ? { open: 'all' } : {});

  return (
    <>
      <div className="cover">
        <div className="inner hero">
          <h1>다음 기회가 열리기 전에</h1>
          <p>지난 몇 년의 공고가 올라온 날짜를 모아, 공모전·장학금·교환학생 모집이 다시 열릴 때를 미리 알려 드려요.</p>
          <div className="school">
            {school ? schoolName(school) : '학교를 아직 고르지 않았어요'}
            <Link href="/school">{school ? '바꾸기' : '학교 고르기'}</Link>
          </div>
          <Ribbon forecasts={d.forecasts} open={d.open} today={d.today} />
        </div>
      </div>

      <div className="inner">
        <Flash sp={sp} />
        <div className="toolbar">
          <nav className="filters" aria-label="종류">
            <Link href={q ? `/?q=${encodeURIComponent(q)}` : '/'} aria-current={!one}>전체</Link>
            {(Object.keys(CATEGORIES) as Category[]).map((c) => (
              <Link key={c} href={`/?cat=${c}${q ? `&q=${encodeURIComponent(q)}` : ''}`} aria-current={one === c}>
                <i className={`c-${c}`} />
                {CATEGORIES[c]}
              </Link>
            ))}
          </nav>
          <form className="search" role="search" action="/">
            {one && <input type="hidden" name="cat" value={one} />}
            <label className="sr" htmlFor="q">공고 찾기</label>
            <input id="q" name="q" type="search" defaultValue={q} placeholder="공고 이름이나 주최로 찾기" />
            <button className="line">찾기</button>
          </form>
        </div>
        {q && (
          <p className="searching">
            &lsquo;{q}&rsquo; 검색 결과예요. <Link href={one ? `/?cat=${one}` : '/'}>검색 지우기</Link>
          </p>
        )}

        <section className="block">
          <h2>지금 준비할 것</h2>
          <p className="sub">한 달 안에 준비를 시작해야 하는 공고예요. 장학금은 3주, 공모전은 4주, 교환학생은 8주 전처럼 종류마다 준비 기간을 다르게 잡았어요.</p>
          {d.prepareNow.length ? (
            <ol className="prep">{d.prepareNow.map((f) => <PrepRow key={f.seriesKey + f.schoolId} f={f} today={d.today} back={back} />)}</ol>
          ) : (
            <p className="blank">당장 준비할 예상 공고는 없어요. 아래에서 그다음 일정을 확인하세요.</p>
          )}
        </section>

        <section className="block" id="open">
          <h2>지금 접수 중</h2>
          <p className="sub">
            마감이 가까운 순서예요.
            {d.counts.hidden > 0 && (
              <> 광고나 학교 행정 공지처럼 필요 없어 보이는 공고 {d.counts.hidden}개는 숨겼어요. <Link href="/hidden">숨긴 공고 보기</Link></>
            )}
          </p>
          {d.open.length ? (
            <>
              <OpenTable items={allOpen ? d.open : d.open.slice(0, OPEN_SHOWN)} today={d.today} back={back} />
              {!allOpen && d.open.length > OPEN_SHOWN && (
                <p className="more"><Link href={params({ open: 'all' }) + '#open'} scroll={false}>접수 중인 공고 {d.open.length}건 전부 보기</Link></p>
              )}
            </>
          ) : (
            <p className="blank">
              {q ? '찾는 공고가 접수 중 목록에 없어요.' : <>마감일을 아는 접수 중 공고가 없어요. <Link href="/sources">외부 공고</Link>에서 게시판을 확인해 보세요.</>}
            </p>
          )}
        </section>

        <section className="block">
          <h2>그다음 예상 공고</h2>
          <p className="sub">모집·신청 공고 가운데 2년 이상 같은 시기에 올라온 것만 예상해요. 결과 발표나 회의록처럼 준비할 필요가 없는 공고는 빼요. 공고 {d.counts.postings}건 중 {one ? `${CATEGORIES[one]} ` : ''}반복 모집 {d.counts.series}개를 찾았어요.</p>
          {later.length ? (
            <ol className="prep">{later.map((f) => <PrepRow key={f.seriesKey + f.schoolId} f={f} today={d.today} back={back} />)}</ol>
          ) : (
            <p className="blank">
              {q ? '찾는 공고의 예상 일정이 없어요.' : <>예상할 수 있는 반복 모집이 아직 없어요. 같은 공고가 2년 이상 기록돼야 예상할 수 있어요. 게시판별로 몇 년 치를 읽었는지는 <Link href="/sources">외부 공고</Link>와 <Link href="/school">우리 학교</Link>에서 확인할 수 있어요.</>}
            </p>
          )}
        </section>
      </div>
    </>
  );
}
