// iCalendar feed: phone calendars subscribe to it and remind the student
// before each forecast window and each deadline.
import type { Posting } from './db.ts';
import type { Forecast } from './forecast.ts';
import { addDays, CATEGORIES } from './text.ts';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, (m) => '\\' + m).replace(/\r?\n/g, '\\n');
const d8 = (iso: string) => iso.replaceAll('-', '');
// Lines over 75 octets are folded, as the format requires.
const fold = (line: string) => {
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 73) {
      out.push(cur);
      cur = ' ';
    }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n');
};

function event(uid: string, start: string, endIncl: string, summary: string, desc: string, url: string | null, alarmDays: number) {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid}@campus-radar`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')}`,
    `DTSTART;VALUE=DATE:${d8(start)}`,
    `DTEND;VALUE=DATE:${d8(addDays(endIncl, 1))}`,
    `SUMMARY:${esc(summary)}`,
    `DESCRIPTION:${esc(desc)}`,
    ...(url ? [`URL:${url}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(summary)}`,
    `TRIGGER:-P${alarmDays}D`,
    'END:VALARM',
    'END:VEVENT',
  ];
  return lines.map(fold).join('\r\n');
}

export function buildIcs(forecasts: Forecast[], open: Posting[], leadDays: number) {
  const events = [
    ...forecasts.map((f) =>
      event(
        `f-${Buffer.from((f.schoolId ?? '') + f.seriesKey).toString('base64url')}-${f.start.slice(0, 4)}`,
        f.start,
        f.end,
        `[예상·${CATEGORIES[f.category]}] ${f.title}`,
        `${f.basis === 'deadline' ? '마감' : f.opens ? '접수 시작' : '공고'} 예상 기간 (${f.note}).\n` +
          (f.deadline ? `마감 예상: ${f.deadline}\n` : '') +
          `과거: ${f.history.map((h) => h.date).join(', ')}\n실제 일정은 원문 공고에서 확인하세요.`,
        f.history[0]?.url ?? null,
        leadDays,
      ),
    ),
    ...open.map((p) =>
      event(
        `p-${p.id}`,
        p.applyEnd!,
        p.applyEnd!,
        `[마감·${CATEGORIES[p.category]}] ${p.title}`,
        `${p.organizer || p.sourceName} 접수 마감일`,
        p.url,
        3,
      ),
    ),
  ];
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//campus-radar//KO',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:캠퍼스레이더',
    'X-WR-TIMEZONE:Asia/Seoul',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
