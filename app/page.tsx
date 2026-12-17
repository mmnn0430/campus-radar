import { myId } from '@/lib/me.ts';
import Link from 'next/link';
import { schoolName } from '@/lib/schools.ts';
import { CATEGORIES, type Category } from '@/lib/text.ts';
import { currentSchool, dashboard, parseCats } from '@/lib/view.ts';
import { OpenTable, PrepRow, Ribbon } from './ui.tsx';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const school = await currentSchool();
  const cats = parseCats(sp.cat);
  const one = sp.cat && cats.length === 1 ? cats[0] : null;
  const d = await dashboard(school, cats, { owner: await myId() });
  const later = d.forecasts.filter((f) => !d.prepareNow.includes(f)).slice(0, 10);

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
        <nav className="filters" aria-label="종류">
          <Link href="/" aria-current={!one}>전체</Link>
          {(Object.keys(CATEGORIES) as Category[]).map((c) => (
            <Link key={c} href={`/?cat=${c}`} aria-current={one === c}>
              <i className={`c-${c}`} />
              {CATEGORIES[c]}
            </Link>
          ))}
        </nav>

        <section className="block">
          <h2>지금 준비할 것</h2>
          <p className="sub">한 달 반 안에 열릴 것으로 보이는 공고예요. 예상 시작 2주 전을 준비 시작일로 잡았어요.</p>
          {d.prepareNow.length ? (
            <ol className="prep">{d.prepareNow.map((f) => <PrepRow key={f.seriesKey + f.schoolId} f={f} today={d.today} />)}</ol>
          ) : (
            <p className="blank">당장 준비할 예상 공고는 없어요. 아래에서 그다음 일정을 확인하세요.</p>
          )}
        </section>

        <section className="block">
          <h2>지금 접수 중</h2>
          <p className="sub">마감이 가까운 순서예요.</p>
          {d.open.length ? (
            <OpenTable items={d.open.slice(0, 15)} today={d.today} />
          ) : (
            <p className="blank">
              마감일을 아는 접수 중 공고가 없어요. <Link href="/sources">외부 공고 수집</Link>을 실행해 보세요.
            </p>
          )}
        </section>

        <section className="block">
          <h2>그다음 예상 공고</h2>
          <p className="sub">기록이 2년 이상 쌓인 공고만 예상해요. 지금까지 {d.counts.postings}건을 모았고, 반복되는 공고 {d.counts.series}개를 찾았어요.</p>
          {later.length ? (
            <ol className="prep">{later.map((f) => <PrepRow key={f.seriesKey + f.schoolId} f={f} today={d.today} />)}</ol>
          ) : (
            <p className="blank">
              아직 예상할 만큼 기록이 쌓이지 않았어요. <Link href="/school">학교 게시판을 연결</Link>하고 가져올 쪽 수를 늘리면 몇 년 치 공고를 한 번에 모을 수 있어요.
            </p>
          )}
        </section>
      </div>
    </>
  );
}
