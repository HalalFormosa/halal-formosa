import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Server key: the new `default` secret key (SUPABASE_SECRET_KEYS is a JSON object keyed by key name),
// falling back to the legacy service_role key until that one is deactivated.
function readSecretKey(): string {
  try {
    const key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (typeof key === "string" && key !== "") return key;
  } catch { /* fall through to the legacy key */ }
  return "";
}
const SECRET_KEY = readSecretKey();

const SITE_URL = "https://halalformosa.com";
const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  SECRET_KEY || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

// Static pages with their priorities
const STATIC_PAGES = [
  { path: "/", priority: "1.0", changefreq: "weekly" },
  { path: "/about", priority: "0.8", changefreq: "monthly" },
  { path: "/contact", priority: "0.8", changefreq: "monthly" },
  { path: "/faq", priority: "0.8", changefreq: "monthly" },
  { path: "/news", priority: "0.9", changefreq: "daily" },
  { path: "/pricing", priority: "0.8", changefreq: "monthly" },
  { path: "/analytics/products", priority: "0.6", changefreq: "weekly" },
  { path: "/analytics/locations", priority: "0.6", changefreq: "weekly" },
  { path: "/privacy", priority: "0.5", changefreq: "yearly" },
  { path: "/terms", priority: "0.5", changefreq: "yearly" },
];

// Off-topic articles that the website serves with a noindex robots tag. Keep them out of the
// sitemap so it does not point search engines at pages they are told not to index.
// This list mirrors NOINDEX_SLUGS in the website repo (src/lib/articleSeo.ts).
const NOINDEX_SLUGS = new Set<string>([
  "hundreds-protest-against-taiwans-ties-with-israel-amid-genocide-in-gaza",
  "indonesia-secures-us563000-potential-halal-deals-in-bangkok",
  "the-halal-dish-that-became-one-of-nycs-most-iconic-street-foods-",
]);

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatDate(date: string): string {
  return new Date(date).toISOString().split("T")[0];
}

Deno.serve(async () => {
  try {
    // Fetch published news articles that have a slug. This client uses the server key, which
    // skips RLS, so drafts must be filtered out here.
    const { data: articles } = await supabase
      .from("news")
      .select("slug, title, header_image, updated_at, created_at")
      .eq("is_published", true)
      .not("slug", "is", null)
      .order("created_at", { ascending: false });

    const today = new Date().toISOString().split("T")[0];

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n`;
    xml += `        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"\n`;
    xml += `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n`;

    // Static pages
    for (const page of STATIC_PAGES) {
      xml += `  <url>\n`;
      xml += `    <loc>${SITE_URL}${page.path}</loc>\n`;
      xml += `    <lastmod>${today}</lastmod>\n`;
      xml += `    <changefreq>${page.changefreq}</changefreq>\n`;
      xml += `    <priority>${page.priority}</priority>\n`;
      xml += `  </url>\n`;
    }

    // Dynamic article pages
    if (articles) {
      for (const article of articles) {
        if (NOINDEX_SLUGS.has(article.slug)) continue;
        const lastmod = formatDate(article.updated_at || article.created_at);
        xml += `  <url>\n`;
        xml += `    <loc>${SITE_URL}/news/${escapeXml(article.slug)}</loc>\n`;
        xml += `    <lastmod>${lastmod}</lastmod>\n`;
        xml += `    <changefreq>weekly</changefreq>\n`;
        xml += `    <priority>0.7</priority>\n`;
        // The header image, so search engines find it without having to run the page.
        if (article.header_image && /^https?:\/\//i.test(article.header_image)) {
          xml += `    <image:image>\n`;
          xml += `      <image:loc>${escapeXml(article.header_image)}</image:loc>\n`;
          if (article.title) xml += `      <image:title>${escapeXml(article.title)}</image:title>\n`;
          xml += `    </image:image>\n`;
        }
        xml += `  </url>\n`;
      }
    }

    xml += `</urlset>`;

    return new Response(xml, {
      headers: {
        "Content-Type": "application/xml",
        "Cache-Control": "public, max-age=3600, s-maxage=3600",
        "X-Key-Source": SECRET_KEY ? "secret" : "legacy",
      },
    });
  } catch (e) {
    console.error("Sitemap generation error:", e);
    return new Response("Error generating sitemap", { status: 500 });
  }
});
