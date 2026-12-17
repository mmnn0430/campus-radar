import type { Source } from '@/lib/db.ts';
import { CATEGORIES, type Category } from '@/lib/text.ts';
import { PERSONAL } from '@/lib/policy.ts';
import { RECENT_PAGES } from '@/lib/collect.ts';
import { addBoard, deleteSource, runCollect, shareBoard, toggleSource } from './actions.ts';

const KIND = { rss: 'RSS', wevity: '위비티 목록', html: '게시판 목록' } as const;
const when = (iso: string) =>
  new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/** How far a board is read: past pages once, then the first pages daily. */
function depth(s: Source) {
  const recent = Math.min(s.pages, RECENT_PAGES);
  if (s.pages <= RECENT_PAGES || s.historyDone) return `매일 앞 ${recent}쪽 확인`;
  return `지난 기록 읽는 중(${s.backfillPage ? s.backfillPage - 1 : recent}쪽까지)`;
}

export type ListedSource = Source & { mine?: boolean; owners?: number };

export function SourceList({ sources, from, admin }: { sources: ListedSource[]; from: string; admin: boolean }) {
  if (!sources.length) return <p className="blank">아직 연결한 게시판이 없어요.</p>;
  return (
    <ul className="sources">
      {sources.map((s) => {
        const canFetch = admin || s.mine;
        return (
          <li key={s.id} className={[s.enabled ? '' : 'off', s.shared ? '' : 'own'].join(' ').trim() || undefined}>
            <div>
              <span className="chip"><i className={`c-${s.category}`} />{CATEGORIES[s.category]}</span>{' '}
              <a className="name" href={s.url} target="_blank" rel="noreferrer">{s.name}</a>
              {!s.shared && (
                <span className="who">
                  {admin ? `개인 게시판, ${s.owners ?? 0}명이 연결` : s.owners && s.owners > 1 ? `나만 보기, ${s.owners - 1}명도 연결함` : '나만 보기'}
                </span>
              )}
              <div className="meta">
                {KIND[s.kind]}, {depth(s)}{s.enabled ? '' : ', 꺼 둠'}
                {', '}
                {s.lastRunAt ? `${when(s.lastRunAt)} 확인` : '아직 확인 안 함'}
              </div>
              {s.lastStatus && <div className={`meta${s.lastStatus.startsWith('실패') ? ' fail' : ''}`}>{s.lastStatus}</div>}
            </div>
            {canFetch && <div className="row-actions">
              <form action={runCollect} className="inline">
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="from" value={from} />
                <button className="small line">지금 가져오기</button>
              </form>
              {admin && !s.shared && <form action={shareBoard} className="inline">
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="from" value={from} />
                <button className="small quiet">모두에게 열기</button>
              </form>}
              {admin && <form action={toggleSource} className="inline">
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="enabled" value={s.enabled ? '0' : '1'} />
                <button className="small quiet">{s.enabled ? '끄기' : '켜기'}</button>
              </form>}
              <form action={deleteSource} className="inline">
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="from" value={from} />
                <button className="small danger">{admin ? '삭제' : '빼기'}</button>
              </form>
            </div>}
          </li>
        );
      })}
    </ul>
  );
}

/** How many of a person's board slots are used, drawn as planner boxes. */
export function Slots({ used }: { used: number }) {
  const total = PERSONAL.perPerson;
  return (
    <div className="slots" role="img" aria-label={`내 게시판 ${total}개 중 ${used}개 사용`}>
      <span className="boxes" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => <i key={i} className={i < used ? 'on' : undefined} />)}
      </span>
      <span>
        <b>내 게시판 {used}/{total}</b>
        {used >= total ? ' 다 찼어요. 안 보는 게시판을 빼면 새로 연결할 수 있어요.' : ' 연결한 게시판의 공고는 이 브라우저에서 나에게만 보여요.'}
      </span>
    </div>
  );
}

export function BoardForm({ schoolId, defaultCategory = 'etc', admin, full = false }: { schoolId: string | null; defaultCategory?: Category; admin: boolean; full?: boolean }) {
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
          <label>읽을 쪽 수<input id="board-pages" name="pages" type="number" min={1} max={admin ? 30 : PERSONAL.maxPages} defaultValue={3} /></label>
        </div>
        <p className="hint" style={{ marginTop: 8 }}>
          게시판 2쪽으로 넘겼을 때 주소에 붙는 이름(예: <b>?page=2</b>의 page)을 넣고 쪽 수를 늘리면, 몇 년 치 공고를 한 번에 모아 바로 예상할 수 있어요.
        </p>
      </details>
      <div>
        <button disabled={full}>{admin ? '모두에게 연결하고 공고 가져오기' : '내 게시판으로 연결하기'}</button>
      </div>
      {!admin && (
        <p className="hint">
          학교 홈페이지처럼 누구나 볼 수 있는 게시판만 연결돼요. 로그인해야 보이는 게시판, 자동 수집을 막아 둔 사이트는 연결되지 않아요.
        </p>
      )}
    </form>
  );
}
