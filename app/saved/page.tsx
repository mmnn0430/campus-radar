import Link from 'next/link';
import { SAVED_STATUS, type SavedStatus } from '@/lib/db.ts';
import { myId } from '@/lib/me.ts';
import { schoolName } from '@/lib/schools.ts';
import { CATEGORIES, daysBetween } from '@/lib/text.ts';
import { currentSchool, dashboard, parseCats, prepDate, type Tracked } from '@/lib/view.ts';
import { editSaved, toggleSaved } from '../actions.ts';
import { Flash, md } from '../ui.tsx';

export const dynamic = 'force-dynamic';

const DONE: SavedStatus[] = ['passed', 'failed'];

/** The date that matters next for a saved notice, for sorting. */
const nextDate = (t: Tracked) => t.due ?? t.open?.applyEnd ?? (t.forecast ? prepDate(t.forecast) : null) ?? '9999';

export default async function SavedPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const owner = await myId();
  const d = await dashboard(await currentSchool(), parseCats(undefined), { owner });
  const items = [...d.saved].sort((a, b) => Number(DONE.includes(a.status)) - Number(DONE.includes(b.status)) || nextDate(a).localeCompare(nextDate(b)));

  return (
    <>
      <div className="cover">
        <div className="inner page-head">
          <h1>관심 공고</h1>
          <p>저장한 공고의 모집 상태와 내 진행 상황을 한곳에서 챙겨요. 예상 공고를 저장해 두면 실제 공고가 올라왔을 때 여기서 바로 보여요.</p>
        </div>
      </div>
      <div className="inner">
        <Flash sp={sp} />
        <p className="note">로그인 없이 이 브라우저에만 저장돼요. 다른 기기나 다른 브라우저에서는 보이지 않고, 브라우저 쿠키를 지우면 사라져요.</p>
        {items.length ? (
          <ol className="saved">
            {items.map((t) => {
              const k = `${t.seriesKey}|${t.schoolId ?? ''}`;
              return (
                <li key={k} className={DONE.includes(t.status) ? 'done' : undefined}>
                  <div className="state">
                    <State t={t} today={d.today} />
                  </div>
                  <div className="what">
                    <h3>{t.url ? <a href={t.open?.url ?? t.url} target="_blank" rel="noreferrer">{t.open?.title ?? t.title}</a> : t.title}</h3>
                    <span className="from">
                      {t.schoolId ? schoolName(t.schoolId) + ' · ' : ''}
                      {t.open ? CATEGORIES[t.open.category] : t.forecast ? CATEGORIES[t.forecast.category] : '모집 기록'}
                    </span>
                    <form action={editSaved} className="progress">
                      <input type="hidden" name="key" value={t.seriesKey} />
                      <input type="hidden" name="school" value={t.schoolId ?? ''} />
                      <label>
                        진행 상황
                        <select name="status" defaultValue={t.status}>
                          {(Object.keys(SAVED_STATUS) as SavedStatus[]).map((s) => <option key={s} value={s}>{SAVED_STATUS[s]}</option>)}
                        </select>
                      </label>
                      <label>
                        내 마감일
                        <input type="date" name="due" defaultValue={t.due ?? ''} />
                      </label>
                      <label className="memo">
                        메모 (제출 서류, 할 일)
                        <textarea name="memo" rows={2} defaultValue={t.memo} maxLength={1000} placeholder="예: 자기소개서 초안, 추천서 요청" />
                      </label>
                      <div className="row-actions">
                        <button className="small">저장</button>
                      </div>
                    </form>
                    <form action={toggleSaved} className="drop">
                      <input type="hidden" name="key" value={t.seriesKey} />
                      <input type="hidden" name="school" value={t.schoolId ?? ''} />
                      <input type="hidden" name="back" value="/saved" />
                      <input type="hidden" name="on" value="1" />
                      <button className="x">관심 해제</button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="blank">
            아직 저장한 공고가 없어요. <Link href="/">예상 일정</Link>에서 공고 옆 &lsquo;♡ 관심&rsquo;을 누르면 여기에 모여요.
          </p>
        )}
      </div>
    </>
  );
}

/** Where the notice stands: open with a deadline, expected, or closed. */
function State({ t, today }: { t: Tracked; today: string }) {
  const due = t.due ? daysBetween(today, t.due) : null;
  const mine = due !== null && <small className={due <= 3 ? 'soon' : undefined}>내 마감 {due < 0 ? '지남' : due === 0 ? '오늘' : `D-${due}`}</small>;
  if (t.open) {
    const left = daysBetween(today, t.open.applyEnd!);
    return (
      <>
        <span className="tag open">모집 중</span>
        <b>{left === 0 ? '오늘 마감' : `D-${left}`}</b>
        <small>{md(t.open.applyEnd!)} 마감</small>
        {mine}
      </>
    );
  }
  if (t.forecast) {
    const f = t.forecast;
    const toOpen = daysBetween(today, f.start);
    const toPrep = daysBetween(today, prepDate(f));
    return (
      <>
        <span className="tag expect">{f.late ? '확인 필요' : '모집 예상'}</span>
        <b>{f.late ? '예상 기간 지남' : toOpen > 0 ? `${toOpen}일 뒤` : '예상 기간'}</b>
        <small>
          {f.late ? '공고를 아직 못 찾았어요' : toOpen > 0 ? `예상 공고 ${md(f.start)}부터` : `${md(f.end)}까지 올라올 것으로 예상`}
          {!f.late && toPrep > 0 ? ` · 준비 시작 ${md(prepDate(f))}` : ''}
        </small>
        {mine}
      </>
    );
  }
  return (
    <>
      <span className="tag closed">모집 종료</span>
      <b>다음 일정 미정</b>
      <small>반복 기록이 쌓이면 예상해요</small>
      {mine}
    </>
  );
}
