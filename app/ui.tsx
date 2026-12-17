import type { Posting } from '@/lib/db.ts';
import type { Forecast } from '@/lib/forecast.ts';
import { schoolName } from '@/lib/schools.ts';
import { addDays, CATEGORIES, daysBetween, type Category } from '@/lib/text.ts';
import { LEAD_DAYS } from '@/lib/view.ts';

const WD = ['일', '월', '화', '수', '목', '금', '토'];
export const md = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z');
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${WD[d.getUTCDay()]})`;
};
export const ymd = (iso: string) => iso.replaceAll('-', '.');

export function Tag({ c }: { c: Category }) {
  return <span className={`tag ${c}`}>{CATEGORIES[c]}</span>;
}

const CONF = { high: '꾸준함', medium: '보통', low: '들쭉날쭉' } as const;

export function ForecastCard({ f, today }: { f: Forecast; today: string }) {
  const prep = addDays(f.start, -LEAD_DAYS);
  const ongoing = f.start <= today && today <= f.end;
  const what = f.basis === 'posted' ? '공고 예상' : '마감 예상';
  return (
    <article className="card">
      <div className="meta">
        <Tag c={f.category} />
        <span>{f.schoolId ? schoolName(f.schoolId) + ' · ' : ''}{f.sourceName}</span>
      </div>
      <h3>{f.title}</h3>
      <div className="when">
        {ongoing ? '지금이 ' + what + ' 시기' : `${md(f.start)} ~ ${md(f.end)}`} <small>{what}</small>
      </div>
      {f.deadline && <div className="small muted">마감은 {md(f.deadline)} 전후로 예상</div>}
      {!ongoing && (
        <div className="prep">
          {prep <= today ? '지금부터 준비하세요' : `${md(prep)}부터 준비 시작 (D-${daysBetween(today, prep)})`}
        </div>
      )}
      <div className="meta">
        <span className={`conf ${f.confidence}`}>패턴 {CONF[f.confidence]}</span>
        <span>{f.note}</span>
      </div>
      <details>
        <summary>근거: 과거 {f.history.length}번의 공고</summary>
        <ul>
          {f.history.map((h) => (
            <li key={h.year + h.url}>
              {ymd(h.date)}{' '}
              <a href={h.url} target="_blank" rel="noreferrer">
                {h.title}
              </a>
              {h.applyEnd && f.basis === 'posted' ? ` (마감 ${ymd(h.applyEnd)})` : ''}
            </li>
          ))}
        </ul>
      </details>
    </article>
  );
}

export function PostingRow({ p, today }: { p: Posting; today: string }) {
  const left = p.applyEnd ? daysBetween(today, p.applyEnd) : null;
  return (
    <article className="card">
      <div className="meta">
        <Tag c={p.category} />
        <span>{p.organizer || p.sourceName}</span>
      </div>
      <h3>
        <a href={p.url} target="_blank" rel="noreferrer">
          {p.title}
        </a>
      </h3>
      {p.applyEnd && (
        <div className="when">
          {md(p.applyEnd)} 마감 <small>{left === 0 ? '오늘 마감' : `D-${left}`}</small>
        </div>
      )}
    </article>
  );
}

export function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === 'string' ? sp.ok : null;
  const err = typeof sp.err === 'string' ? sp.err : null;
  if (!ok && !err) return null;
  return (
    <p className={`notice ${err ? 'err' : 'ok'}`} role="status">
      {err || ok}
    </p>
  );
}
