// Appends 0001 to the existing Drizzle history (never regenerates 0000).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import {
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from 'drizzle-kit/api';
import * as schema from '../db/schema.ts';
const tag = '0001_contests_alerts';
if (existsSync(`drizzle/${tag}.sql`)) throw new Error(`${tag} already exists.`);
const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8'));
const previous = JSON.parse(readFileSync('drizzle/meta/0000_snapshot.json', 'utf8'));
const next = await generateSQLiteDrizzleJson(schema, previous.id);
const statements = await generateSQLiteMigration(previous, next);
writeFileSync(`drizzle/${tag}.sql`, statements.join('\n--> statement-breakpoint\n'));
writeFileSync('drizzle/meta/0001_snapshot.json', JSON.stringify(next, null, 2) + '\n');
journal.entries.push({ idx: 1, version: next.version, when: Date.now(), tag, breakpoints: true });
writeFileSync('drizzle/meta/_journal.json', JSON.stringify(journal, null, 2) + '\n');
console.log(`Generated ${tag}.sql with ${statements.length} statement(s).`);
