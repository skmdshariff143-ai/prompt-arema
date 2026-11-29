import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Player'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const playerProgress = pgTable('player_progress', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  stateJson: text('state_json').notNull(),
  completedCount: integer('completed_count').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const arena3dScores = pgTable('arena_3d_scores', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  playerName: text('player_name').notNull(),
  score: integer('score').notNull(),
  waveReached: integer('wave_reached').notNull(),
  crystalHpPct: integer('crystal_hp_pct').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const searchFactChecks = pgTable('search_fact_checks', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  query: text('query').notNull(),
  answerSummary: text('answer_summary').notNull(),
  sourcesJson: text('sources_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  progress: one(playerProgress, {
    fields: [users.id],
    references: [playerProgress.userId],
  }),
  arenaScores: many(arena3dScores),
  factChecks: many(searchFactChecks),
}));

export const playerProgressRelations = relations(playerProgress, ({ one }) => ({
  user: one(users, {
    fields: [playerProgress.userId],
    references: [users.id],
  }),
}));

export const arena3dScoresRelations = relations(arena3dScores, ({ one }) => ({
  user: one(users, {
    fields: [arena3dScores.userId],
    references: [users.id],
  }),
}));

export const searchFactChecksRelations = relations(searchFactChecks, ({ one }) => ({
  user: one(users, {
    fields: [searchFactChecks.userId],
    references: [users.id],
  }),
}));
