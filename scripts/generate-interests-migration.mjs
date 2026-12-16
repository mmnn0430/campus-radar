// Initial additive migration via the Drizzle API; avoids the CLI's Windows
// userInfo/tsx failure. Refuse to overwrite any migration already generated.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import {
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from 'drizzle-kit/api';
import * as schema from '../db/schema.ts';
if (existsSync('drizzle/meta/_journal.json'))
  throw new Error(
    'Migration history exists; append a migration instead of regenerating.',
  );
const previous = await generateSQLiteDrizzleJson({});
const next = await generateSQLiteDrizzleJson(schema);
const statements = await generateSQLiteMigration(previous, next);
const tag = '0000_interest_preferences';
mkdirSync('drizzle/meta', { recursive: true });
writeFileSync(
  `drizzle/${tag}.sql`,
  statements.join('\n--> statement-breakpoint\n'),
);
writeFileSync(
  'drizzle/meta/0000_snapshot.json',
  JSON.stringify(next, null, 2) + '\n',
);
writeFileSync(
  'drizzle/meta/_journal.json',
  JSON.stringify(
    {
      version: '7',
      dialect: 'sqlite',
      entries: [
        {
          idx: 0,
          version: next.version,
          when: Date.now(),
          tag,
          breakpoints: true,
        },
      ],
    },
    null,
    2,
  ) + '\n',
);
console.log(`Generated ${tag}.sql with ${statements.length} statement(s).`);
