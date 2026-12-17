import type { Source } from '@/lib/db.ts';
import { CATEGORIES, type Category } from '@/lib/text.ts';
import { addBoard, deleteSource, runCollect, toggleSource } from './actions.ts';

const KIND = { rss: 'RSS', wevity: '위비티 목록', html: '게시판 목록' } as const;
const when = (iso: string) =>
  new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function SourceList({ sources, from, admin }: { sources: Source[]; from: string; admin: boolean }) {
  if (!sources.length) return <p className="blank">아직 연결한 게시판이 없어요.</p>;
  return (
    <ul className="sources">
      {sources.map((s) => (
        <li key={s.id} className={s.enabled ? undefined : 'off'}>
          <div>
            <span className="chip"><i className={`c-${s.category}`} />{CATEGORIES[s.category]}</span>{' '}
            <a className="name" href={s.url} target="_blank" rel="noreferrer">{s.name}</a>
            <div className="meta">
              {KIND[s.kind]}, {s.pages}쪽까지 읽기{s.enabled ? '' : ', 꺼 둠'}
              {' · '}
              {s.lastRunAt ? `${when(s.lastRunAt)} 확인` : '아직 확인 안 함'}
            </div>
            {s.lastStatus && <div className={`meta${s.lastStatus.startsWith('실패') ? ' fail' : ''}`}>{s.lastStatus}</div>}
          </div>
          {admin && <div className="row-actions">
            <form action={runCollect} className="inline">
              <input type="hidden" name="id" value={s.id} />
              <input type="hidden" name="from" value={from} />
              <button className="small line">지금 가져오기</button>
            </form>
            <form action={toggleSource} className="inline">
              <input type="hidden" name="id" value={s.id} />
              <input type="hidden" name="enabled" value={s.enabled ? '0' : '1'} />
              <button className="small quiet">{s.enabled ? '끄기' : '켜기'}</button>
            </form>
            <form action={deleteSource} className="inline">
              <input type="hidden" name="id" value={s.id} />
              <button className="small danger">삭제</button>
            </form>
          </div>}
        </li>
      ))}
    </ul>
  );
}

export function BoardForm({ schoolId, defaultCategory = 'etc' }: { schoolId: string | null; defaultCategory?: Category }) {
  return (
    <form action={addBoard} className="grid">
      <input type="hidden" name="schoolId" value={schoolId ?? ''} />
      <label>
        게시판 목록 주소
        <input id="board-url" name="url" type="url" required placeholder="https://..." />
      </label>
      <div className="fields">
        <label>이름<input id="board-name" name="name" placeholder="예: 진로취업센터 공지" /></label>
        <label>
          주로 올라오는 공고
          <select id="board-category" name="category" defaultValue={defaultCategory}>
            {(Object.keys(CATEGORIES) as Category[]).map((c) => <option key={c} value={c}>{CATEGORIES[c]}</option>)}
          </select>
        </label>
        <label>
          형식
          <select id="board-kind" name="kind" defaultValue="html">
            <option value="html">게시판 목록 페이지</option>
            <option value="rss">RSS 피드</option>
          </select>
        </label>
      </div>
      <details>
        <summary className="hint" style={{ cursor: 'pointer' }}>지난 공고를 더 많이 가져오려면</summary>
        <div className="fields" style={{ marginTop: 10 }}>
          <label>쪽 번호 변수<input id="board-page-param" name="pageParam" placeholder="예: page, pageIndex" /></label>
          <label>읽을 쪽 수<input id="board-pages" name="pages" type="number" min={1} max={30} defaultValue={3} /></label>
        </div>
        <p className="hint" style={{ marginTop: 8 }}>
          게시판 2쪽으로 넘겼을 때 주소에 붙는 이름(예: <b>?page=2</b>의 page)을 넣고 쪽 수를 늘리면, 몇 년 치 공고를 한 번에 모아 바로 예상할 수 있어요.
        </p>
      </details>
      <div><button>연결하고 공고 가져오기</button></div>
    </form>
  );
}
