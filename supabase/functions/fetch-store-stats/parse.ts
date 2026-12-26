// Turns Google Play and App Store report files into rows of public.store_daily_stats. No network here.

export type Store = "play" | "app_store";

export interface StatsRow {
  store: Store;
  date: string;
  /** Two-letter code, "UNKNOWN", or "ALL" for the day's total. Never add ALL to the country rows. */
  country: string;
  installs?: number;
  uninstalls?: number;
  active_devices?: number;
  downloads?: number;
  redownloads?: number;
  updates?: number;
  rating_daily?: number | null;
  rating_total?: number | null;
  crashes?: number;
  anrs?: number;
}

type Table = Record<string, string>[];
type Metric = "installs" | "uninstalls" | "active_devices" | "downloads" | "redownloads" | "updates" | "crashes" | "anrs";

/** Play writes UTF-16 with a byte-order mark; Apple's segments are gzipped. */
export async function decodeReport(bytes: Uint8Array): Promise<string> {
  let data = bytes;
  if (data[0] === 0x1f && data[1] === 0x8b) {
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
    data = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const encoding = data[0] === 0xff && data[1] === 0xfe ? "utf-16le" : data[0] === 0xfe && data[1] === 0xff ? "utf-16be" : "utf-8";
  return new TextDecoder(encoding).decode(data);
}

/** Rows keyed by lower-cased column name, because both stores say columns may move. */
export function parseTable(text: string): Table {
  const delimiter = text.split("\n", 1)[0].includes("\t") ? "\t" : ",";
  const lines: string[][] = [];
  let line: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) { line.push(cell); cell = ""; }
    else if (c === "\n") { line.push(cell); lines.push(line); line = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || line.length) { line.push(cell); lines.push(line); }
  const [head = [], ...rows] = lines;
  const names = head.map((h) => h.trim().toLowerCase());
  return rows
    .filter((r) => r.some((v) => v !== ""))
    .map((r) => Object.fromEntries(names.map((n, i) => [n, (r[i] ?? "").trim()])));
}

const count = (value: string | undefined) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const rating = (value: string | undefined) => {
  const n = Number(value);
  return value && Number.isFinite(n) ? n : null;
};
const country = (value: string | undefined) => (value ? value.toUpperCase() : "UNKNOWN");
const isDate = (value: string | undefined): value is string => /^\d{4}-\d{2}-\d{2}$/.test(value ?? "");

/** Sums metrics per day and country, and per day as ALL. */
function total(store: Store, table: Table, countryColumn: string | null, metrics: (row: Record<string, string>) => Partial<Record<Metric, number>>): StatsRow[] {
  const rows = new Map<string, StatsRow>();
  for (const source of table) {
    if (!isDate(source.date)) continue;
    const values = metrics(source);
    const keys = countryColumn ? [country(source[countryColumn]), "ALL"] : ["ALL"];
    for (const code of keys) {
      const key = `${source.date}|${code}`;
      const row = rows.get(key) ?? { store, date: source.date, country: code };
      for (const [metric, value] of Object.entries(values) as [Metric, number][]) row[metric] = (row[metric] ?? 0) + value;
      rows.set(key, row);
    }
  }
  return [...rows.values()];
}

/** installs_<package>_yyyyMM_country.csv */
export const playInstalls = (table: Table) =>
  total("play", table, "country", (r) => ({
    installs: count(r["daily device installs"]),
    uninstalls: count(r["daily device uninstalls"]),
    active_devices: count(r["installs on active devices"] ?? r["active device installs"]),
  }));

/** ratings_<package>_yyyyMM_country.csv. Averages cannot be summed, so there is no ALL row from this file. */
export const playRatings = (table: Table): StatsRow[] =>
  table.filter((r) => isDate(r.date)).map((r) => ({
    store: "play" as const,
    date: r.date,
    country: country(r.country),
    rating_daily: rating(r["daily average rating"]),
    rating_total: rating(r["total average rating"]),
  }));

/** ratings_<package>_yyyyMM_overview.csv */
export const playRatingTotals = (table: Table): StatsRow[] => playRatings(table).map((r) => ({ ...r, country: "ALL" }));

/** crashes_<package>_yyyyMM_overview.csv (or a per-version file, which sums to the same). */
export const playCrashes = (table: Table) =>
  total("play", table, null, (r) => ({ crashes: count(r["daily crashes"]), anrs: count(r["daily anrs"]) }));

const ownApp = (table: Table, appId: string) => table.filter((r) => !r["app apple identifier"] || r["app apple identifier"] === appId);

export const appleDownloads = (table: Table, appId: string) =>
  total("app_store", ownApp(table, appId), "territory", (r) => {
    const type = (r["download type"] ?? "").toLowerCase();
    const n = count(r.counts);
    return {
      downloads: type === "first-time download" ? n : 0,
      redownloads: type === "redownload" ? n : 0,
      updates: type.endsWith("update") ? n : 0,
    };
  });

export const appleInstalls = (table: Table, appId: string) =>
  total("app_store", ownApp(table, appId), "territory", (r) => {
    const event = (r.event ?? "").toLowerCase();
    return { installs: event === "install" ? count(r.counts) : 0, uninstalls: event === "delete" ? count(r.counts) : 0 };
  });

export const appleCrashes = (table: Table, appId: string) =>
  total("app_store", ownApp(table, appId), null, (r) => ({ crashes: count(r.crashes) }));

/** Apple's rule: for a date that appears in several reports, the newest one replaces the others. Oldest first. */
export function latestPerDate(batches: StatsRow[][]): StatsRow[] {
  const byDate = new Map<string, StatsRow[]>();
  for (const batch of batches) {
    const dates = new Map<string, StatsRow[]>();
    for (const row of batch) dates.set(row.date, [...(dates.get(row.date) ?? []), row]);
    for (const [date, rows] of dates) {
      byDate.delete(date);
      byDate.set(date, rows);
    }
  }
  return [...byDate.values()].flat();
}
