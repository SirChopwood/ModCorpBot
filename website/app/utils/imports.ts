/** What an import popup edits. */
export interface ImportDraft {
  sheet: string;
  csv: string;
}

/** The one source that was filled in, as the import routes take it. Throws when there is none, or both. */
export function importSource({ sheet, csv }: ImportDraft) {
  if (sheet && csv) throw new Error('Use either a Google Sheet or CSV, not both.');
  if (!sheet && !csv) throw new Error('Add a Google Sheet link or a CSV first.');

  return sheet ? { sheet } : { csv };
}
