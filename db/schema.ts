import { primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// The existing board_sources table remains owned by its immutable legacy migration.
export const interestPreferences = sqliteTable(
  'interest_preferences',
  {
    userId: text('user_id').notNull(),
    schoolId: text('school_id').notNull(),
    keywords: text('keywords').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.schoolId] })],
);
