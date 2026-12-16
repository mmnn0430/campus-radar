// RFC 5545 calendar export. Date-only announcements become all-day events;
// times are written in Asia/Seoul with an explicit VTIMEZONE.
export type CalendarEvent = {
  uid: string;
  title: string;
  date: string; // YYYY-MM-DD
  time?: string | null; // HH:MM, Korea time
  // Multi-day all-day span (inclusive end date).
  endDate?: string | null;
  kind: '예상' | '공식';
  description: string;
  url: string | null;
};
const escape = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const compact = (date: string) => date.replaceAll('-', '');
const nextDay = (date: string) => {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
// Lines longer than 75 octets are folded (continuation starts with a space).
function fold(line: string) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join('\r\n ');
}
export function buildCalendar(events: CalendarEvent[], stamp = new Date()) {
  const dtstamp = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CampusRadar//Contest Calendar//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:캠퍼스레이더 관심 대회',
    'X-WR-TIMEZONE:Asia/Seoul',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Seoul',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0900',
    'TZOFFSETTO:+0900',
    'TZNAME:KST',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@campus-radar`, `DTSTAMP:${dtstamp}`);
    if (e.time) {
      const t = e.time.replace(':', '') + '00';
      lines.push(
        `DTSTART;TZID=Asia/Seoul:${compact(e.date)}T${t}`,
        `DURATION:PT30M`,
      );
    } else {
      lines.push(
        `DTSTART;VALUE=DATE:${compact(e.date)}`,
        `DTEND;VALUE=DATE:${compact(nextDay(e.endDate || e.date))}`,
      );
    }
    lines.push(
      `SUMMARY:${escape(`[${e.kind}] ${e.title}`)}`,
      `DESCRIPTION:${escape(e.description)}`,
      `CATEGORIES:${e.kind === '공식' ? '공식 일정' : '예상 일정'}`,
      `STATUS:${e.kind === '공식' ? 'CONFIRMED' : 'TENTATIVE'}`,
      'TRANSP:TRANSPARENT',
    );
    if (e.url) lines.push(`URL:${e.url}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
