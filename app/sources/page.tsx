import { listManual, visibleSources } from '@/lib/db.ts';
import { myId } from '@/lib/me.ts';
import { PERSONAL } from '@/lib/policy.ts';
import { EXTERNAL_LINKS } from '@/lib/schools.ts';
import { ensureDefaults } from '@/lib/setup.ts';
import { CATEGORIES, type Category } from '@/lib/text.ts';
import { addManual, removeManual, runCollect } from '../actions.ts';
import { BoardForm, Slots, SourceList } from '../boards.tsx';
import { AdminOnly, Chip, Flash, ymd } from '../ui.tsx';
import { isAdmin } from '@/lib/admin.ts';

export const dynamic = 'force-dynamic';
// Reading a board's pages takes up to about 40 seconds.
export const maxDuration = 60;

export default async function SourcesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const admin = await isAdmin();
  await ensureDefaults();
  const visible = await visibleSources(await myId());
  const external = visible.filter((s) => !s.schoolId);
  const used = visible.filter((s) => s.mine).length;
  const manual = await listManual(30);

  return (
    <>
      <div className="cover">
        <div className="inner page-head">
          <h1>외부 공고</h1>
          <p>학교 밖 공모전·대외활동·장학금이에요. 학교와 상관없이 모두에게 보여요.</p>
        </div>
      </div>
      <div className="inner">
        <Flash sp={sp} />

        <section className="block">
          <h2>자주 보는 사이트</h2>
          <p className="sub">링커리어와 씽굿은 약관 때문에 자동으로 모으지 않아요. 마음에 드는 공고가 있으면 아래에 직접 등록해 주세요. 제목과 날짜, 주소만 적고 본문이나 포스터는 옮기지 마세요.</p>
          <div className="links">
            {EXTERNAL_LINKS.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noreferrer">
                <b>{l.name}</b>
                <span>{l.note}</span>
              </a>
            ))}
          </div>
        </section>

        <section className="block">
          <h2>자동으로 모으는 곳</h2>
          <p className="sub">위비티의 정부·공공기관, 공기업, 협회·재단 목록을 가장 먼저 읽고, 전체 목록은 그다음에 읽어요. 새 공고는 6시간에 한 번까지만 확인하고, 마감된 공고 목록은 사이트에 남아 있는 데까지 한 번만 거슬러 읽어요.</p>
          {admin && <form action={runCollect} style={{ marginBottom: 14 }}>
            <input type="hidden" name="from" value="/sources" />
            <button className="line">전부 지금 가져오기</button>
          </form>}
          <SourceList sources={external} from="/sources" admin={admin} />
        </section>

        <section className="block">
          <h2>공고 직접 등록</h2>
          <p className="sub">작년, 재작년 공고도 함께 등록하면 올해 일정을 예상할 수 있어요.</p>
          <AdminOnly admin={admin} what="공고 등록">
          <form action={addManual} className="grid">
            <label>공고 제목<input id="m-title" name="title" required placeholder="예: 제7회 대학생 아이디어 공모전" /></label>
            <div className="fields">
              <label>원문 주소<input id="m-url" name="url" type="url" required placeholder="https://" /></label>
              <label>
                종류
                <select id="m-category" name="category" defaultValue="contest">
                  {(Object.keys(CATEGORIES) as Category[]).map((c) => <option key={c} value={c}>{CATEGORIES[c]}</option>)}
                </select>
              </label>
            </div>
            <div className="fields">
              <label>주최<input id="m-organizer" name="organizer" /></label>
              <label>어디서 봤나요<input id="m-source" name="sourceName" placeholder="예: 링커리어" /></label>
            </div>
            <div className="fields">
              <label>게시일<input id="m-posted" name="postedAt" type="date" /></label>
              <label>접수 시작<input id="m-start" name="applyStart" type="date" /></label>
              <label>접수 마감<input id="m-end" name="applyEnd" type="date" /></label>
            </div>
            <div><button>공고 등록</button></div>
          </form>
          </AdminOnly>
        </section>

        {manual.length > 0 && (
          <section className="block">
            <h2>직접 등록한 공고</h2>
            <table className="plain">
              <thead><tr><th>공고</th><th>게시일</th><th>마감</th><th /></tr></thead>
              <tbody>
                {manual.map((p) => (
                  <tr key={p.id}>
                    <td><a href={p.url} target="_blank" rel="noreferrer">{p.title}</a><div><Chip c={p.category} /> {p.sourceName}</div></td>
                    <td>{p.postedAt ? ymd(p.postedAt) : ''}</td>
                    <td>{p.applyEnd ? ymd(p.applyEnd) : ''}</td>
                    <td>{admin && <form action={removeManual}><input type="hidden" name="id" value={p.id} /><button className="small danger">삭제</button></form>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section className="block">
          <h2>다른 게시판 연결</h2>
          <p className="sub">한국장학재단, 지자체 장학회처럼 학교 밖 게시판이나 RSS도 연결할 수 있어요.</p>
          {!admin && <Slots used={used} />}
          <BoardForm schoolId={null} defaultCategory="scholarship" admin={admin} full={!admin && used >= PERSONAL.perPerson} />
        </section>
      </div>
    </>
  );
}
