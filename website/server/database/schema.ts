import { integer, primaryKey, sqliteTable, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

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
}, (t) => [uniqueIndex('users_discord_id').on(t.discordId), uniqueIndex('users_twitch_id').on(t.twitchId)]);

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
