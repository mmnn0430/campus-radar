import Link from 'next/link';
import { isAdmin } from '@/lib/admin.ts';
import { EVERYONE, mutedWords } from '@/lib/db.ts';
import { myId } from '@/lib/me.ts';
import { currentSchool, visiblePostings } from '@/lib/view.ts';
import { addMutedWord, removeMutedWord, showPosting } from '../actions.ts';
import { Chip, Flash, ymd } from '../ui.tsx';

export const dynamic = 'force-dynamic';

const PER_GROUP = 60;

export default async function HiddenPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const [school, owner, admin] = await Promise.all([currentSchool(), myId(), isAdmin()]);
  const [{ hidden }, mine, everyone] = await Promise.all([
    visiblePostings(school, owner),
    owner ? mutedWords(owner) : Promise.resolve([] as string[]),
    mutedWords(EVERYONE),
  ]);
  const words = admin ? everyone : mine;

  // One row per recurring notice, newest first, grouped by why it is hidden.
  const groups = new Map<string, typeof hidden>();
  const seen = new Set<string>();
  for (const h of [...hidden].sort((a, b) => (dateOf(b.p) ?? '').localeCompare(dateOf(a.p) ?? ''))) {
    if (seen.has(h.p.seriesKey)) continue;
    seen.add(h.p.seriesKey);
    if (!groups.has(h.why.reason)) groups.set(h.why.reason, []);
    groups.get(h.why.reason)!.push(h);
  }

  return (
    <>
      <div className="cover">
        <div className="inner page-head">
          <h1>숨긴 공고</h1>
          <p>광고, 대학생 대상이 아닌 공고, 교직원 채용, 학교 행정 공지는 자동으로 숨겨요. 잘못 숨겨진 공고는 다시 보이게 할 수 있어요.</p>
        </div>
      </div>
      <div className="inner">
        <Flash sp={sp} />

        <section className="block">
          <h2>단어로 숨기기</h2>
          <p className="sub">
            {admin
              ? '여기 적은 단어가 제목에 있는 공고는 모든 사람에게 숨겨요.'
              : '여기 적은 단어가 제목에 있는 공고는 이 브라우저에서 숨겨요.'}
          </p>
          <form action={addMutedWord} className="fields mute">
            <label>
              숨길 단어
              <input id="word" name="word" required minLength={2} maxLength={20} placeholder="예: 서포터즈, 사진, 영상" />
            </label>
            <div><button>단어 추가</button></div>
          </form>
          {words.length > 0 && (
            <ul className="words">
              {words.map((w) => (
                <li key={w}>
                  <span>{w}</span>
                  <form action={removeMutedWord}>
                    <input type="hidden" name="word" value={w} />
                    <button className="x" aria-label={`${w} 단어 숨기기 풀기`}>풀기</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          {!admin && everyone.length > 0 && <p className="hint">관리자가 모두에게 숨긴 단어: {everyone.join(', ')}</p>}
        </section>

        <section className="block">
          <h2>숨긴 공고 {seen.size}개</h2>
          <p className="sub">
            {admin ? '"다시 보기"를 누르면 모든 사람에게 다시 보여요.' : '"다시 보기"를 누르면 이 브라우저에서 다시 보여요.'}{' '}
            숨기고 싶은 공고는 <Link href="/">예상 일정</Link>에서 공고 옆 "숨기기"를 누르세요.
          </p>
          {groups.size === 0 && <p className="blank">숨긴 공고가 없어요.</p>}
          {[...groups.entries()].map(([reason, items]) => (
            <details key={reason} className="hidden-group" open={groups.size === 1}>
              <summary>
                <b>{reason}</b> <span>{items.length}개</span>
              </summary>
              <ul className="hidden-list">
                {items.slice(0, PER_GROUP).map(({ p }) => (
                  <li key={p.id}>
                    <div>
                      <a href={p.url} target="_blank" rel="noreferrer">{p.title}</a>
                      <div className="meta"><Chip c={p.category} /> {p.organizer || p.sourceName}{dateOf(p) ? `, ${ymd(dateOf(p)!)}` : ''}</div>
                    </div>
                    <form action={showPosting}>
                      <input type="hidden" name="key" value={p.seriesKey} />
                      <input type="hidden" name="back" value="/hidden" />
                      <button className="small quiet">다시 보기</button>
                    </form>
                  </li>
                ))}
              </ul>
              {items.length > PER_GROUP && <p className="hint">최근 {PER_GROUP}개만 보여요.</p>}
            </details>
          ))}
        </section>
      </div>
    </>
  );
}

function dateOf(p: { postedAt: string | null; applyStart: string | null; applyEnd: string | null }) {
  return p.postedAt ?? p.applyStart ?? p.applyEnd;
}
