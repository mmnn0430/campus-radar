import { visibleSources } from '@/lib/db.ts';
import { myId } from '@/lib/me.ts';
import { BOARD_TYPES, KNOWN_BOARDS, SCHOOLS, UNREACHABLE_BOARDS } from '@/lib/schools.ts';
import { ensureDefaults } from '@/lib/setup.ts';
import { currentSchool } from '@/lib/view.ts';
import { PERSONAL } from '@/lib/policy.ts';
import { isAdmin } from '@/lib/admin.ts';
import { addKnownBoards, chooseSchool } from '../actions.ts';
import { BoardForm, Slots, SourceList } from '../boards.tsx';
import { Flash } from '../ui.tsx';

export const dynamic = 'force-dynamic';
// Reading a board's pages takes up to about 40 seconds.
export const maxDuration = 60;

export default async function SchoolPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await ensureDefaults();
  const school = await currentSchool();
  const admin = await isAdmin();
  const info = SCHOOLS.find((s) => s.id === school);
  const me = await myId();
  const visible = await visibleSources(me);
  const mine = visible.filter((s) => s.schoolId && s.schoolId === school);
  const used = visible.filter((s) => s.mine).length;
  const unreachable = (school && UNREACHABLE_BOARDS[school]) || [];
  const missingKnown = ((school && KNOWN_BOARDS[school]) || []).filter((k) => !mine.some((m) => m.url === k.url));

  return (
    <>
      <div className="cover">
        <div className="inner page-head">
          <h1>우리 학교 연결</h1>
          <p>진로취업센터, 장학 공지, 국제처처럼 학교 안에서 따로따로 올라오는 공지를 한곳에 모아요.</p>
        </div>
      </div>
      <div className="inner">
        <Flash sp={sp} />
        <ol className="steps">
          <li>
            <div>
              <h2>학교 고르기</h2>
              <p className="sub">고른 학교의 공지만 예상 일정에 함께 보여요.</p>
              <form action={chooseSchool} className="fields" style={{ alignItems: 'end', maxWidth: 560 }}>
                <label>
                  학교
                  <select id="school" name="school" defaultValue={school ?? ''}>
                    <option value="">선택 안 함</option>
                    {SCHOOLS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <div><button>이 학교로 정하기</button></div>
              </form>
            </div>
          </li>
          <li>
            <div>
              <h2>게시판 붙여 넣기</h2>
              {info ? (
                <>
                  <p className="sub">
                    <a href={info.homepage} target="_blank" rel="noreferrer">{info.name} 홈페이지</a>에서 아래 게시판을 찾아 목록 페이지 주소를 복사해 오세요.
                  </p>
                  <div className="boards">
                    {BOARD_TYPES.map((b) => {
                      const n = mine.filter((m) => m.category === b.category).length;
                      const blocked = !n && unreachable.some((u) => u.category === b.category);
                      return (
                        <div key={b.category}>
                          <b>{b.label}</b>
                          <span>{b.hint}</span>
                          <em className={n ? 'on' : blocked ? 'off' : undefined}>{n ? `${n}개 연결됨` : blocked ? '자동 수집 불가' : '아직 없음'}</em>
                        </div>
                      );
                    })}
                  </div>
                  {unreachable.length > 0 && (
                    <div className="unreachable">
                      <p>
                        <b>자동으로 모을 수 없는 게시판</b>
                        {unreachable[0].reason}. 사이트가 허락하지 않은 수집은 하지 않아요. 아래 링크에서 직접 확인해 주세요.
                      </p>
                      <ul>
                        {unreachable.map((u) => (
                          <li key={u.url}><a href={u.url} target="_blank" rel="noreferrer">{u.name}</a></li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {missingKnown.length > 0 && (
                    <form action={addKnownBoards} className="blank" style={{ marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                      <input type="hidden" name="schoolId" value={info.id} />
                      <span>확인된 게시판이 있어요: {missingKnown.map((k) => k.name).join(', ')}</span>
                      <button className="small">한 번에 연결</button>
                    </form>
                  )}
                  {!admin && <Slots used={used} />}
                  <BoardForm schoolId={info.id} admin={admin} full={!admin && used >= PERSONAL.perPerson} />
                </>
              ) : (
                <p className="blank">먼저 학교를 골라 주세요.</p>
              )}
            </div>
          </li>
          <li>
            <div>
              <h2>공고 모으기</h2>
              <p className="sub">연결한 게시판은 매일 밤 자동으로 확인해요. 내가 연결한 게시판은 "지금 가져오기"로 바로 확인할 수 있어요.</p>
              <SourceList sources={mine} from="/school" admin={admin} />
            </div>
          </li>
        </ol>
      </div>
    </>
  );
}
