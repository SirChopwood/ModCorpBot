import type { H3Event } from 'h3';
import { eq } from 'drizzle-orm';

/** Permission keys used by the Teams and Profile admin pages. */
export const TEAMS_MANAGE = 'teams.manage';
export const TEAMS_CONTENT = 'teams.content';
export const PROFILE_MANAGE = 'profile.manage';
export const OVERLAYS_MANAGE = 'overlays.manage';

/** Loads a competition and checks the user may manage it in its server. */
export async function requireCompetition(event: H3Event, id: number, key = TEAMS_MANAGE) {
  const db = useDB(event);
  const competition = await getCompetition(db, id);
  const user = await requirePermission(event, competition.guildId, key);

  return { db, competition, user };
}

export async function requireTeam(event: H3Event, teamId: number) {
  const db = useDB(event);

  const team = await db.query.teams.findFirst({ where: eq(schema.teams.id, teamId) });
  if (!team) throw createError({ statusCode: 404, message: 'Team not found' });

  const { competition, user } = await requireCompetition(event, team.competitionId);

  return { db, team, competition, user };
}

export interface EventTypeField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'list' | 'image';
  required?: boolean;
  help?: string;
}

export interface EventTypeInfo {
  name: string;
  module: string;
  label: string;
  description: string;
  fields: EventTypeField[];
}

export async function eventTypes(db: DB): Promise<EventTypeInfo[]> {
  const row = await db.query.meta.findFirst({ where: eq(schema.meta.key, 'eventTypes') });

  return row ? JSON.parse(row.value) : [];
}

/** An uploaded file's key, as made by the uploads route. */
const UPLOAD_KEY = /^g\/\d+\/[\w-]+\.(png|jpe?g|gif|webp)$/;
const WEB_LINK = /^https?:\/\/\S+$/i;

/** Checks content against its type's fields. 'list' fields accept an array or a '|' separated string. */
export function cleanContent(type: EventTypeInfo, data: Record<string, unknown>) {
  const out: Record<string, unknown> = {};

  for (const f of type.fields) {
    const raw = data[f.key];

    if (f.type === 'list') {
      const parts = Array.isArray(raw) ? raw : String(raw ?? '').split('|');
      const list = parts.map((s) => String(s).trim()).filter(Boolean);

      if (f.required && !list.length) throw createError({ statusCode: 400, message: `${f.label} is required` });

      out[f.key] = list;
      continue;
    }

    const v = String(raw ?? '').trim();
    if (f.required && !v) throw createError({ statusCode: 400, message: `${f.label} is required` });

    // An image is a web link or an uploaded file's key.
    if (f.type === 'image' && v && !WEB_LINK.test(v) && !UPLOAD_KEY.test(v)) {
      throw createError({ statusCode: 400, message: `${f.label} must be an image link` });
    }

    out[f.key] = v;
  }

  return out;
}

export function cleanCredit(v: unknown) {
  const s = String(v ?? '').trim();

  return s ? s.slice(0, 80) : null;
}

/** Column names are matched loosely: case, spaces and punctuation are ignored. */
export const columnKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export const REWARD_COLUMNS = ['reward', 'rewardpoints', 'points'];
export const CREDIT_COLUMNS = ['author', 'credit'];

export function cleanReward(v: unknown, fallback = 10) {
  if (v === undefined || v === null || v === '') return fallback;

  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 0 || n > 100000) {
    throw createError({ statusCode: 400, message: 'Reward must be between 0 and 100000' });
  }

  return n;
}
