// Run on a schedule (cron, GitHub Actions, ...): node --experimental-strip-types scripts/collect.ts
import { collectAll } from '../lib/collect.ts';
import { ensureDefaults } from '../lib/setup.ts';

await ensureDefaults();
for (const r of await collectAll({ scheduled: true })) console.log(`${r.source}: ${r.status}`);
