import { DAY, iso } from './campus';
import type { ContestCard } from './contest-forecast';
import type { CalendarEvent } from './ics';

export type AlertType = '공식 공지 등록' | '접수 시작' | '마감 임박';
export type DueAlert = {
  type: AlertType;
  seriesKey: string;
  contestId: string;
  // Part of the de-duplication key. A moved deadline gets a new key.
  targetDate: string;
  title: string;
  date: string | null;
  url: string | null;
};
export const DEADLINE_DAYS = 3;
const addDays = (date: string, n: number) => iso(new Date(+new Date(date) + n * DAY));

// Alerts that should exist today for one saved contest. Computed from the
// current schedule each run, so an edited schedule reschedules automatically.
export function dueAlerts(card: ContestCard, today: string): DueAlert[] {
  if (card.mode !== 'official') return [];
  const out: DueAlert[] = [];
  const base = {
    seriesKey: card.seriesKey,
    contestId: card.id,
    title: card.title,
    url: card.url,
  };
  // Announcement registered: once per announcement (its id), on any day.
  out.push({
    ...base,
    type: '공식 공지 등록',
    // Once per announcement, even if its dates are edited later.
    targetDate: card.id,
    date: card.applyStart,
  });
  if (card.applyStart && card.applyStart <= today && (!card.applyEnd || card.applyEnd >= today))
    out.push({ ...base, type: '접수 시작', targetDate: card.applyStart, date: card.applyStart });
  if (
    card.applyEnd &&
    card.applyEnd >= today &&
    addDays(card.applyEnd, -DEADLINE_DAYS) <= today
  )
    out.push({ ...base, type: '마감 임박', targetDate: card.applyEnd, date: card.applyEnd });
  return out;
}

export function calendarEvents(cards: ContestCard[]): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  for (const c of cards) {
    const where = c.url ? `원문: ${c.url}` : '원문 미확인';
    const who = c.organizer ? `주최: ${c.organizer}` : '주최: 미확인';
    if (c.mode === 'official') {
      const d = `공식 일정 · ${who}\n${where}${c.applyUrl ? `\n신청: ${c.applyUrl}` : ''}`;
      if (c.applyStart)
        events.push({ uid: `${c.id}:start:${c.applyStart}`, title: `${c.title} 접수 시작`, date: c.applyStart, kind: '공식', description: d, url: c.url });
      if (c.applyEnd)
        events.push({ uid: `${c.id}:end:${c.applyEnd}`, title: `${c.title} 접수 마감`, date: c.applyEnd, kind: '공식', description: d, url: c.url });
      if (!c.applyStart && !c.applyEnd && c.postedAt)
        events.push({ uid: `${c.id}:posted`, title: `${c.title} 공고 (접수 일정 미확인)`, date: c.postedAt, kind: '공식', description: d, url: c.url });
    } else {
      const basis = `예상 일정이며 확정이 아닙니다. 근거: ${c.evidence.map((e) => e.year).join(', ')}년 기록 ${c.evidence.length}건\n${who}\n지난 원문: ${c.url || '미확인'}`;
      const add = (w: ContestCard['start'], label: string, key: string) =>
        w &&
        events.push({
          uid: `${c.id}:${key}`,
          title: `${c.title} ${label} 예상`,
          date: w.from,
          endDate: w.to,
          kind: '예상',
          description: `${w.text}\n${basis}`,
          url: c.url,
        });
      add(c.start, '접수 시작', 'start');
      add(c.end, '접수 마감', 'end');
      if (!c.start && !c.end) add(c.posted, '공고', 'posted');
    }
  }
  return events;
}

export function alertEmail(alerts: DueAlert[], origin: string, unsubscribe: string) {
  const lines = alerts.map((a) => {
    const when =
      a.type === '마감 임박'
        ? `마감 ${a.date}`
        : a.type === '접수 시작'
          ? `접수 시작 ${a.date}`
          : a.date
            ? `접수 시작 ${a.date}`
            : '공식 공고 확인';
    return `• [${a.type}] ${a.title} (${when})${a.url ? `\n  ${a.url}` : ''}`;
  });
  const text = [
    '캠퍼스레이더에서 저장한 대회 소식이에요.',
    '',
    ...lines,
    '',
    `전체 일정 보기: ${origin}/#forecast`,
    `알림 끄기: ${unsubscribe}`,
  ].join('\n');
  const subject =
    alerts.length === 1
      ? `[캠퍼스레이더] ${alerts[0].type}: ${alerts[0].title}`
      : `[캠퍼스레이더] 관심 대회 소식 ${alerts.length}건`;
  return { subject, text };
}

// Email delivery through Resend (https://resend.com/docs/api-reference/emails/send-email).
// Needs RESEND_API_KEY and ALERT_FROM_EMAIL site secrets.
export type MailEnv = { RESEND_API_KEY?: string; ALERT_FROM_EMAIL?: string };
export function mailConfigured(env: MailEnv) {
  return !!(env.RESEND_API_KEY && env.ALERT_FROM_EMAIL);
}
export async function sendMail(
  env: MailEnv,
  to: string,
  mail: { subject: string; text: string },
  fetcher: typeof fetch = fetch,
) {
  if (!mailConfigured(env)) return { ok: false, error: '이메일 발송 설정 없음' };
  const r = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: env.ALERT_FROM_EMAIL, to: [to], subject: mail.subject, text: mail.text }),
    signal: AbortSignal.timeout(10000),
  });
  return r.ok ? { ok: true, error: null } : { ok: false, error: `발송 실패 ${r.status}` };
}
