// StockGlass SEC statements API (11 Dec 2026): a Vercel function that answers ONLY three SEC EDGAR files the page reads,
// trimmed to the fields it uses. Not a general relay: any other address gets 400.
//   ?u=https://www.sec.gov/files/company_tickers.json            ticker → CIK list
//   ?u=https://data.sec.gov/api/xbrl/companyfacts/CIK##########.json   XBRL facts (annual reports only, + latest share count, + RPO)
//   ?u=https://data.sec.gov/submissions/CIK##########.json        filing list (filing check)
// Why: SEC answers 403 to the Cloudflare relay. SEC fair-access rules: a "name + e-mail" User-Agent (GitHub no-reply address,
// same as scripts/sec-statements.mjs) and few requests; Vercel's CDN keeps each answer for hours (Cache-Control below).
// Deployed by Vercel from this repo (project root: sec-api); every merge to main redeploys it.

// SEC_UA can be set privately in Vercel (Project → Settings → Environment Variables), e.g. "StockGlass Firstname Lastname
// you@example.com"; it never appears in the repo or the page.
const SEC_UA = process.env.SEC_UA || "StockGlass personal research wassim96-dot@users.noreply.github.com";
const ROUTES = [
  { re: /^https:\/\/www\.sec\.gov\/files\/company_tickers\.json$/, ttl: 86400, trim: j => j },
  { re: /^https:\/\/data\.sec\.gov\/api\/xbrl\/companyfacts\/CIK\d{10}\.json$/, ttl: 21600, trim: j => trimFacts(j) },
  { re: /^https:\/\/data\.sec\.gov\/submissions\/CIK\d{10}\.json$/, ttl: 10800, trim: j => trimSubmissions(j) },
];
const ANNUAL = new Set(["10-K", "10-K/A", "20-F", "20-F/A", "40-F", "40-F/A"]);
const ANY_FORM = new Set(["RevenueRemainingPerformanceObligation", "EntityCommonStockSharesOutstanding"]);   // read from 10-Qs too
const CORS = { "access-control-allow-origin": "*" };

export function trimFacts(j) {
  const facts = {};
  for (const [ns, concepts] of Object.entries((j && j.facts) || {})) {
    for (const [name, c] of Object.entries(concepts || {})) {
      const units = {};
      for (const [u, arr] of Object.entries((c && c.units) || {})) {
        const keep = (arr || []).filter(e => ANY_FORM.has(name) || ANNUAL.has(e.form))
          .map(e => ({ start: e.start, end: e.end, val: e.val, form: e.form, filed: e.filed }));
        if (keep.length) units[u] = keep;
      }
      if (Object.keys(units).length) (facts[ns] = facts[ns] || {})[name] = { units };
    }
  }
  return { cik: j.cik, entityName: j.entityName, facts };
}

export function trimSubmissions(j) {
  const r = (j && j.filings && j.filings.recent) || {}, recent = {};
  for (const k of ["form", "filingDate", "reportDate", "items", "accessionNumber"]) recent[k] = r[k] || [];
  return { cik: j.cik, name: j.name, category: j.category, filings: { recent } };
}

export async function GET(request) {
  const u = new URL(request.url).searchParams.get("u") || "";
  const route = ROUTES.find(x => x.re.test(u));
  if (!route) return new Response("only SEC company_tickers, companyfacts and submissions files", { status: 400, headers: CORS });
  let r;
  try {
    r = await fetch(u, { headers: { "user-agent": SEC_UA, "accept": "application/json" }, signal: AbortSignal.timeout(25000) });
  } catch (e) {
    return new Response("SEC did not answer", { status: 504, headers: CORS });
  }
  if (!r.ok) {   // SEC's own words (plain text, short) say why: a User-Agent it does not accept, or a blocked network
    const why = (await r.text().catch(() => "")).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
    return new Response(`SEC answered ${r.status}${why ? ": " + why : ""}`, { status: r.status === 404 ? 404 : 502, headers: { ...CORS, "x-sec-status": String(r.status) } });
  }
  let j;
  try { j = await r.json(); } catch (e) { return new Response("SEC answer was not JSON", { status: 502, headers: CORS }); }
  return new Response(JSON.stringify(route.trim(j)), {
    status: 200,
    headers: { ...CORS, "content-type": "application/json", "cache-control": `public, max-age=3600, s-maxage=${route.ttl}, stale-while-revalidate=86400` },
  });
}
