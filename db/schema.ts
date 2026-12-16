import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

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

// Contest announcements from external sites and administrator registrations.
// Rows accumulate across collections, so yearly history builds up over time.
export const contests = sqliteTable('contests', {
  id: text('id').primaryKey(),
  source: text('source').notNull(),
  sourceName: text('source_name').notNull(),
  externalId: text('external_id').notNull(),
  rawTitle: text('raw_title').notNull(),
  title: text('title').notNull(),
  seriesKey: text('series_key').notNull(),
  edition: text('edition'),
  organizer: text('organizer'),
  eligibility: text('eligibility'),
  restriction: text('restriction'),
  fields: text('fields'),
  postedAt: text('posted_at'),
  applyStart: text('apply_start'),
  applyEnd: text('apply_end'),
  url: text('url').notNull(),
  applyUrl: text('apply_url'),
  official: integer('official').notNull().default(0),
  kind: text('kind').notNull(),
  reason: text('reason').notNull().default(''),
  detailChecked: integer('detail_checked').notNull().default(0),
  isTest: integer('is_test').notNull().default(0),
  createdBy: text('created_by'),
  firstSeen: text('first_seen').notNull(),
  lastSeen: text('last_seen').notNull(),
});

// Administrator corrections survive every re-collection.
export const classificationOverrides = sqliteTable('classification_overrides', {
  noticeKey: text('notice_key').primaryKey(),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  updatedBy: text('updated_by').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const savedContests = sqliteTable(
  'saved_contests',
  {
    userId: text('user_id').notNull(),
    seriesKey: text('series_key').notNull(),
    title: text('title').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.seriesKey] })],
);

export const alertSettings = sqliteTable('alert_settings', {
  userId: text('user_id').primaryKey(),
  email: text('email'),
  enabled: integer('enabled').notNull().default(0),
  // Secret for the personal calendar feed and one-click unsubscribe.
  token: text('token').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// One row per delivered alert; the key prevents duplicates. A changed
// deadline has a new target date, so the rescheduled alert is still sent.
export const alertLog = sqliteTable(
  'alert_log',
  {
    userId: text('user_id').notNull(),
    seriesKey: text('series_key').notNull(),
    type: text('type').notNull(),
    targetDate: text('target_date').notNull(),
    contestId: text('contest_id').notNull(),
    status: text('status').notNull(),
    sentAt: text('sent_at').notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.seriesKey, table.type, table.targetDate],
    }),
  ],
);

export const collectionRuns = sqliteTable('collection_runs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  source: text('source').notNull(),
  startedAt: text('started_at').notNull(),
  finishedAt: text('finished_at'),
  ok: integer('ok').notNull().default(0),
  listed: integer('listed').notNull().default(0),
  saved: integer('saved').notNull().default(0),
  details: integer('details').notNull().default(0),
  summary: text('summary'),
  error: text('error'),
});

export const appState = sqliteTable('app_state', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
