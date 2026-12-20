/** Where an import's rows come from: CSV text or a Google Sheet link. */
export interface ImportSource {
  csv?: string;
  sheet?: string;
}

/** Turns a Google Sheets link into its CSV export link. Only Google Sheets, so this cannot fetch arbitrary addresses. */
function sheetCsvUrl(link: string) {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw createError({ statusCode: 400, message: 'That is not a valid link' });
  }

  const match = url.hostname === 'docs.google.com' && url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/);
  if (!match) throw createError({ statusCode: 400, message: 'Use a Google Sheets link (docs.google.com/spreadsheets/...)' });

  const gid = url.hash.match(/gid=(\d+)/)?.[1] ?? url.searchParams.get('gid') ?? '0';
  return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=csv&gid=${gid}`;
}

async function readSheet(link: string) {
  const res = await fetch(sheetCsvUrl(link), { redirect: 'follow' });
  const isCsv = (res.headers.get('content-type') ?? '').includes('csv');
  if (!res.ok || !isCsv) {
    throw createError({ statusCode: 400, message: 'Could not read that sheet. Share it as "Anyone with the link can view".' });
  }
  return res.text();
}

/** Reads an import's rows of cells, header row first. */
export async function readImportRows(source: ImportSource) {
  const text = source.sheet ? await readSheet(source.sheet) : (source.csv ?? '');
  const rows = parseCsv(text);
  if (rows.length < 2) throw createError({ statusCode: 400, message: 'Expected a header row and at least one row of content' });

  return rows;
}
