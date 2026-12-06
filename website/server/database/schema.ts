import { integer, primaryKey, sqliteTable, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core';
import type { Modifiers, RaidData, RaidOverlay, RaidScoring, RaidSnapshot, RaidStatus, RaidTimings } from './raid-types';

// Column names, types, defaults and indexes here must match the SQL migrations: change them only
// through `npm run db:generate`.

const now = () => new Date();
const createdAt = () => integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(now);

/** One row per person. Discord and Twitch accounts link to the same row. */
export const users = sqliteTable('users', {
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  discordId: text('discord_id'),
  discordUsername: text('discord_username'),
  twitchId: text('twitch_id'),
  twitchLogin: text('twitch_login'),
  displayName: text('display_name').notNull(),
  avatar: text('avatar'),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('users_discord_id').on(t.discordId),
  uniqueIndex('users_twitch_id').on(t.twitchId),
]);

/** Discord servers the bot reports being in. */
export const guilds = sqliteTable('guilds', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  icon: text('icon'),
  present: integer('present', { mode: 'boolean' }).notNull().default(true),
  textPack: text('text_pack'),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(now),
});

/** Modules the bot has loaded, with the settings defaults from their config.example.json. */
export const modules = sqliteTable('modules', {
  name: text('name').primaryKey(),
  description: text('description').notNull().default(''),
  dependencies: text('dependencies', { mode: 'json' }).$type<string[]>().notNull().default([]),
  defaults: text('defaults', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
  failed: text('failed'),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(now),
});

/** Per-server module state and settings. No row means enabled with defaults. */
export const guildModules = sqliteTable('guild_modules', {
  guildId: text('guild_id').notNull(),
  module: text('module').notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  settings: text('settings', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
}, (t) => [primaryKey({ columns: [t.guildId, t.module] })]);

export type PermissionTarget = 'role' | 'user' | 'group' | 'twitch_role';

/** Permission rules: who holds which key in which server. Shared by bot and site. */
export const permissions = sqliteTable('permissions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guildId: text('guild_id').notNull(),
  key: text('key').notNull(),
  targetType: text('target_type').$type<PermissionTarget>().notNull(),
  targetId: text('target_id').notNull(),
  createdBy: text('created_by'),
  createdAt: createdAt(),
}, (t) => [index('permissions_guild').on(t.guildId)]);

/** User groups: a core feature any module can use. Open: any member adds others. Managed: only managers do. */
export const userGroups = sqliteTable('user_groups', {
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  mode: text('mode').$type<'open' | 'managed'>().notNull().default('managed'),
  createdBy: text('created_by'),
  createdAt: createdAt(),
});

/** Who is in each user group, and whether they manage it. */
export const userGroupMembers = sqliteTable('user_group_members', {
  groupId: text('group_id').notNull(),
  userId: text('user_id').notNull(),
  role: text('role').$type<'member' | 'manager'>().notNull().default('member'),
  addedBy: text('added_by'),
  addedAt: integer('added_at', { mode: 'timestamp' }).notNull().$defaultFn(now),
}, (t) => [primaryKey({ columns: [t.groupId, t.userId] })]);

/** Admin actions from the bot and the site. */
export const auditLog = sqliteTable('audit_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  actor: text('actor').notNull(),
  action: text('action').notNull(),
  target: text('target'),
  details: text('details', { mode: 'json' }).$type<Record<string, unknown>>(),
  createdAt: createdAt(),
});

/** Small key/value store: the config revision the bot polls, and the text pack names it reported. */
export const meta = sqliteTable('meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

// ───────────────────────────── Bot actions ─────────────────────────────

/** Work the website asks the bot to do (start an event, post a board). The bot picks these up on its next poll. */
export const botActions = sqliteTable('bot_actions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guildId: text('guild_id').notNull(),
  type: text('type').notNull(),
  payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
  status: text('status').$type<'pending' | 'done' | 'failed'>().notNull().default('pending'),
  result: text('result'),
  createdBy: text('created_by'),
  createdAt: createdAt(),
}, (t) => [index('bot_actions_status').on(t.status)]);

// ───────────────────────────── Teams ─────────────────────────────

/** A Teams competition. Each server runs at most one active competition at a time. */
export const competitions = sqliteTable('competitions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guildId: text('guild_id').notNull(),
  name: text('name').notNull(),
  status: text('status').$type<'active' | 'ended'>().notNull().default('active'),
  signupsOpen: integer('signups_open', { mode: 'boolean' }).notNull().default(true),
  /** Scheduled events: on/off, every N minutes plus up to M minutes of random delay. */
  autoEvents: integer('auto_events', { mode: 'boolean' }).notNull().default(false),
  eventInterval: integer('event_interval').notNull().default(60),
  eventJitter: integer('event_jitter').notNull().default(15),
  /**
   * Quiet hours: no scheduled events from quietStart until quietEnd, in minutes after midnight UTC
   * (0 to 1439). The range wraps past midnight when start is later than end. Null: no quiet hours.
   */
  quietStart: integer('quiet_start'),
  quietEnd: integer('quiet_end'),
  startsAt: integer('starts_at', { mode: 'timestamp' }).notNull().$defaultFn(now),
  endsAt: integer('ends_at', { mode: 'timestamp' }),
}, (t) => [index('competitions_guild').on(t.guildId)]);

export const teams = sqliteTable('teams', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  competitionId: integer('competition_id').notNull(),
  name: text('name').notNull(),
  colour: integer('colour').notNull().default(0x5865f2),
  roleId: text('role_id'),
  channelId: text('channel_id'),
  /** R2 keys. Large: overlays and web pages. Small: Discord components and leaderboard rows. */
  imageLarge: text('image_large'),
  imageSmall: text('image_small'),
}, (t) => [index('teams_competition').on(t.competitionId)]);

export const teamMembers = sqliteTable('team_members', {
  competitionId: integer('competition_id').notNull(),
  teamId: integer('team_id').notNull(),
  userId: text('user_id').notNull(),
  joinedAt: integer('joined_at', { mode: 'timestamp' }).notNull().$defaultFn(now),
}, (t) => [
  primaryKey({ columns: [t.competitionId, t.userId] }),
  index('team_members_team').on(t.teamId),
]);

/** Every point award. Never edited, only appended, so totals can be audited. */
export const pointLedger = sqliteTable('point_ledger', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  competitionId: integer('competition_id').notNull(),
  teamId: integer('team_id').notNull(),
  userId: text('user_id'),
  amount: integer('amount').notNull(),
  reason: text('reason').notNull(),
  /** Where it came from: 'admin', 'event:<runId>', 'raid:<runId>'. */
  source: text('source').notNull(),
  givenBy: text('given_by'),
  createdAt: createdAt(),
}, (t) => [
  index('point_ledger_competition').on(t.competitionId, t.createdAt),
  index('point_ledger_user').on(t.userId),
]);

/** Questions, words and prompts for team events, edited on the website. `data` shape depends on the type. */
export const eventContent = sqliteTable('event_content', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guildId: text('guild_id').notNull(),
  type: text('type').notNull(),
  data: text('data', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  reward: integer('reward').notNull().default(10),
  author: text('author'),
  /** Who wrote it, shown in small text on the event message. Free text, such as a name from an import sheet. */
  credit: text('credit'),
  lastUsedAt: integer('last_used_at', { mode: 'timestamp' }),
  createdAt: createdAt(),
}, (t) => [index('event_content_guild_type').on(t.guildId, t.type)]);

export type RunStatus = 'announced' | 'open' | 'closed' | 'finished' | 'cancelled';

/** One run of a team event. Answers are stored as they arrive, so a restart can still finish it. */
/**
 * How a quick event is scored.
 *   share:  every correct player earns the full reward for their team.
 *   first:  only the first correct answer earns the reward.
 *   points: each player earns the points the event gave them (an event's own rules decide).
 */
export type ScoringMode = 'share' | 'first' | 'points';

export const SCORING_MODES: ScoringMode[] = ['share', 'first', 'points'];

export const eventRuns = sqliteTable('event_runs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  competitionId: integer('competition_id').notNull(),
  type: text('type').notNull(),
  contentId: integer('content_id'),
  status: text('status').$type<RunStatus>().notNull().default('announced'),
  opensAt: integer('opens_at', { mode: 'timestamp' }),
  closesAt: integer('closes_at', { mode: 'timestamp' }),
  /** Type-specific running state, such as message IDs per team channel. */
  state: text('state', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
  results: text('results', { mode: 'json' }).$type<Record<string, unknown>>(),
  startedAt: integer('started_at', { mode: 'timestamp' }).notNull().$defaultFn(now),
  finishedAt: integer('finished_at', { mode: 'timestamp' }),
}, (t) => [index('event_runs_status').on(t.status)]);

export const eventAnswers = sqliteTable('event_answers', {
  runId: integer('run_id').notNull(),
  userId: text('user_id').notNull(),
  teamId: integer('team_id').notNull(),
  answer: text('answer').notNull(),
  correct: integer('correct', { mode: 'boolean' }).notNull(),
  /** Points this player earned, for events scored in 'points' mode. Can be negative. */
  points: integer('points'),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.runId, t.userId] })]);

// ───────────────────────────── Profile ─────────────────────────────

export const achievements = sqliteTable('achievements', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  icon: text('icon'),
  createdAt: createdAt(),
});

export const userAchievements = sqliteTable('user_achievements', {
  userId: text('user_id').notNull(),
  achievementId: integer('achievement_id').notNull(),
  grantedBy: text('granted_by'),
  grantedAt: integer('granted_at', { mode: 'timestamp' }).notNull().$defaultFn(now),
}, (t) => [primaryKey({ columns: [t.userId, t.achievementId] })]);

/** Collectables only: no trading, equipping or other use. */
export const items = sqliteTable('items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  icon: text('icon'),
  rarity: text('rarity').$type<'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'>().notNull().default('common'),
  createdAt: createdAt(),
});

export const userItems = sqliteTable('user_items', {
  userId: text('user_id').notNull(),
  itemId: integer('item_id').notNull(),
  qty: integer('qty').notNull().default(1),
}, (t) => [primaryKey({ columns: [t.userId, t.itemId] })]);

/** Events, raids and other things a user took part in. */
export const participation = sqliteTable('participation', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: text('user_id').notNull(),
  kind: text('kind').notNull(),
  refId: text('ref_id').notNull(),
  createdAt: createdAt(),
}, (t) => [index('participation_user').on(t.userId)]);

// ───────────────────────────── Raids ─────────────────────────────

/** Raid classes, per server. The seven defaults are added the first time a server's classes are opened. */
export const raidClasses = sqliteTable('raid_classes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guildId: text('guild_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  colour: integer('colour').notNull().default(0x5865f2),
  icon: text('icon').notNull().default(''),
  /** An image URL or an uploaded file's key, shown instead of the emoji where Discord allows. */
  image: text('image'),
  modifiers: text('modifiers', { mode: 'json' }).$type<Modifiers>().notNull(),
  sort: integer('sort').notNull().default(0),
  createdAt: createdAt(),
}, (t) => [index('raid_classes_guild').on(t.guildId)]);

/** A message the website puts on a server's raid overlays while no raid is running. */
export const overlayBanners = sqliteTable('overlay_banners', {
  guildId: text('guild_id').primaryKey(),
  title: text('title').notNull().default(''),
  subtitle: text('subtitle').notNull().default(''),
  /** When it hides itself (ms since 1970), or null to stay until cleared. */
  hideAt: integer('hide_at'),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(now),
});

/** A raid as written in the website editor: encounters, rounds and options, plus timings and scoring. */
export const raidContent = sqliteTable('raid_content', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guildId: text('guild_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  data: text('data', { mode: 'json' }).$type<RaidData>().notNull(),
  timings: text('timings', { mode: 'json' }).$type<RaidTimings>().notNull(),
  scoring: text('scoring', { mode: 'json' }).$type<RaidScoring>().notNull(),
  createdBy: text('created_by'),
  createdAt: createdAt(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(now),
}, (t) => [index('raid_content_guild').on(t.guildId)]);

/** One run of a raid. Its progress is saved after every step, so a restart resumes mid-encounter. */
export const raids = sqliteTable('raids', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  guildId: text('guild_id').notNull(),
  competitionId: integer('competition_id').notNull(),
  eventRunId: integer('event_run_id').notNull(),
  contentId: integer('content_id'),
  status: text('status').$type<RaidStatus>().notNull().default('running'),
  snapshot: text('snapshot', { mode: 'json' }).$type<RaidSnapshot>().notNull(),
  /** The bot's progress: phase, encounter, round, deadline and message ids. */
  state: text('state', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
  overlay: text('overlay', { mode: 'json' }).$type<RaidOverlay | null>(),
  results: text('results', { mode: 'json' }).$type<Record<string, unknown>>(),
  startedBy: text('started_by'),
  createdAt: createdAt(),
  finishedAt: integer('finished_at', { mode: 'timestamp' }),
}, (t) => [
  index('raids_competition').on(t.competitionId),
  uniqueIndex('raids_event_run').on(t.eventRunId),
]);

/** Who is playing a raid, for which team, as which class. */
export const raidPlayers = sqliteTable('raid_players', {
  raidId: integer('raid_id').notNull(),
  userId: text('user_id').notNull(),
  teamId: integer('team_id').notNull(),
  classId: integer('class_id').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.raidId, t.userId] })]);

/** Each player's choice in each round, and its roll once the round resolves. */
export const raidRounds = sqliteTable('raid_rounds', {
  raidId: integer('raid_id').notNull(),
  encounter: integer('encounter').notNull(),
  round: integer('round').notNull(),
  userId: text('user_id').notNull(),
  teamId: integer('team_id').notNull(),
  option: integer('option').notNull(),
  roll: integer('roll'),
  total: integer('total'),
  passed: integer('passed', { mode: 'boolean' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.raidId, t.encounter, t.round, t.userId] })]);

// ───────────────────────────── Overlays ─────────────────────────────

/** Overlay links made by the admin link generator. Each has its own token, so it can be revoked alone. */
export const overlayLinks = sqliteTable('overlay_links', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  token: text('token').notNull(),
  type: text('type').notNull(),
  guildId: text('guild_id').notNull(),
  competitionId: integer('competition_id'),
  options: text('options', { mode: 'json' }).$type<Record<string, string>>().notNull().default({}),
  label: text('label').notNull().default(''),
  revoked: integer('revoked', { mode: 'boolean' }).notNull().default(false),
  createdBy: text('created_by'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('overlay_links_token').on(t.token)]);
