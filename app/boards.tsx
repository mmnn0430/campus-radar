import type { Source } from '@/lib/db.ts';
import { CATEGORIES, type Category } from '@/lib/text.ts';
import { addBoard, deleteSource, runCollect, toggleSource } from './actions.ts';

export function SourceTable({ sources, from }: { sources: Source[]; from: string }) {
  if (!sources.length) return <p className="empty">연결된 게시판이 없어요.</p>;
  return (
    <div className="wrap">
      <table className="list">
        <thead>
          <tr><th>이름</th><th>분류</th><th>최근 수집</th><th></th></tr>
        </thead>
        <tbody>
          {sources.map((s) => (
            <tr key={s.id}>
              <td>
                <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a>
                <div className="small muted">{s.kind === 'rss' ? 'RSS' : s.kind === 'wevity' ? '위비티' : '게시판 목록'} · {s.pages}쪽{s.enabled ? '' : ' · 꺼짐'}</div>
              </td>
              <td>{CATEGORIES[s.category]}</td>
              <td className="small">
                {s.lastRunAt ? new Date(s.lastRunAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '아직 안 함'}
                {s.lastStatus && <div className={s.lastStatus.startsWith('실패') ? 'conf low' : 'muted'}>{s.lastStatus}</div>}
              </td>
              <td>
                <div className="actions">
                  <form action={runCollect} className="inline">
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="from" value={from} />
                    <button className="sm ghost">지금 수집</button>
                  </form>
                  <form action={toggleSource} className="inline">
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="enabled" value={s.enabled ? '0' : '1'} />
                    <button className="sm ghost">{s.enabled ? '끄기' : '켜기'}</button>
                  </form>
                  <form action={deleteSource} className="inline">
                    <input type="hidden" name="id" value={s.id} />
                    <button className="sm danger">삭제</button>
                  </form>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BoardForm({ schoolId, defaultCategory = 'etc' }: { schoolId: string | null; defaultCategory?: Category }) {
  return (
    <form action={addBoard} className="stack panel">
      <input type="hidden" name="schoolId" value={schoolId ?? ''} />
      <div className="row">
        <label>게시판 이름<input name="name" placeholder="예: 진로취업센터 공지" /></label>
        <label>
          종류
          <select name="category" defaultValue={defaultCategory}>
            {(Object.keys(CATEGORIES) as Category[]).map((c) => <option key={c} value={c}>{CATEGORIES[c]}</option>)}
          </select>
        </label>
      </div>
      <label>게시판 목록 주소 (또는 RSS 주소)<input name="url" type="url" required placeholder="https://..." /></label>
      <div className="row">
        <label>
          형식
          <select name="kind" defaultValue="html">
            <option value="html">게시판 목록 페이지</option>
            <option value="rss">RSS 피드</option>
          </select>
        </label>
        <label>쪽 번호 변수 (선택)<input name="pageParam" placeholder="예: page, pageIndex" /></label>
        <label>가져올 쪽 수<input name="pages" type="number" min={1} max={30} defaultValue={3} /></label>
      </div>
      <p className="small muted">
        과거 기록이 많을수록 예측이 정확해져요. 주소에서 <code>?page=2</code>처럼 쪽을 넘기는 변수 이름을 넣고 쪽 수를 늘리면 몇 년 치 공고를 한 번에 모을 수 있어요.
      </p>
      <div><button>연결하고 바로 수집</button></div>
    </form>
  );
}
