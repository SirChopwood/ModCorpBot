/**
 * Raid import and export: a raid as a JSON file, so it can be backed up, shared between servers,
 * or written outside the editor. The file holds everything the editor saves.
 */

export const RAID_FILE_FORMAT = 'modcorp-raid';

interface RaidLike {
  name: string;
  description?: string;
  data: unknown;
  timings?: unknown;
  scoring?: unknown;
}

// ───── Export ─────

/** The file's contents for a raid. */
export function raidToFile(raid: RaidLike) {
  return {
    format: RAID_FILE_FORMAT,
    version: 1,
    name: raid.name,
    description: raid.description ?? '',
    data: raid.data,
    timings: raid.timings,
    scoring: raid.scoring,
  };
}

/** A safe file name for a raid: its name without symbols, or "raid" if nothing is left. */
function raidFileName(name: string) {
  const safe = name.replace(/[^\w\- ]+/g, '').trim();
  return `${safe || 'raid'}.raid.json`;
}

/** Saves a raid as "<name>.raid.json" through the browser. */
export function downloadRaid(raid: RaidLike) {
  const json = JSON.stringify(raidToFile(raid), null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));

  const link = document.createElement('a');
  link.href = url;
  link.download = raidFileName(raid.name);
  link.click();

  // Some browsers start the download after click() returns, so free the URL a moment later.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ───── Import ─────

/**
 * Reads a raid file into the body the create route takes. The server checks everything again,
 * so this only catches files that are clearly not raids.
 */
export function parseRaidFile(text: string): RaidLike {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }

  // Valid JSON can still be a number, a list or null.
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('That file is not a raid export.');
  }

  const file = parsed as Record<string, unknown>;
  const data = file.data as { encounters?: unknown } | null | undefined;

  if (!file.name || !Array.isArray(data?.encounters)) {
    throw new Error('That file is not a raid export.');
  }

  return {
    name: String(file.name),
    description: String(file.description ?? ''),
    data: file.data,
    timings: file.timings,
    scoring: file.scoring,
  };
}
