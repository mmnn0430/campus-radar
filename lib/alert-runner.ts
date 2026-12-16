import type { DB } from './contest-store';
import type { ContestCard } from './contest-forecast';
import { alertEmail, dueAlerts, mailConfigured, sendMail, type DueAlert, type MailEnv } from './alerts';

export type AlertRunReport = {
  configured: boolean;
  users: number;
  due: number;
  sent: number;
  skippedDuplicate: number;
  failed: number;
  errors: string[];
};

export async function runAlerts(
  db: DB,
  env: MailEnv,
  cards: ContestCard[],
  firstSeen: Map<string, string>,
  today: string,
  origin: string,
  fetcher: typeof fetch = fetch,
  now = new Date().toISOString(),
): Promise<AlertRunReport> {
  const report: AlertRunReport = {
    configured: mailConfigured(env),
    users: 0,
    due: 0,
    sent: 0,
    skippedDuplicate: 0,
    failed: 0,
    errors: [],
  };
  const rows = (
    await db
      .prepare(
        `SELECT s.user_id, s.series_key, s.created_at, a.email, a.token
         FROM saved_contests s JOIN alert_settings a ON a.user_id=s.user_id
         WHERE a.enabled=1 AND a.email IS NOT NULL`,
      )
      .all<{ user_id: string; series_key: string; created_at: string; email: string; token: string }>()
  ).results;
  const byUser = new Map<string, typeof rows>();
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) || []), r]);
  report.users = byUser.size;
  for (const [user, saved] of byUser) {
    const sent = new Set(
      (
        await db
          .prepare('SELECT series_key,type,target_date FROM alert_log WHERE user_id=?')
          .bind(user)
          .all<{ series_key: string; type: string; target_date: string }>()
      ).results.map((x) => `${x.series_key}|${x.type}|${x.target_date}`),
    );
    const due: DueAlert[] = [];
    for (const s of saved)
      for (const card of cards.filter((c) => c.seriesKey === s.series_key))
        for (const a of dueAlerts(card, today)) {
          // "Official notice" only when it appeared after the user saved it.
          const seen = firstSeen.get(card.id) || card.postedAt || '';
          if (a.type === '공식 공지 등록' && seen && seen.slice(0, 10) < s.created_at.slice(0, 10))
            continue;
          if (sent.has(`${a.seriesKey}|${a.type}|${a.targetDate}`)) {
            report.skippedDuplicate++;
            continue;
          }
          sent.add(`${a.seriesKey}|${a.type}|${a.targetDate}`);
          due.push(a);
        }
    report.due += due.length;
    if (!due.length || !report.configured) continue;
    const mail = alertEmail(due, origin, `${origin}/api/alerts?unsubscribe=${saved[0].token}`);
    const result = await sendMail(env, saved[0].email, mail, fetcher);
    if (!result.ok) {
      report.failed += due.length;
      report.errors.push(result.error || '발송 실패');
      continue;
    }
    for (const a of due)
      await db
        .prepare(
          'INSERT OR IGNORE INTO alert_log (user_id,series_key,type,target_date,contest_id,status,sent_at) VALUES (?,?,?,?,?,?,?)',
        )
        .bind(user, a.seriesKey, a.type, a.targetDate, a.contestId, 'sent', now)
        .run();
    report.sent += due.length;
  }
  return report;
}
