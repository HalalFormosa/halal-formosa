// Fetches the report files from Google Play's Cloud Storage bucket and the App Store Connect Analytics Reports API.
// Each returned batch holds one kind of figure, so writing one never blanks the columns of another.
import {
  appleCrashes, appleDownloads, appleInstalls, decodeReport, latestPerDate, parseTable,
  playCrashes, playInstalls, playRatings, playRatingTotals, type StatsRow,
} from "./parse.ts";

export interface FetchResult {
  batches: StatsRow[][];
  /** Anything that stopped a figure from arriving, in words the owner can act on. */
  problems: string[];
}

type Fetch = typeof fetch;

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encodeJson = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)));

async function signJwt(pem: string, alg: "RS256" | "ES256", header: Record<string, string>, claims: Record<string, unknown>): Promise<string> {
  // Secrets pasted into a dashboard often carry literal \n instead of line breaks.
  const body = pem.replace(/\\n/g, "\n").replace(/-----[^-]+-----|\s/g, "");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  const rsa = alg === "RS256";
  const key = await crypto.subtle.importKey("pkcs8", der, rsa ? { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } : { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const input = `${encodeJson({ alg, typ: "JWT", ...header })}.${encodeJson(claims)}`;
  const signature = await crypto.subtle.sign(rsa ? "RSASSA-PKCS1-v1_5" : { name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(input));
  return `${input}.${base64url(new Uint8Array(signature))}`;
}

async function failed(response: Response, what: string): Promise<Error> {
  const detail = (await response.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
  return new Error(`${what}: ${response.status} ${detail}`);
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

// ---- Google Play -------------------------------------------------------------------------------------------------

export interface PlayConfig {
  /** The service account's JSON key file, as text. */
  serviceAccount: string;
  /** The Cloud Storage URI from Play Console, with or without gs:// and a trailing path. */
  bucket: string;
  packageName: string;
}

export async function fetchPlay(config: PlayConfig, months: number, now: Date, request: Fetch = fetch): Promise<FetchResult> {
  const account = JSON.parse(config.serviceAccount) as { client_email: string; private_key: string };
  const iat = Math.floor(now.getTime() / 1000);
  const assertion = await signJwt(account.private_key, "RS256", {}, {
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/devstorage.read_only",
    aud: "https://oauth2.googleapis.com/token",
    iat,
    exp: iat + 3600,
  });
  const granted = await request("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
  });
  if (!granted.ok) throw await failed(granted, "Google sign-in failed");
  const { access_token } = await granted.json() as { access_token: string };

  const bucket = config.bucket.replace(/^gs:\/\//, "").split("/")[0];
  const problems: string[] = [];

  /** null when Google has not written that month's file yet. */
  const read = async (name: string) => {
    const url = `https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(name)}?alt=media`;
    const response = await request(url, { headers: { Authorization: `Bearer ${access_token}` } });
    if (response.status === 404) return null;
    if (!response.ok) throw await failed(response, `Play report ${name}`);
    return parseTable(await decodeReport(new Uint8Array(await response.arrayBuffer())));
  };

  const reports = [
    { file: "installs/installs", dimension: "country", parse: playInstalls },
    { file: "ratings/ratings", dimension: "country", parse: playRatings },
    { file: "ratings/ratings", dimension: "overview", parse: playRatingTotals },
    { file: "crashes/crashes", dimension: "overview", parse: playCrashes },
  ];
  const batches: StatsRow[][] = [];
  for (let back = months - 1; back >= 0; back--) {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7).replace("-", "");
    for (const { file, dimension, parse } of reports) {
      try {
        const table = await read(`stats/${file}_${config.packageName}_${month}_${dimension}.csv`);
        if (table) batches.push(parse(table));
      } catch (err) {
        problems.push(message(err));
      }
    }
  }
  return { batches, problems };
}

// ---- App Store Connect -------------------------------------------------------------------------------------------

export interface AppStoreConfig {
  keyId: string;
  issuerId: string;
  /** The .p8 file, as text. */
  privateKey: string;
  /** The app's numeric Apple ID. */
  appId: string;
}

const APPLE = "https://api.appstoreconnect.apple.com/v1";
/** Apple corrects and completes a day for about five days, so look a bit further back than that. */
const APPLE_WINDOW_DAYS = 10;

interface Resource {
  id: string;
  attributes: { accessType?: string; stoppedDueToInactivity?: boolean; name: string; processingDate: string; url: string };
}

const APPLE_REPORTS = [
  { label: "downloads", category: "COMMERCE", match: /downloads/i, parse: appleDownloads },
  { label: "installs and deletions", category: "APP_USAGE", match: /installations? and deletions?/i, parse: appleInstalls },
  { label: "crashes", category: "APP_USAGE", match: /^app crashes(?!.*expanded)/i, parse: appleCrashes },
];

export async function fetchAppStore(config: AppStoreConfig, now: Date, request: Fetch = fetch): Promise<FetchResult> {
  const iat = Math.floor(now.getTime() / 1000);
  const token = await signJwt(config.privateKey, "ES256", { kid: config.keyId }, { iss: config.issuerId, iat, exp: iat + 1200, aud: "appstoreconnect-v1" });
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const get = async (path: string): Promise<Resource[]> => {
    const all: Resource[] = [];
    let url: string | undefined = `${APPLE}${path}`;
    while (url) {
      const response: Response = await request(url, { headers });
      if (!response.ok) throw await failed(response, `App Store Connect ${path.split("?")[0]}`);
      const page = await response.json() as { data: Resource[]; links?: { next?: string } };
      all.push(...page.data);
      url = page.links?.next;
    }
    return all;
  };

  const requests = await get(`/apps/${config.appId}/analyticsReportRequests?limit=200`);
  const ongoing = requests.find((r) => r.attributes.accessType === "ONGOING" && !r.attributes.stoppedDueToInactivity);
  if (!ongoing) {
    const created = await request(`${APPLE}/analyticsReportRequests`, {
      method: "POST",
      headers,
      body: JSON.stringify({ data: { type: "analyticsReportRequests", attributes: { accessType: "ONGOING" }, relationships: { app: { data: { type: "apps", id: config.appId } } } } }),
    });
    if (!created.ok) throw await failed(created, "Could not ask Apple for analytics reports (this first step needs a key with the Admin role)");
    return { batches: [], problems: ["Asked Apple to start the analytics reports. The first ones arrive in 1 to 2 days."] };
  }

  const since = new Date(now.getTime() - APPLE_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const batches: StatsRow[][] = [];
  const problems: string[] = [];
  for (const report of APPLE_REPORTS) {
    try {
      const listed = await get(`/analyticsReportRequests/${ongoing.id}/reports?filter%5Bcategory%5D=${report.category}&limit=200`);
      const matches = listed.filter((r) => report.match.test(r.attributes.name));
      // The Standard version omits detail we do not store, and its totals are the fuller ones.
      const chosen = matches.find((r) => !/detailed/i.test(r.attributes.name));
      if (!chosen) {
        problems.push(`App Store ${report.label}: no matching report yet. Apple listed: ${listed.map((r) => r.attributes.name).join(", ") || "none"}`);
        continue;
      }
      const instances = (await get(`/analyticsReports/${chosen.id}/instances?filter%5Bgranularity%5D=DAILY&limit=200`))
        .filter((i) => i.attributes.processingDate >= since)
        .sort((a, b) => a.attributes.processingDate.localeCompare(b.attributes.processingDate));
      const perInstance: StatsRow[][] = [];
      for (const instance of instances) {
        const table: Record<string, string>[] = [];
        for (const segment of await get(`/analyticsReportInstances/${instance.id}/segments`)) {
          // The segment address is already signed; it must not get our token.
          const file = await request(segment.attributes.url);
          if (!file.ok) throw await failed(file, `App Store ${report.label} file`);
          for (const row of parseTable(await decodeReport(new Uint8Array(await file.arrayBuffer())))) table.push(row);
        }
        perInstance.push(report.parse(table, config.appId));
      }
      batches.push(latestPerDate(perInstance));
    } catch (err) {
      problems.push(message(err));
    }
  }
  return { batches, problems };
}
