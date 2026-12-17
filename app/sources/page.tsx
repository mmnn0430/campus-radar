import { listPostings, listSources } from '@/lib/db.ts';
import { EXTERNAL_LINKS } from '@/lib/schools.ts';
import { ensureDefaults } from '@/lib/setup.ts';
import { CATEGORIES, type Category } from '@/lib/text.ts';
import { addManual, removeManual, runCollect } from '../actions.ts';
import { BoardForm, SourceTable } from '../boards.tsx';
import { Flash, ymd } from '../ui.tsx';

export const dynamic = 'force-dynamic';

export default async function SourcesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  ensureDefaults();
  const external = listSources().filter((s) => !s.schoolId);
  const manual = listPostings().filter((p) => p.manual).slice(0, 30);

  return (
    <>
      <h1>외부 공고</h1>
      <p className="lead">공모전·대외활동 사이트와 직접 등록한 공고입니다. 학교와 관계없이 모든 사용자에게 보여요.</p>
      <Flash sp={sp} />

      <h2>바로 가기</h2>
      <div className="grid">
        {EXTERNAL_LINKS.map((l) => (
          <a key={l.url} className="card" href={l.url} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
            <h3>{l.name} ↗</h3>
            <span className="small muted">{l.note}</span>
          </a>
        ))}
      </div>

      <h2>자동 수집 출처</h2>
      <form action={runCollect} style={{ marginBottom: 10 }}>
        <input type="hidden" name="from" value="/sources" />
        <button>전체 지금 수집</button>{' '}
        <span className="small muted">위비티는 하루 1~2회만 수집하는 것을 권장해요.</span>
      </form>
      <SourceTable sources={external} from="/sources" />

      <h2>공고 직접 등록</h2>
      <p className="small muted">
        링커리어처럼 자동 수집이 금지된 사이트의 공고는 여기에 등록하세요. 작년·재작년 공고도 등록해 두면 다음 일정을 예상할 수 있어요.
      </p>
      <form action={addManual} className="stack panel">
        <div className="row">
          <label>공고 제목<input name="title" required placeholder="예: 제7회 OO 대학생 아이디어 공모전" /></label>
          <label>
            종류
            <select name="category" defaultValue="contest">
              {(Object.keys(CATEGORIES) as Category[]).map((c) => <option key={c} value={c}>{CATEGORIES[c]}</option>)}
            </select>
          </label>
        </div>
        <div className="row">
          <label>원문 주소<input name="url" type="url" required placeholder="https://" /></label>
          <label>주최<input name="organizer" /></label>
          <label>출처 이름<input name="sourceName" placeholder="예: 링커리어" /></label>
        </div>
        <div className="row">
          <label>게시일<input name="postedAt" type="date" /></label>
          <label>접수 시작<input name="applyStart" type="date" /></label>
          <label>접수 마감<input name="applyEnd" type="date" /></label>
        </div>
        <div><button>등록</button></div>
      </form>

      {manual.length > 0 && (
        <>
          <h2>직접 등록한 공고</h2>
          <div className="wrap">
            <table className="list">
              <thead><tr><th>제목</th><th>분류</th><th>게시·마감</th><th></th></tr></thead>
              <tbody>
                {manual.map((p) => (
                  <tr key={p.id}>
                    <td><a href={p.url} target="_blank" rel="noreferrer">{p.title}</a><div className="small muted">{p.sourceName}</div></td>
                    <td>{CATEGORIES[p.category]}</td>
                    <td className="small">{p.postedAt ? ymd(p.postedAt) : '-'} / {p.applyEnd ? ymd(p.applyEnd) : '-'}</td>
                    <td>
                      <form action={removeManual}><input type="hidden" name="id" value={p.id} /><button className="sm danger">삭제</button></form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <h2>다른 게시판·RSS 추가</h2>
      <p className="small muted">학교 밖 게시판(정부·재단 장학 공지 등)도 연결할 수 있어요.</p>
      <BoardForm schoolId={null} defaultCategory="scholarship" />
    </>
  );
}
