import type { Posting } from '@/lib/db.ts';
import type { Forecast } from '@/lib/forecast.ts';
import type { MajorStatus } from '@/lib/view.ts';
import { schoolName } from '@/lib/schools.ts';
import { addDays, CATEGORIES, daysBetween, type Category } from '@/lib/text.ts';
import { ORG_LABEL, orgKind } from '@/lib/orgs.ts';
import { LEAD_DAYS, notYetOpen, prepDate, savedKey } from '@/lib/view.ts';
import { eunNeun } from '@/lib/josa.ts';
import { majorKey } from '@/lib/majors.ts';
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

/** What a forecast window is about. */
export const expects = (f: Forecast) => (f.basis === 'deadline' ? '마감' : f.opens ? '접수 시작' : '공고');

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

/** A stable, short id for a row, so the radar can point at it. */
export const rowId = (kind: 'f' | 'p', key: string) => {
  let h = 5381;
  for (const ch of key) h = ((h << 5) + h + ch.charCodeAt(0)) | 0;
  return `${kind}-${(h >>> 0).toString(36)}`;
};

/** One forecast as a row: when to start, what it is, and the past years it rests on. */
export function PrepRow({ f, today, back, saved, anchor }: { f: Forecast; today: string; back: string; saved?: Set<string>; anchor?: boolean }) {
  const prep = prepDate(f);
  const ongoing = f.start <= today && today <= f.end;
  const toPrep = daysBetween(today, prep);
  const toOpen = daysBetween(today, f.start);
  return (
    <li className={f.late ? 'late' : undefined} id={anchor ? rowId('f', f.seriesKey + f.schoolId) : undefined}>
      {f.late ? (
        <div className="dnum now">
          확인
          <small>예상 기간이 지났어요</small>
        </div>
      ) : ongoing ? (
        <div className="dnum now">
          지금
          <small>{expects(f)} 예상 기간이에요</small>
        </div>
      ) : toPrep <= 0 ? (
        <div className="dnum now">
          준비
          <small>지금 시작하세요</small>
        </div>
      ) : (
        <div className="dnum">
          {toPrep}일 뒤
          <small>{md(prep)}부터 준비</small>
        </div>
      )}
      <div className="what">
        <p className="meta">
          <Chip c={f.category} />
          <span className="from">{f.schoolId ? schoolName(f.schoolId) + ' ' : ''}{f.organizer ?? f.sourceName}</span>
        </p>
        <h3>{f.title}</h3>
        <p className="window">
          <b>{md(f.start)} ~ {md(f.end)}</b>{' '}
          {f.late ? '이 기간에 올라왔어야 하는데 아직 공고를 못 찾았어요. 게시판을 직접 확인해 보세요.' : f.basis === 'deadline' ? '이 기간에 마감할 것으로 예상해요.' : f.opens ? '이 기간에 접수를 시작할 것으로 예상해요.' : '공고가 올라올 것으로 예상해요.'}
          {f.deadline && <> 마감은 {md(f.deadline)} 전후예요.</>}
        </p>
        {!f.late && toOpen > 0 && <p className="lead">예상 기간까지 {toOpen}일 남았어요. {eunNeun(CATEGORIES[f.category])} {LEAD_DAYS[f.category]}일 전부터 준비하도록 잡았어요.</p>}
        <div className="acts">
          <SaveButton seriesKey={f.seriesKey} schoolId={f.schoolId} title={f.title} url={f.history[0]?.url ?? ''} back={back} on={!!saved?.has(savedKey(f.seriesKey, f.schoolId))} />
          <HideButton seriesKey={f.seriesKey} title={f.title} back={back} />
        </div>
      </div>
      <div className="trace">
        <Trace f={f} today={today} />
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
    </li>
  );
}

/**
 * Past years laid over one another on the same few weeks of the calendar:
 * each year's notice as an ink tick (with its application period when known),
 * then the expected window in blue. Today is the red hairline.
 */
export function Trace({ f, today }: { f: Forecast; today: string }) {
  const W = 300, L = 36, ROW = 15, TOP = 17;
  // Where a past date falls in this cycle, in days from the expected start.
  const cyc = (iso: string) => ((((daysBetween(f.start, iso) % 365) + 365 + 182) % 365) - 182);
  const hist = [...f.history].sort((a, b) => a.date.localeCompare(b.date)).slice(-4).map((h) => {
    const a = cyc(h.date);
    return { yy: h.date.slice(2, 4), a, b: h.applyEnd && f.basis === 'posted' ? a + daysBetween(h.date, h.applyEnd) : null };
  });
  const len = daysBetween(f.start, f.end);
  const lead = daysBetween(prepDate(f), f.start);
  const dl = f.deadline ? daysBetween(f.start, f.deadline) : null;
  let lo = Math.min(-lead, ...hist.map((h) => h.a)) - 5;
  let hi = Math.max(len, dl ?? 0, ...hist.map((h) => h.b ?? h.a)) + 5;
  if (hi - lo < 56) {
    const mid = (hi + lo) / 2;
    lo = mid - 28;
    hi = mid + 28;
  }
  const x = (d: number) => L + ((d - lo) / (hi - lo)) * (W - L - 4);
  const H = TOP + (hist.length + 1) * ROW + 3;
  const months: { d: number; m: number }[] = [];
  for (let d = Math.ceil(lo); d <= hi; d++) {
    const iso = addDays(f.start, d);
    if (iso.endsWith('-01')) months.push({ d, m: Number(iso.slice(5, 7)) });
  }
  const now = daysBetween(f.start, today);
  const rowY = (i: number) => TOP + i * ROW + ROW / 2;
  const fy = rowY(hist.length);
  return (
    <svg className="strip" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`지난 ${hist.length}번의 공고 날짜와 예상 기간을 겹쳐 본 그림`}>
      {months.map((mo) => (
        <g key={mo.d} className="grid">
          <line x1={x(mo.d)} x2={x(mo.d)} y1={TOP - 4} y2={H} />
          <text x={x(mo.d) + 3} y={10}>{mo.m}월</text>
        </g>
      ))}
      {hist.map((h, i) => (
        <g key={i} className="past">
          <text x={0} y={rowY(i) + 4}>{`'${h.yy}`}</text>
          {h.b !== null && <line className="span" x1={x(h.a)} x2={x(h.b)} y1={rowY(i)} y2={rowY(i)} />}
          <line x1={x(h.a)} x2={x(h.a)} y1={rowY(i) - 5} y2={rowY(i) + 5} />
        </g>
      ))}
      <g className="next">
        <text x={0} y={fy + 4}>예상</text>
        {lead > 0 && <line className="prep" x1={x(-lead)} x2={x(0)} y1={fy} y2={fy} />}
        <rect x={x(0)} y={fy - 4.5} width={Math.max(x(len) - x(0), 3)} height={9} rx={1.5} />
        {dl !== null && <line x1={x(dl)} x2={x(dl)} y1={fy - 6} y2={fy + 6} />}
      </g>
      {now >= lo && now <= hi && <line className="today" x1={x(now)} x2={x(now)} y1={TOP - 4} y2={H} />}
    </svg>
  );
}

/** `org` adds what helps judge a contest run by an institution: who runs it, the prize and its own page. */
export function OpenTable({ items, today, back, saved, anchor, org }: { items: Posting[]; today: string; back: string; saved?: Set<string>; anchor?: boolean; org?: boolean }) {
  return (
    <table className="open">
      <thead>
        <tr><th>남은 날</th><th>공고</th><th>마감</th><th><span className="sr">관심 등록과 숨기기</span></th></tr>
      </thead>
      <tbody>
        {items.map((p) => {
          const left = daysBetween(today, p.applyEnd!);
          return (
            <tr key={p.id} id={anchor ? rowId('p', String(p.id)) : undefined}>
              <td className={`d${left <= 7 ? ' soon' : ''}`}>{left === 0 ? '오늘' : `D-${left}`}</td>
              <td className="t">
                <a href={p.url} target="_blank" rel="noreferrer">{p.title}</a>
                <div>
                  {org ? <OrgTag organizer={p.organizer} /> : <Chip c={p.category} />} {p.organizer || p.sourceName}
                  {notYetOpen(p, today) && <span className="tag closed">{p.applyStart ? `${md(p.applyStart)} 접수 시작` : '아직 접수 전'}</span>}
                  {org && p.prize && <span>총 상금 {p.prize}</span>}
                  {org && p.homeUrl && <a className="site" href={p.homeUrl} target="_blank" rel="noreferrer">대회 홈페이지</a>}
                </div>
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

function OrgTag({ organizer }: { organizer: string | null }) {
  const k = orgKind(organizer);
  return k ? <b className="org">{ORG_LABEL[k]}</b> : null;
}

/**
 * The listed contests on the next twelve months, one lane each: every past
 * application period as an ink line on the days it ran, the expected window as
 * a blue bar, and a call that is open now in red.
 */
export function Lanes({ items, today, back, saved }: { items: MajorStatus[]; today: string; back: string; saved: Set<string> }) {
  const from = today.slice(0, 8) + '01';
  const total = 365;
  const at = (iso: string) => ((daysBetween(from, iso) % total) + total) % total;
  const pct = (d: number) => `${((d / total) * 100).toFixed(2)}%`;
  /** Left edge and width of a period, cut at the end of the twelve months. */
  const span = (a: string, b: string, min = 0.9) => {
    const x = at(a);
    const w = Math.max(Math.min(daysBetween(a, b) + 1, total - x), 1);
    return { left: pct(x), width: `max(${pct(w)}, ${min * 4}px)` };
  };
  const [y, m] = from.split('-').map(Number);
  const months = Array.from({ length: 12 }, (_, k) => {
    const mm = ((m - 1 + k) % 12) + 1;
    return { m: mm, y: y + Math.floor((m - 1 + k) / 12), k };
  }).map((mo) => ({ ...mo, x: daysBetween(from, `${mo.y}-${String(mo.m).padStart(2, '0')}-01`) }));
  return (
    <div className="lanes">
      <div className="lane-head" aria-hidden>
        <span />
        <div className="track">
          {months.map((mo) => <i key={mo.k} className={mo.k % 3 ? 'minor' : undefined} style={{ left: pct(mo.x) }}>{mo.m}월</i>)}
        </div>
        <span />
      </div>
      <ol>
        {items.map(({ major, calls, open, forecast: f, why }) => (
          <li key={major.id} id={`m-${major.id}`}>
            <div className="who">
              <h3>{major.site ? <a href={major.site} target="_blank" rel="noreferrer">{major.name}</a> : major.name}</h3>
              <p>{major.host}</p>
              {calls.length > 0 && (
                <details className="proof">
                  <summary>지난 접수 {calls.length}번 보기</summary>
                  <ol>
                    {calls.map((c) => (
                      <li key={c.url + c.end}>
                        <time>{c.start ? `${ymd(c.start)} ~ ${c.end ? ymd(c.end).slice(5) : ''}` : `${ymd(c.end!)} 마감`}</time>
                        <a href={c.url} target="_blank" rel="noreferrer">{c.title}</a>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </div>
            <div className="track" aria-hidden style={{ '--rows': Math.max(calls.slice(0, 4).length + (f ? 1 : 0), 1) } as React.CSSProperties}>
              {months.map((mo) => <s key={mo.k} style={{ left: pct(mo.x) }} />)}
              {[...calls.slice(0, 4)].reverse().map((c, i) => {
                const live = !!open && c.end === open.applyEnd;
                return (
                  <em key={c.url + c.end} className={`${live ? 'live' : 'was'}${c.start ? '' : ' end-only'}`}
                    data-y={`'${(c.start ?? c.end!).slice(2, 4)}`}
                    style={{ ...span(c.start ?? c.end!, c.end ?? c.start!), top: `calc(${i} * var(--step) + var(--pad))` }}
                    title={`${c.title}: ${c.start ? ymd(c.start) + ' ~ ' : ''}${c.end ? ymd(c.end) : ''}`} />
                );
              })}
              {f && <em className="win" style={{ ...span(f.start < from ? from : f.start, f.end), top: `calc(${calls.slice(0, 4).length} * var(--step) + var(--pad))` }} title={`${f.title}: ${md(f.start)} ~ ${md(f.end)} ${expects(f)} 예상`} />}
              <u style={{ left: pct(daysBetween(from, today)) }} />
            </div>
            <div className="next">
              {open ? (
                <>
                  <span className="tag open">{notYetOpen(open, today) ? '접수 전' : '접수 중'}</span>
                  <b className="live">{open.applyStart && notYetOpen(open, today) ? `${md(open.applyStart)} 시작` : `${md(open.applyEnd!)} 마감`}</b>
                  <a href={open.url} target="_blank" rel="noreferrer">공고 보기</a>
                </>
              ) : f ? (
                <>
                  <b>{md(f.start)} ~ {md(f.end)}</b>
                  <small>{f.late ? '예상 기간이 지났어요. 홈페이지를 확인하세요' : `${expects(f)} 예상 (${f.start.slice(0, 4)}년)`}</small>
                </>
              ) : (
                <small className="why">{why}</small>
              )}
              <SaveButton seriesKey={majorKey(major)} schoolId={null} title={f?.title ?? major.name} url={major.site ?? calls[0]?.url ?? ''} back={back} on={saved.has(savedKey(majorKey(major), null))} />
            </div>
          </li>
        ))}
      </ol>
      <ul className="legend">
        <li><i className="k-was-line" />지난해들의 접수 기간</li>
        <li><i className="k-win" />다음 접수 예상</li>
        <li><i className="k-live-line" />지금 받는 접수</li>
        <li><i className="k-today" />오늘</li>
      </ul>
    </div>
  );
}

/** Expected calls in one line each, for places that link to the full list. */
export function NextLines({ items }: { items: Forecast[] }) {
  return (
    <ul className="next-lines">
      {items.map((f) => (
        <li key={f.seriesKey + f.schoolId}>
          <b>{md(f.start)} ~ {md(f.end)}</b>
          <span>{f.title}</span>
          <small>{f.organizer ?? f.sourceName}, {expects(f)} 예상</small>
        </li>
      ))}
    </ul>
  );
}

const ORDER: Category[] = ['contest', 'activity', 'scholarship', 'intl', 'career', 'etc'];

/** The plot symbol of a category, so the kind never rests on colour alone. */
function Shape({ c, x, y, s }: { c: Category; x: number; y: number; s: number }) {
  const h = s / 2;
  switch (c) {
    case 'contest':
      return <circle cx={x} cy={y} r={h * 0.9} />;
    case 'activity':
      return <path d={`M${x} ${y - h} L${x + h} ${y + h * 0.75} L${x - h} ${y + h * 0.75}Z`} />;
    case 'scholarship':
      return <rect x={x - h * 0.8} y={y - h * 0.8} width={h * 1.6} height={h * 1.6} />;
    case 'intl':
      return <path d={`M${x} ${y - h} L${x + h} ${y} L${x} ${y + h} L${x - h} ${y}Z`} />;
    case 'career':
      return <circle cx={x} cy={y} r={h * 0.7} fill="none" stroke="currentColor" strokeWidth={1.6} />;
    default:
      return <path d={`M${x - h * 0.7} ${y - h * 0.7} L${x + h * 0.7} ${y + h * 0.7} M${x + h * 0.7} ${y - h * 0.7} L${x - h * 0.7} ${y + h * 0.7}`} fill="none" stroke="currentColor" strokeWidth={1.6} />;
  }
}

/**
 * The year as a dial. Today points straight up and the next twelve months run
 * clockwise, so a notice that comes back every year lands on the same bearing:
 * last years' dates are ink dots, the expected window a blue arc, the weeks to
 * get ready a dashed lead-in, and every real deadline a red dot. One ring per kind.
 */
export function Radar({ forecasts, open, today, anchors, emptyText = '아직 그릴 일정이 없어요' }: { forecasts: Forecast[]; open: Posting[]; today: string; anchors: Set<string>; emptyText?: string }) {
  const C = 250, R_IN = 74, R_OUT = 190, YEAR = 365;
  const frac = (iso: string) => daysBetween(today, iso) / YEAR;
  const cyc = (iso: string) => ((((daysBetween(today, iso) % YEAR) + YEAR) % YEAR) / YEAR);
  const pt = (t: number, r: number) => {
    const a = ((t * 360 - 90) * Math.PI) / 180;
    return [C + r * Math.cos(a), C + r * Math.sin(a)] as const;
  };
  const f1 = (n: number) => n.toFixed(1);
  const arc = (t0: number, t1: number, r: number) => {
    const [x0, y0] = pt(t0, r);
    const [x1, y1] = pt(t1, r);
    return `M${f1(x0)} ${f1(y0)} A${r} ${r} 0 ${t1 - t0 > 0.5 ? 1 : 0} 1 ${f1(x1)} ${f1(y1)}`;
  };
  const radial = (t: number, r0: number, r1: number) => {
    const [x0, y0] = pt(t, r0);
    const [x1, y1] = pt(t, r1);
    return { x1: f1(x0), y1: f1(y0), x2: f1(x1), y2: f1(y1) };
  };

  const fc = forecasts.filter((f) => !f.late && f.end >= today && frac(f.start) < 1);
  const op = open.filter((p) => p.applyEnd && p.applyEnd >= today && frac(p.applyEnd) < 1).slice(0, 40);
  const cats = ORDER.filter((c) => fc.some((f) => f.category === c) || op.some((p) => p.category === c));
  const band = (R_OUT - R_IN) / Math.max(cats.length, 1);

  // Within a ring, windows that would overlap go on separate tracks (at most three).
  type Placed = { f: Forecast; tp: number; t0: number; t1: number; track: number };
  const rings = cats.map((c, i) => {
    const items = fc.filter((f) => f.category === c).map((f) => {
      const t0 = Math.max(frac(f.start), 0);
      return { f, t0, t1: Math.min(Math.max(frac(f.end), t0 + 0.005), 0.999), tp: Math.max(frac(prepDate(f)), 0), track: 0 };
    }).sort((a, b) => a.tp - b.tp);
    const ends: number[] = [];
    for (const it of items as Placed[]) {
      let k = ends.findIndex((e) => e < it.tp - 0.006);
      if (k < 0 && ends.length < 3) k = ends.push(0) - 1;
      if (k < 0) k = ends.indexOf(Math.min(...ends));
      ends[k] = it.t1;
      it.track = k;
    }
    const n = Math.max(ends.length, 1);
    const r0 = R_OUT - band * (i + 1);
    return { c, i, r0, n, items: items as Placed[], r: (k: number) => r0 + (band * (k + 1)) / (n + 1), sw: Math.min(9, (band / (n + 1)) * 0.95) };
  });

  const months: { t: number; m: number; mid: number; y: number }[] = [];
  const [ty, tm] = today.split('-').map(Number);
  for (let k = 1; k <= 12; k++) {
    const m = ((tm - 1 + k) % 12) + 1;
    const y = ty + Math.floor((tm - 1 + k) / 12);
    const iso = `${y}-${String(m).padStart(2, '0')}-01`;
    months.push({ t: frac(iso), m, y, mid: frac(`${y}-${String(m).padStart(2, '0')}-15`) });
  }
  const weeks = Array.from({ length: 52 }, (_, k) => (k * 7) / YEAR);
  const sweep = Array.from({ length: 10 }, (_, k) => k);
  const empty = !fc.length && !op.length;

  return (
    <figure className="radar">
      <svg viewBox="0 0 500 500" aria-hidden>
        <g className="dial">
          <circle cx={C} cy={C} r={R_OUT + 8} className="rim" />
          {rings.map((g) => <circle key={g.c} cx={C} cy={C} r={g.r0} />)}
          <circle cx={C} cy={C} r={R_OUT} />
          {weeks.map((t) => <line key={t} {...radial(t, R_OUT + 3, R_OUT + 8)} />)}
          {months.map((mo) => <line key={mo.m} className={mo.m === 1 ? 'jan' : undefined} {...radial(mo.t, R_IN - 10, R_OUT + 8)} />)}
        </g>
        <g className="sweep">
          {sweep.map((k) => {
            const [x0, y0] = pt(-(k + 1) * 0.012, R_OUT + 8);
            const [x1, y1] = pt(-k * 0.012, R_OUT + 8);
            return <path key={k} d={`M${C} ${C} L${f1(x0)} ${f1(y0)} A${R_OUT + 8} ${R_OUT + 8} 0 0 1 ${f1(x1)} ${f1(y1)}Z`} style={{ opacity: 0.11 - k * 0.011 }} />;
          })}
        </g>
        {months.map((mo) => {
          const [x, y] = pt(mo.mid, R_OUT + 26);
          return (
            <text key={mo.m} x={f1(x)} y={f1(y + 4)} className={`month${mo.m === 1 ? ' jan' : ''}`}>
              {mo.m === 1 ? `${mo.y}년 1월` : `${mo.m}월`}
            </text>
          );
        })}
        {rings.map((g) =>
          g.items.map((it) => {
            const r = g.r(it.track);
            const id = rowId('f', it.f.seriesKey + it.f.schoolId);
            const body = (
              <>
                <title>{`${it.f.title}: ${md(it.f.start)} ~ ${md(it.f.end)} 예상`}</title>
                {it.t0 - it.tp > 0.003 && <path className="prep" d={arc(it.tp, it.t0, r)} />}
                <path className="win" d={arc(it.t0, it.t1, r)} style={{ strokeWidth: g.sw }} />
                {it.f.history.map((h) => {
                  const [x, y] = pt(cyc(h.date), r);
                  return <circle key={h.date} className="was" cx={f1(x)} cy={f1(y)} r={1.9} />;
                })}
              </>
            );
            return (
              <g key={id} className="m" style={{ '--t': it.tp.toFixed(3) } as React.CSSProperties}>
                {anchors.has(id) ? <a href={`#${id}`} tabIndex={-1}>{body}</a> : body}
              </g>
            );
          }),
        )}
        {op.map((p) => {
          const g = rings.find((x) => x.c === p.category)!;
          const t = frac(p.applyEnd!);
          const [x, y] = pt(t, g.r0 + band / 2);
          const id = rowId('p', String(p.id));
          const dot = (
            <>
              <title>{`${p.title}: ${md(p.applyEnd!)} 마감`}</title>
              <circle cx={f1(x)} cy={f1(y)} r={4} />
            </>
          );
          return (
            <g key={p.id} className="m due" style={{ '--t': t.toFixed(3) } as React.CSSProperties}>
              {anchors.has(id) ? <a href={`#${id}`} tabIndex={-1}>{dot}</a> : dot}
            </g>
          );
        })}
        <g className="rings">
          {rings.map((g) => {
            const y = C - (g.r0 + band / 2);
            return (
              <g key={g.c}>
                <text x={C - 20} y={y + 4}>{CATEGORIES[g.c]}</text>
                <g className="sym"><Shape c={g.c} x={C - 10} y={y} s={8} /></g>
              </g>
            );
          })}
        </g>
        <line className="now" {...radial(0, R_IN - 14, R_OUT + 14)} />
        <path className="now-tip" d={`M${C - 5} ${C - R_OUT - 22} L${C + 5} ${C - R_OUT - 22} L${C} ${C - R_OUT - 13}Z`} />
        <circle cx={C} cy={C} r={R_IN - 14} className="hub" />
        <text className="hub-now" x={C} y={C - 6}>오늘</text>
        <text className="hub-label" x={C} y={C + 14}>{md(today).replace(/\(.\)/, '')}</text>
        {empty && <text className="hub-empty" x={C} y={C + R_IN + 30}>{emptyText}</text>}
      </svg>
      <figcaption>
        <p>12시 방향이 오늘이고, 시계 방향으로 앞으로 12개월이 돌아가요. 해마다 열리는 공고는 같은 자리에 다시 찍혀요.</p>
        <ul className="legend">
          <li><i className="k-win" />예상 공고 기간</li>
          <li><i className="k-prep" />준비 기간</li>
          <li><i className="k-was" />지난해 공고일</li>
          <li><i className="k-due" />접수 중 공고 마감일</li>
        </ul>
      </figcaption>
    </figure>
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
