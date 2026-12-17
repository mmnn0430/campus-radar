import { listSources } from '@/lib/db.ts';
import { BOARD_TYPES, KNOWN_BOARDS, SCHOOLS } from '@/lib/schools.ts';
import { ensureDefaults } from '@/lib/setup.ts';
import { currentSchool } from '@/lib/view.ts';
import { isAdmin } from '@/lib/admin.ts';
import { addKnownBoards, chooseSchool } from '../actions.ts';
import { BoardForm, SourceList } from '../boards.tsx';
import { AdminOnly, Flash } from '../ui.tsx';

export const dynamic = 'force-dynamic';

export default async function SchoolPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await ensureDefaults();
  const school = await currentSchool();
  const admin = await isAdmin();
  const info = SCHOOLS.find((s) => s.id === school);
  const mine = (await listSources()).filter((s) => s.schoolId && s.schoolId === school);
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
                      return (
                        <div key={b.category}>
                          <b>{b.label}</b>
                          <span>{b.hint}</span>
                          <em className={n ? 'on' : undefined}>{n ? `${n}개 연결됨` : '아직 없음'}</em>
                        </div>
                      );
                    })}
                  </div>
                  <AdminOnly admin={admin} what="게시판 연결">
                  {missingKnown.length > 0 && (
                    <form action={addKnownBoards} className="blank" style={{ marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                      <input type="hidden" name="schoolId" value={info.id} />
                      <span>확인된 게시판이 있어요: {missingKnown.map((k) => k.name).join(', ')}</span>
                      <button className="small">한 번에 연결</button>
                    </form>
                  )}
                  <BoardForm schoolId={info.id} />
                  </AdminOnly>
                </>
              ) : (
                <p className="blank">먼저 학교를 골라 주세요.</p>
              )}
            </div>
          </li>
          <li>
            <div>
              <h2>공고 모으기</h2>
              <p className="sub">연결한 게시판은 하루 한두 번 자동으로 확인해요. 바로 확인하고 싶으면 "지금 가져오기"를 누르세요.</p>
              <SourceList sources={mine} from="/school" admin={admin} />
            </div>
          </li>
        </ol>
      </div>
    </>
  );
}
