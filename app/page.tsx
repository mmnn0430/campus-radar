import Link from 'next/link';
import { myId } from '@/lib/me.ts';
import { schoolName } from '@/lib/schools.ts';
import { CATEGORIES, type Category } from '@/lib/text.ts';
import { currentSchool, dashboard, parseCats } from '@/lib/view.ts';
import { followWord, unfollowWord } from './actions.ts';
import { Chip, Flash, Lanes, NextLines, OpenTable, PrepRow, Radar, rowId, ymd } from './ui.tsx';

export const dynamic = 'force-dynamic';

const OPEN_SHOWN = 15;
const HITS_SHOWN = 5;
const ORG_SHOWN = 5;

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const school = await currentSchool();
  const cats = parseCats(sp.cat);
  const one = sp.cat && cats.length === 1 ? cats[0] : null;
  const q = (sp.q ?? '').trim().slice(0, 40);
  const d = await dashboard(school, cats, { owner: await myId(), q });
  const later = d.forecasts.filter((f) => !d.prepareNow.includes(f)).slice(0, 10);
  const allOpen = sp.open === 'all';
  const allOrg = sp.org === 'all';
  const org = d.institutions;
  // Open calls first, then by when the next one is expected; contests without a forecast last.
  const when = (m: (typeof org.majors)[number]) => (m.open ? '0' + m.open.applyEnd : m.forecast ? '1' + m.forecast.start : '2');
  const majors = [...org.majors].sort((a, b) => when(a).localeCompare(when(b)));
  const otherOrg = org.forecasts.filter((f) => !majors.some((m) => m.forecast === f));
  const params = (extra: Record<string, string>) => {
    const u = new URLSearchParams({ ...(one ? { cat: one } : {}), ...(q ? { q } : {}), ...extra });
    const s = u.toString();
    return s ? `/?${s}` : '/';
  };
  const shown = { ...(allOpen ? { open: 'all' } : {}), ...(allOrg ? { org: 'all' } : {}) };
  const back = params(shown);
  const nothingFound = !!q && !d.open.length && !d.forecasts.length;
  const hits = d.interestHits;
  const shownOpen = allOpen ? d.open : d.open.slice(0, OPEN_SHOWN);
  const anchors = new Set(
    nothingFound ? [] : [...[...d.prepareNow, ...later].map((f) => rowId('f', f.seriesKey + f.schoolId)), ...shownOpen.map((p) => rowId('p', String(p.id)))],
  );

  return (
    <>
      <div className="cover home">
        <div className="inner hero">
          <div className="hero-text">
            <h1>다음 기회가 <br className="wide" />열리기 전에</h1>
            <p>지난 몇 년 동안 공고가 올라온 날짜를 겹쳐 보고, 공모전·장학금·교환학생 모집이 다시 열릴 때를 미리 알려 드려요.</p>
            <p className="school">
              {school ? <><b>{schoolName(school)}</b> 공지도 함께 보고 있어요.</> : '학교를 고르면 학교 공지도 함께 볼 수 있어요.'}
              <Link href="/school">{school ? '학교 바꾸기' : '학교 고르기'}</Link>
            </p>
            <form className="search big" role="search" action="/">
              {one && <input type="hidden" name="cat" value={one} />}
              <label className="sr" htmlFor="q">공고 찾기</label>
              <input id="q" name="q" type="search" defaultValue={q} placeholder="반도체, 장학금, 서포터즈" />
              <button>찾기</button>
            </form>
            <ul className="summary" aria-label="한눈에 보기">
              <li><a href="#open">이번 주 마감<b>{d.summary.dueThisWeek}건</b></a></li>
              <li><a href="#prep">지금 준비할 것<b>{d.summary.prepare}건</b></a></li>
              <li><a href="#later">30일 안에 열릴 예상<b>{d.summary.openingSoon}건</b></a></li>
              <li><Link href="/saved">관심 공고<b>{d.summary.saved}건</b></Link></li>
            </ul>
          </div>
          <Radar forecasts={d.forecasts} open={d.open} today={d.today} anchors={anchors} emptyText={q ? '찾는 공고의 일정이 없어요' : undefined} />
        </div>
      </div>

      <div className="inner">
        <Flash sp={sp} />
        <nav className="filters" aria-label="종류">
          <Link href={q ? `/?q=${encodeURIComponent(q)}` : '/'} aria-current={!one}>전체</Link>
          {(Object.keys(CATEGORIES) as Category[]).map((c) => (
            <Link key={c} href={`/?cat=${c}${q ? `&q=${encodeURIComponent(q)}` : ''}`} aria-current={one === c}>
              <i className={`c-${c}`} />
              {CATEGORIES[c]}
            </Link>
          ))}
        </nav>
        {q && (
          <p className="searching">
            &lsquo;{q}&rsquo; 검색 결과예요. <Link href={one ? `/?cat=${one}` : '/'}>검색 지우기</Link>
          </p>
        )}

        {nothingFound && (
          <section className="block empty-search">
            <h2>&lsquo;{q}&rsquo;에 맞는 접수 중·예상 공고가 없어요</h2>
            <p className="sub">지금 없더라도 키워드를 등록해 두면, 새 공고가 모이는 대로 첫 화면에 모아 보여 드려요.</p>
            <div className="row-actions">
              {!d.interests.includes(q) && (
                <form action={followWord}>
                  <input type="hidden" name="word" value={q} />
                  <input type="hidden" name="back" value={back} />
                  <button>&lsquo;{q}&rsquo; 관심 키워드로 등록</button>
                </form>
              )}
              {one && <Link className="btn line" href={`/?q=${encodeURIComponent(q)}`}>모든 종류에서 찾기</Link>}
              <Link className="btn line" href="/">검색 지우기</Link>
            </div>
            {d.past.length > 0 && (
              <>
                <h3>지난 공고에서 찾은 것</h3>
                <p className="sub">이미 끝난 공고예요. 해마다 열리는지 날짜를 확인해 보세요.</p>
                <ul className="past">
                  {d.past.map((p) => (
                    <li key={p.id}>
                      <time>{ymd(p.postedAt ?? p.applyEnd ?? '')}</time>
                      <a href={p.url} target="_blank" rel="noreferrer">{p.title}</a> <Chip c={p.category} />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}

        {!q && (!one || one === 'contest') && (
          <section className="block" id="org">
            <h2>국가기관·협회 대회</h2>
            <p className="sub">정부 부처, 공공기관, 전국 단위 협회가 여는 대회예요. 가장 먼저 모으고, 공고마다 접수 기간을 따로 확인해요.</p>
            {org.open.length > 0 && <OpenTable items={allOrg ? org.open : org.open.slice(0, ORG_SHOWN)} today={d.today} back={back} saved={d.savedKeys} org />}
            {allOrg ? (
              <>
                <h3>대표 대회 일정표</h3>
                <p className="sub">날짜는 연결된 공고나 기사에 적힌 접수 기간이에요. 두 해 이상 확인한 대회만 다음 접수를 예상하고, 나머지는 이유를 적어 뒀어요.</p>
                <Lanes items={majors} today={d.today} back={back} saved={d.savedKeys} />
                <h3>모은 기록으로 예상한 대회</h3>
                <p className="sub">마감된 공고 목록을 거슬러 읽어서, 두 해 이상 열린 것을 확인한 대회예요.</p>
                {otherOrg.length > 0 ? (
                  <ol className="prep">{otherOrg.map((f) => <PrepRow key={f.seriesKey} f={f} today={d.today} back={back} saved={d.savedKeys} />)}</ol>
                ) : (
                  <p className="blank">두 해 이상 열린 것을 확인한 대회가 아직 없어요. 지난 기록을 어디까지 읽었는지는 <Link href="/sources">외부 공고</Link>에서 볼 수 있어요.</p>
                )}
                <p className="note">
                  주최 이름을 보고 중앙정부, 공공기관, 전국 단위 협회·학회로 나눠요. 시·군·구와 대학이 여는 대회, 서포터즈와 기자단은 여기 넣지 않았고 아래 ‘지금 접수 중’에서 볼 수 있어요.
                </p>
                <p className="more"><Link href={params(allOpen ? { open: 'all' } : {}) + '#org'}>기관·협회 대회 접기</Link></p>
              </>
            ) : (
              <>
                {org.forecasts.length > 0 && (
                  <>
                    <h3>다음에 열릴 대회</h3>
                    <NextLines items={org.forecasts.slice(0, ORG_SHOWN)} />
                  </>
                )}
                <p className="more"><Link href={params({ ...shown, org: 'all' }) + '#org'} scroll={false}>접수 중인 기관·협회 대회 {org.open.length}건과 대표 대회 일정표 펼치기</Link></p>
              </>
            )}
          </section>
        )}

        {!nothingFound && <section className="block" id="prep">
          <h2>지금 준비할 것</h2>
          <p className="sub">한 달 안에 준비를 시작해야 하는 공고예요. 장학금은 3주, 공모전은 4주, 교환학생은 8주 전처럼 종류마다 준비 기간을 다르게 잡았어요.</p>
          {d.prepareNow.length ? (
            <ol className="prep">{d.prepareNow.map((f) => <PrepRow key={f.seriesKey + f.schoolId} f={f} today={d.today} back={back} saved={d.savedKeys} anchor />)}</ol>
          ) : (
            <p className="blank">당장 준비할 예상 공고는 없어요. 아래에서 그다음 일정을 확인하세요.</p>
          )}
        </section>}

        <section className="block" id="mine">
          <h2>관심 키워드</h2>
          {d.interests.length ? (
            <>
              <ul className="words" aria-label="등록한 관심 키워드">
                {d.interests.map((w) => (
                  <li key={w}>
                    <Link href={`/?q=${encodeURIComponent(w)}`}>{w}</Link>
                    <form action={unfollowWord}>
                      <input type="hidden" name="word" value={w} />
                      <input type="hidden" name="back" value={back} />
                      <button className="x" aria-label={`${w} 키워드 빼기`}>×</button>
                    </form>
                  </li>
                ))}
              </ul>
              {hits.open.length + hits.forecasts.length ? (
                <>
                  {hits.open.length > 0 && <OpenTable items={hits.open.slice(0, HITS_SHOWN)} today={d.today} back={back} saved={d.savedKeys} />}
                  {hits.forecasts.length > 0 && (
                    <ol className="prep">{hits.forecasts.slice(0, HITS_SHOWN).map((f) => <PrepRow key={'k' + f.seriesKey + f.schoolId} f={f} today={d.today} back={back} saved={d.savedKeys} />)}</ol>
                  )}
                </>
              ) : (
                <p className="blank">등록한 키워드가 들어간 접수 중·예상 공고가 아직 없어요. 새 공고가 모이면 여기에 먼저 보여요.</p>
              )}
            </>
          ) : (
            <p className="sub">반도체, 삼성전자, 교환학생처럼 관심 있는 말을 등록하면 맞는 공고를 여기 먼저 모아 보여 드려요.</p>
          )}
          <form action={followWord} className="add-word">
            <input type="hidden" name="back" value={back} />
            <label className="sr" htmlFor="word">관심 키워드</label>
            <input id="word" name="word" placeholder="예: 반도체" maxLength={20} />
            <button className="line">키워드 등록</button>
          </form>
        </section>

        {!nothingFound && <section className="block" id="open">
          <h2>지금 접수 중</h2>
          <p className="sub">
            마감이 가까운 순서예요.
            {d.counts.hidden > 0 && (
              <> 광고나 학교 행정 공지처럼 필요 없어 보이는 공고 {d.counts.hidden}개는 숨겼어요. <Link href="/hidden">숨긴 공고 보기</Link></>
            )}
          </p>
          {d.open.length ? (
            <>
              <OpenTable items={shownOpen} today={d.today} back={back} saved={d.savedKeys} anchor />
              {!allOpen && d.open.length > OPEN_SHOWN && (
                <p className="more"><Link href={params({ ...shown, open: 'all' }) + '#open'} scroll={false}>접수 중인 공고 {d.open.length}건 전부 보기</Link></p>
              )}
            </>
          ) : (
            <p className="blank">
              {q ? '찾는 공고가 접수 중 목록에 없어요.' : <>마감일을 아는 접수 중 공고가 없어요. <Link href="/sources">외부 공고</Link>에서 게시판을 확인해 보세요.</>}
            </p>
          )}
        </section>}

        {!nothingFound && <section className="block" id="later">
          <h2>그다음 예상 공고</h2>
          <p className="sub">모집·신청 공고 가운데 2년 이상 같은 시기에 올라온 것만 예상해요. 결과 발표나 회의록처럼 준비할 필요가 없는 공고는 빼요. 공고 {d.counts.postings}건 중 {one ? `${CATEGORIES[one]} ` : ''}반복 모집 {d.counts.series}개를 찾았어요.</p>
          {later.length ? (
            <ol className="prep">{later.map((f) => <PrepRow key={f.seriesKey + f.schoolId} f={f} today={d.today} back={back} saved={d.savedKeys} anchor />)}</ol>
          ) : (
            <p className="blank">
              {q ? '찾는 공고의 예상 일정이 없어요.' : <>예상할 수 있는 반복 모집이 아직 없어요. 같은 공고가 2년 이상 기록돼야 예상할 수 있어요. 게시판별로 몇 년 치를 읽었는지는 <Link href="/sources">외부 공고</Link>와 <Link href="/school">우리 학교</Link>에서 확인할 수 있어요.</>}
            </p>
          )}
        </section>}

      </div>
    </>
  );
}
