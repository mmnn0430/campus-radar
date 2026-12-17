import Link from 'next/link';
import { schoolName } from '@/lib/schools.ts';
import { CATEGORIES, type Category } from '@/lib/text.ts';
import { currentSchool, dashboard, parseCats } from '@/lib/view.ts';
import { ForecastCard, md, PostingRow, Tag } from './ui.tsx';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const school = await currentSchool();
  const cats = parseCats(sp.cat);
  const one = sp.cat && cats.length === 1 ? cats[0] : null;
  const d = dashboard(school, cats);
  const upcoming = d.forecasts.filter((f) => !d.prepareNow.includes(f)).slice(0, 12);

  return (
    <>
      <h1>남들보다 먼저 준비하세요</h1>
      <p className="lead">
        {school ? <b>{schoolName(school)}</b> : '학교를 아직 고르지 않았어요'} · 지난 공고 기록으로 다음 공모전·대외활동·장학금·교환학생 모집 시기를 예상합니다.
        {!school && (
          <>
            {' '}
            <Link href="/school">우리 학교 연결하기 →</Link>
          </>
        )}
      </p>

      <nav className="filters" aria-label="분류">
        <Link className="chip" href="/" aria-current={!one}>
          전체
        </Link>
        {(Object.keys(CATEGORIES) as Category[]).map((c) => (
          <Link key={c} className="chip" href={`/?cat=${c}`} aria-current={one === c}>
            {CATEGORIES[c]}
          </Link>
        ))}
      </nav>

      <div className="stats">
        <div className="stat"><b>{d.prepareNow.length}</b>지금 준비할 예상 공고</div>
        <div className="stat"><b>{d.open.length}</b>접수 중인 공고</div>
        <div className="stat"><b>{d.counts.series}</b>반복 패턴 발견</div>
        <div className="stat"><b>{d.counts.postings}</b>모은 공고</div>
      </div>

      {d.counts.postings === 0 && (
        <p className="empty">
          아직 모은 공고가 없어요. <Link href="/school">학교 게시판을 연결</Link>하거나{' '}
          <Link href="/sources">외부 공고 수집</Link>을 실행해 주세요.
        </p>
      )}

      <h2>지금 준비를 시작할 예상 공고</h2>
      {d.prepareNow.length ? (
        <div className="grid">
          {d.prepareNow.map((f) => <ForecastCard key={f.seriesKey + f.schoolId} f={f} today={d.today} />)}
        </div>
      ) : (
        <p className="empty">앞으로 한 달 반 안에 열릴 것으로 예상되는 공고가 없어요.</p>
      )}

      {upcoming.length > 0 && (
        <>
          <h2>그다음 예상 공고</h2>
          <div className="grid">
            {upcoming.map((f) => <ForecastCard key={f.seriesKey + f.schoolId} f={f} today={d.today} />)}
          </div>
        </>
      )}

      <h2>지금 접수 중 (마감 임박 순)</h2>
      {d.open.length ? (
        <div className="grid">
          {d.open.slice(0, 12).map((p) => <PostingRow key={p.id} p={p} today={d.today} />)}
        </div>
      ) : (
        <p className="empty">마감일을 아는 접수 중 공고가 없어요.</p>
      )}

      <h2>1년 일정표</h2>
      {d.months.length ? (
        <div className="timeline">
          {d.months.map(({ month, items }) => (
            <section className="month" key={month}>
              <h3>{Number(month.slice(0, 4))}년 {Number(month.slice(5))}월</h3>
              <ul>
                {items.map((it) =>
                  it.kind === 'forecast' ? (
                    <li key={'f' + it.f.seriesKey + it.f.schoolId}>
                      <span className="d">{md(it.f.start).replace(/^\d+월 /, '')}~</span>
                      <Tag c={it.f.category} /> {it.f.title} <span className="kind">예상</span>
                    </li>
                  ) : (
                    <li key={'p' + it.p.id}>
                      <span className="d">{md(it.p.applyEnd!).replace(/^\d+월 /, '')}</span>
                      <Tag c={it.p.category} />
                      <a href={it.p.url} target="_blank" rel="noreferrer">{it.p.title}</a>
                      <span className="kind">마감</span>
                    </li>
                  ),
                )}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="empty">표시할 일정이 없어요.</p>
      )}
    </>
  );
}
