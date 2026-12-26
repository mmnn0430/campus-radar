import type { Posting } from '@/lib/db.ts';
import type { Forecast } from '@/lib/forecast.ts';
import { schoolName } from '@/lib/schools.ts';
import { addDays, CATEGORIES, daysBetween, type Category } from '@/lib/text.ts';
import { LEAD_DAYS, prepDate, savedKey } from '@/lib/view.ts';
import { eunNeun } from '@/lib/josa.ts';
import { hidePosting, toggleSaved } from './actions.ts';

const WD = ['일', '월', '화', '수', '목', '금', '토'];
export const md = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z');
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${WD[d.getUTCDay()]})`;
};
export const ymd = (iso: string) => iso.replaceAll('-', '.');

export function Chip({ c }: { c: Category }) {
  return (
    <span className="chip">
      <i className={`c-${c}`} />
      {CATEGORIES[c]}
    </span>
  );
}

const STEADY = { high: '해마다 거의 같은 날', medium: '해마다 비슷한 시기', low: '해마다 시기가 달라요' } as const;

/** A small button that hides a recurring notice and comes back to the same page. */
export function HideButton({ seriesKey, title, back }: { seriesKey: string; title: string; back: string }) {
  return (
    <form action={hidePosting} className="hide">
      <input type="hidden" name="key" value={seriesKey} />
      <input type="hidden" name="back" value={back} />
      <button className="x" aria-label={`${title} 숨기기`}>숨기기</button>
    </form>
  );
}

/** Saves a notice to 관심 공고, or takes it off. Kept by series so a forecast carries over. */
export function SaveButton({ seriesKey, schoolId, title, url, back, on }: { seriesKey: string; schoolId: string | null; title: string; url: string; back: string; on: boolean }) {
  return (
    <form action={toggleSaved} className="save">
      <input type="hidden" name="key" value={seriesKey} />
      <input type="hidden" name="school" value={schoolId ?? ''} />
      <input type="hidden" name="title" value={title} />
      <input type="hidden" name="url" value={url} />
      <input type="hidden" name="back" value={back} />
      {on && <input type="hidden" name="on" value="1" />}
      <button className={`x${on ? ' on' : ''}`} aria-pressed={on} aria-label={`${title} ${on ? '관심 해제' : '관심 등록'}`}>
        {on ? '♥ 관심' : '♡ 관심'}
      </button>
    </form>
  );
}

/** One forecast as a row: when to start, what it is, when it should open. */
export function PrepRow({ f, today, back, saved }: { f: Forecast; today: string; back: string; saved?: Set<string> }) {
  const prep = prepDate(f);
  const ongoing = f.start <= today && today <= f.end;
  const toPrep = daysBetween(today, prep);
  const toOpen = daysBetween(today, f.start);
  const what = f.basis === 'posted' ? '공고가' : '마감이';
  return (
    <li className={f.late ? 'late' : undefined}>
      {f.late ? (
        <div className="dnum now">
          확인
          <small>예상 기간이 지났어요</small>
        </div>
      ) : ongoing ? (
        <div className="dnum now">
          지금
          <small>{f.basis === 'posted' ? '공고' : '마감'} 예상 기간이에요</small>
        </div>
      ) : toPrep <= 0 ? (
        <div className="dnum now">
          준비
          <small>지금 시작하세요</small>
        </div>
      ) : (
        <div className="dnum">
          {toPrep}일
          <small>뒤 준비 시작 · {md(prep)}</small>
        </div>
      )}
      <div className="what">
        <Chip c={f.category} />
        <span className="from">{f.schoolId ? schoolName(f.schoolId) + ' ' : ''}{f.sourceName}</span>
        <h3>{f.title}</h3>
        <span className={`steady ${f.confidence}`}>{STEADY[f.confidence]}</span>
        <details className="proof">
          <summary>지난 {f.history.length}번의 공고 보기</summary>
          <ol>
            {f.history.map((h) => (
              <li key={h.date + h.url}>
                <time dateTime={h.date}>{ymd(h.date)}</time>
                <a href={h.url} target="_blank" rel="noreferrer">{h.title}</a>
                {h.applyEnd && f.basis === 'posted' ? ` (마감 ${ymd(h.applyEnd)})` : ''}
              </li>
            ))}
          </ol>
        </details>
      </div>
      <div className="window">
        <b>{md(f.start)} ~ {md(f.end)}</b>
        <div>{f.late ? '이 기간에 올라왔어야 하는데 아직 공고를 못 찾았어요. 게시판을 직접 확인해 보세요.' : `${what} 올라올 것으로 예상`}</div>
        {!f.late && toOpen > 0 && <div className="lead">예상 공고까지 {toOpen}일 · {eunNeun(CATEGORIES[f.category])} {LEAD_DAYS[f.category]}일 전부터 준비</div>}
        {f.deadline && <div>마감은 {md(f.deadline)} 전후</div>}
        <div className="acts">
          <SaveButton seriesKey={f.seriesKey} schoolId={f.schoolId} title={f.title} url={f.history[0]?.url ?? ''} back={back} on={!!saved?.has(savedKey(f.seriesKey, f.schoolId))} />
          <HideButton seriesKey={f.seriesKey} title={f.title} back={back} />
        </div>
      </div>
    </li>
  );
}

export function OpenTable({ items, today, back, saved }: { items: Posting[]; today: string; back: string; saved?: Set<string> }) {
  return (
    <table className="open">
      <thead>
        <tr><th>남은 날</th><th>공고</th><th>마감</th><th><span className="sr">관심 등록과 숨기기</span></th></tr>
      </thead>
      <tbody>
        {items.map((p) => {
          const left = daysBetween(today, p.applyEnd!);
          return (
            <tr key={p.id}>
              <td className={`d${left <= 7 ? ' soon' : ''}`}>{left === 0 ? '오늘' : `D-${left}`}</td>
              <td className="t">
                <a href={p.url} target="_blank" rel="noreferrer">{p.title}</a>
                <div><Chip c={p.category} /> {p.organizer || p.sourceName}</div>
              </td>
              <td className="when">{md(p.applyEnd!)}</td>
              <td className="x">
                <div className="acts">
                  <SaveButton seriesKey={p.seriesKey} schoolId={p.schoolId} title={p.title} url={p.url} back={back} on={!!saved?.has(savedKey(p.seriesKey, p.schoolId))} />
                  <HideButton seriesKey={p.seriesKey} title={p.title} back={back} />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * Twelve months from this month: each forecast is a highlighter stroke over
 * its expected window, each known deadline a pin.
 */
export function Ribbon({ forecasts, open, today }: { forecasts: Forecast[]; open: Posting[]; today: string }) {
  const from = today.slice(0, 8) + '01';
  const [y, m] = from.split('-').map(Number);
  const to = `${y + 1}-${String(m).padStart(2, '0')}-01`;
  const span = daysBetween(from, to);
  const pct = (iso: string) => Math.min(Math.max((daysBetween(from, iso) / span) * 100, 0), 100);
  const months = Array.from({ length: 12 }, (_, i) => ((m - 1 + i) % 12) + 1);
  type Lane = { key: string; name: string; c: Category; stroke?: [number, number]; pin?: number };
  const lanes: Lane[] = [
    ...forecasts
      .filter((f) => f.start < to)
      .map((f) => ({ key: 'f' + f.seriesKey + f.schoolId, name: f.title, c: f.category, stroke: [pct(f.start), pct(f.end)] as [number, number], pin: f.deadline ? pct(f.deadline) : undefined })),
    ...open.filter((p) => p.applyEnd! < to).map((p) => ({ key: 'p' + p.id, name: p.title, c: p.category, pin: pct(p.applyEnd!) })),
  ].slice(0, 9);
  const t = pct(today);
  return (
    <div className="ribbon">
      <div className="ribbon-head">
        <h2>앞으로 12개월</h2>
        <span>색 띠는 예상 공고 기간, 동그라미는 마감일</span>
      </div>
      {lanes.length ? (
        <>
          <div className="months" aria-hidden>
            <span />
            {months.map((mo, i) => (
              <span key={i} className={mo === 1 ? 'y' : undefined}>{mo === 1 ? `'${String(y + (m === 1 ? 0 : 1)).slice(2)}` : mo}<small>{mo === 1 ? '년 1월' : '월'}</small></span>
            ))}
          </div>
          <div className="lanes">
            {lanes.map((l, i) => (
              <div className="lane" key={l.key}>
                <div className="lane-name" title={l.name}>{l.name}</div>
                <div className="track">
                  {l.stroke && (
                    <span className={`stroke c-${l.c}`} style={{ left: `${l.stroke[0]}%`, width: `${Math.max(l.stroke[1] - l.stroke[0], 1.5)}%` }} />
                  )}
                  {l.pin !== undefined && <span className="pin" style={{ left: `${l.pin}%` }} />}
                  <span className={`today${i === 0 ? ' label' : ''}`} style={{ left: `${t}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="key">
            {(Object.keys(CATEGORIES) as Category[])
              .filter((c) => lanes.some((l) => l.c === c))
              .map((c) => (
                <span key={c}><i className={`c-${c}`} />{CATEGORIES[c]}</span>
              ))}
            <span><i className="p" />마감일</span>
          </div>
        </>
      ) : (
        <p className="ribbon-empty">아직 그릴 일정이 없어요. 게시판을 연결하고 공고를 모으면 여기에 1년 일정이 채워져요.</p>
      )}
    </div>
  );
}

export function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === 'string' ? sp.ok : null;
  const err = typeof sp.err === 'string' ? sp.err : null;
  if (!ok && !err) return null;
  return (
    <p className={`flash ${err ? 'err' : 'ok'}`} role="status">
      {err || ok}
    </p>
  );
}

/** Shows admin controls, or a pointer to the admin page for everyone else. */
export function AdminOnly({ admin, children, what }: { admin: boolean; children: React.ReactNode; what: string }) {
  if (admin) return <>{children}</>;
  return (
    <p className="blank">
      {eunNeun(what)} 관리자만 할 수 있어요. <a href="/admin">관리자 로그인</a>
    </p>
  );
}
