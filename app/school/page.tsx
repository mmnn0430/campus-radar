import { listSources } from '@/lib/db.ts';
import { BOARD_TYPES, KNOWN_BOARDS, SCHOOLS, schoolName } from '@/lib/schools.ts';
import { ensureDefaults } from '@/lib/setup.ts';
import { currentSchool } from '@/lib/view.ts';
import { addKnownBoards, chooseSchool } from '../actions.ts';
import { BoardForm, SourceTable } from '../boards.tsx';
import { Flash } from '../ui.tsx';

export const dynamic = 'force-dynamic';

export default async function SchoolPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  ensureDefaults();
  const school = await currentSchool();
  const info = SCHOOLS.find((s) => s.id === school);
  const mine = listSources().filter((s) => s.schoolId && s.schoolId === school);
  const known = (school && KNOWN_BOARDS[school]) || [];
  const missingKnown = known.filter((k) => !mine.some((m) => m.url === k.url));

  return (
    <>
      <h1>우리 학교 연결</h1>
      <p className="lead">진로취업센터, 장학 공지, 국제처처럼 학교마다 따로 올라오는 공지를 한곳에서 모아 봅니다.</p>
      <Flash sp={sp} />

      <form action={chooseSchool} className="panel row" style={{ alignItems: 'end' }}>
        <label>
          학교
          <select name="school" defaultValue={school ?? ''}>
            <option value="">선택 안 함</option>
            {SCHOOLS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <div><button>학교 선택</button></div>
      </form>

      {info && (
        <>
          <h2>{info.name} 게시판</h2>
          <p className="small muted">
            아래 종류의 게시판을 학교 홈페이지(<a href={info.homepage} target="_blank" rel="noreferrer">{info.homepage}</a>)에서 찾아 목록 페이지 주소를 붙여 넣으세요.
          </p>
          <div className="grid" style={{ marginBottom: 12 }}>
            {BOARD_TYPES.map((b) => {
              const n = mine.filter((m) => m.category === b.category).length;
              return (
                <div key={b.category} className="card">
                  <h3>{b.label}</h3>
                  <div className="small muted">{b.hint}</div>
                  <div className={n ? 'conf high' : 'conf medium'}>{n ? `${n}개 연결됨` : '아직 연결 안 됨'}</div>
                </div>
              );
            })}
          </div>
          {missingKnown.length > 0 && (
            <form action={addKnownBoards} className="panel" style={{ marginBottom: 12 }}>
              <input type="hidden" name="schoolId" value={info.id} />
              <b>바로 연결할 수 있는 게시판:</b> {missingKnown.map((k) => k.name).join(', ')}{' '}
              <button className="sm">한 번에 연결</button>
            </form>
          )}
          <SourceTable sources={mine} from="/school" />
          <h2>게시판 추가</h2>
          <BoardForm schoolId={info.id} />
        </>
      )}
      {!info && <p className="empty">학교를 고르면 게시판을 연결할 수 있어요. 목록에 없는 학교는 외부 공고 화면에서 게시판을 추가할 수 있어요.</p>}
      {school && <p className="small muted">현재 선택: {schoolName(school)}</p>}
    </>
  );
}
