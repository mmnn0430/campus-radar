import Link from 'next/link';
import { listSources } from '@/lib/db.ts';
import { myId } from '@/lib/me.ts';
import { priorityOf } from '@/lib/setup.ts';
import { currentSchool, dashboard, parseCats } from '@/lib/view.ts';
import { Flash, Lanes, OpenTable, PrepRow } from '../ui.tsx';

export const dynamic = 'force-dynamic';

export default async function MajorsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const d = await dashboard(await currentSchool(), parseCats(undefined), { owner: await myId() });
  const { open, forecasts, majors } = d.institutions;
  // Open calls first, then by when the next one is expected; contests without a forecast last.
  const when = (m: (typeof majors)[number]) => (m.open ? '0' + m.open.applyEnd : m.forecast ? '1' + m.forecast.start : '2');
  const listed = [...majors].sort((a, b) => when(a).localeCompare(when(b)));
  const others = forecasts.filter((f) => !majors.some((m) => m.forecast === f));
  const reading = (await listSources()).filter((s) => s.enabled && !s.historyDone && priorityOf(s.url) > 0 && s.url.includes('mode=end'));

  return (
    <>
      <div className="cover">
        <div className="inner page-head">
          <h1>국가기관·협회 대회</h1>
          <p>정부 부처, 공공기관, 전국 단위 협회가 여는 대회만 모았어요. 해마다 언제 접수를 받았는지 겹쳐 보고 다음 접수를 준비하세요.</p>
        </div>
      </div>
      <div className="inner">
        <Flash sp={sp} />
        <section className="block" id="calendar">
          <h2>대표 대회 일정표</h2>
          <p className="sub">날짜는 연결된 공고나 기사에 적힌 접수 기간이에요. 두 해 이상 확인한 대회만 다음 접수를 예상하고, 나머지는 이유를 적어 뒀어요.</p>
          <Lanes items={listed} today={d.today} back="/majors" saved={d.savedKeys} />
        </section>

        <section className="block" id="open">
          <h2>지금 접수 중</h2>
          <p className="sub">마감이 가까운 순서예요. 총 상금은 위비티 공고 요약에 적힌 금액이에요.</p>
          {open.length ? (
            <OpenTable items={open} today={d.today} back="/majors" saved={d.savedKeys} org />
          ) : (
            <p className="blank">지금 접수를 받는 기관·협회 대회를 찾지 못했어요. 새 공고는 6시간에 한 번까지 확인해요.</p>
          )}
        </section>

        <section className="block" id="next">
          <h2>모은 기록으로 예상한 대회</h2>
          <p className="sub">마감된 공고 목록을 거슬러 읽어서, 두 해 이상 열린 것을 확인한 대회예요.</p>
          {others.length > 0 && (
            <ol className="prep">{others.map((f) => <PrepRow key={f.seriesKey} f={f} today={d.today} back="/majors" saved={d.savedKeys} anchor />)}</ol>
          )}
          {reading.length > 0 ? (
            <p className="blank">
              아직 지난 기록을 읽는 중이에요. {reading.map((s) => `${s.name.replace(/^위비티 /, '')} ${s.backfillPage ? `${s.backfillPage - 1}쪽까지` : '시작 전'}`).join(', ')}. 다 읽을수록 여기에 대회가 늘어나요.
            </p>
          ) : others.length === 0 && (
            <p className="blank">두 해 이상 열린 것을 확인한 대회가 아직 없어요.</p>
          )}
        </section>

        <section className="block" id="how">
          <h2>어떻게 골랐나요</h2>
          <p className="sub">
            주최 이름을 보고 중앙정부, 공공기관, 전국 단위 협회·학회로 나눠요. 시·군·구와 대학이 여는 대회, 서포터즈와 기자단은 여기 넣지 않았고 <Link href="/#open">전체 공고</Link>에서 볼 수 있어요.
            참가자 수 같은 대회 규모는 공고에 잘 적혀 있지 않아서 따로 판단하지 않아요. 빠진 대회가 있으면 관리자가 <Link href="/sources">외부 공고</Link>에서 직접 등록할 수 있어요.
          </p>
        </section>
      </div>
    </>
  );
}
