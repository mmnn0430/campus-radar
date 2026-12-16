// In-memory D1 stand-in for tests: applies the real migration files.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
export function memoryD1() {
  const db = new DatabaseSync(':memory:');
  const files = [
    '.openai/drizzle/0000_board_sources.sql',
    ...readdirSync('drizzle')
      .filter((f) => f.endsWith('.sql'))
      .sort()
      .map((f) => 'drizzle/' + f),
  ];
  for (const f of files)
    for (const sql of readFileSync(f, 'utf8').split('--> statement-breakpoint'))
      if (sql.trim()) db.exec(sql);
  const stmt = (sql, values = []) => ({
    bind: (...v) => stmt(sql, v),
    async run() {
      const r = db.prepare(sql).run(...values);
      return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
    async all() {
      return { results: db.prepare(sql).all(...values) };
    },
    async first() {
      return db.prepare(sql).get(...values) ?? null;
    },
  });
  return { prepare: (sql) => stmt(sql), raw: db };
}
