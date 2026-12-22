// StockGlass relay v3 (Cloudflare Worker, free plan). Paste this whole file in the Worker's editor and deploy.
// It fetches only the sites StockGlass uses, so nobody can use it as an open proxy. Its address goes in
// MY_PROXY (index.html) and OWN_RELAY (scripts/lib/net.mjs), as "https://<name>.<account>.workers.dev/?url=".
// v2 (10 Dec 2026):
//  - Yahoo quoteSummary / quote calls get Yahoo's cookie + crumb (fc.yahoo.com → /v1/test/getcrumb), kept ~1 hour; a 401 renews them once.
//  - A small in-memory cache of good answers only (status 200), so repeated page loads and jobs make fewer upstream calls.
//    Errors (429, 401, 5xx) are never cached. The cache lives per Worker instance and resets when Cloudflare recycles it.
// v3 (22 Dec 2026, owner's rule: never work around a refusal): one fixed User-Agent for Yahoo; a 429 is passed on as it is, no second try under
//    another name. Stooq is off the list of sites (it refuses automated reading).
const ALLOWED = ["query1.finance.yahoo.com", "query2.finance.yahoo.com", "finance.yahoo.com", "fc.yahoo.com",
  "api.nasdaq.com", "www.sec.gov", "data.sec.gov", "efts.sec.gov", "fred.stlouisfed.org"];
const YAHOO_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const OWN_UA = "Mozilla/5.0 StockGlass personal (contact via GitHub wassim96-dot)";
// SEC fair-access rules want "name + e-mail" (a browser-like User-Agent gets 403): same as scripts/sec-statements.mjs,
// GitHub no-reply address, never a real one.
const SEC_UA = "StockGlass personal research wassim96-dot@users.noreply.github.com";
// seconds a good answer is reused, by host / path
const ttlFor = u => /quoteSummary|fundamentals-timeseries/.test(u.pathname) ? 3600 : u.hostname.endsWith("yahoo.com") ? 120
  : u.hostname === "api.nasdaq.com" ? 900 : /sec\.gov$/.test(u.hostname) ? 3600 : 300;
const CACHE = new Map(), MAX_ITEMS = 300, MAX_BYTES = 1_500_000;
let yAuth = null;   // {cookie, crumb, t}

async function yahooAuth(force) {
  if (!force && yAuth && Date.now() - yAuth.t < 3500e3) return yAuth;
  const ua = YAHOO_UA;
  const c = await fetch("https://fc.yahoo.com/", { headers: { "user-agent": ua }, redirect: "manual" });
  const raw = typeof c.headers.getSetCookie === "function" ? c.headers.getSetCookie() : (c.headers.get("set-cookie") || "").split(/,(?=\s*[A-Za-z0-9_]+=)/);
  const cookie = raw.map(x => x.split(";")[0].trim()).filter(Boolean).join("; ");
  if (!cookie) throw new Error("no Yahoo cookie");
  const r = await fetch("https://query2.finance.yahoo.com/v1/test/getcrumb", { headers: { "user-agent": ua, cookie } });
  const crumb = (await r.text()).trim();
  if (!r.ok || !crumb || crumb.length > 40 || /[<{\s]/.test(crumb)) throw new Error("no Yahoo crumb");
  yAuth = { cookie, crumb, t: Date.now() };
  return yAuth;
}
const needsCrumb = u => u.hostname.endsWith("finance.yahoo.com") && /\/v10\/finance\/quoteSummary\/|\/v7\/finance\/quote\b|\/ws\/fundamentals-timeseries\//.test(u.pathname);

async function upstream(target) {
  const yahoo = target.hostname.endsWith("yahoo.com");
  for (let attempt = 0; attempt < 2; attempt++) {
    const u = new URL(target), headers = { "accept": "application/json,text/plain,*/*" };
    headers["user-agent"] = yahoo ? YAHOO_UA : /(^|\.)sec\.gov$/.test(u.hostname) ? SEC_UA : OWN_UA;
    if (needsCrumb(u)) { const a = await yahooAuth(attempt > 0); u.searchParams.set("crumb", a.crumb); headers.cookie = a.cookie; }
    const r = await fetch(u, { headers, cf: { cacheTtlByStatus: { "200-299": ttlFor(u), "300-599": 0 } } });
    if (yahoo && r.status === 401 && needsCrumb(u) && attempt < 1) { yAuth = null; continue; }   // crumb expired
    return r;
  }
}

export default {
  async fetch(req) {
    const cors = { "access-control-allow-origin": "*" };
    if (req.method === "OPTIONS") return new Response(null, { headers: { ...cors, "access-control-allow-methods": "GET" } });
    let target;
    try { target = new URL(new URL(req.url).searchParams.get("url")); } catch { return new Response("bad url", { status: 400, headers: cors }); }
    if (target.protocol !== "https:" || !ALLOWED.includes(target.hostname)) return new Response("host not allowed", { status: 403, headers: cors });
    const key = target.href, hit = CACHE.get(key);
    if (hit && Date.now() < hit.exp) return new Response(hit.body, { status: 200, headers: { ...cors, "content-type": hit.type, "cache-control": "max-age=60", "x-relay-cache": "hit" } });
    let r;
    try { r = await upstream(target); } catch (e) { return new Response("upstream error: " + e.message, { status: 502, headers: cors }); }
    const type = r.headers.get("content-type") || "text/plain", body = await r.arrayBuffer();
    if (r.status === 200 && body.byteLength <= MAX_BYTES) {
      if (CACHE.size >= MAX_ITEMS) CACHE.delete(CACHE.keys().next().value);
      CACHE.set(key, { body, type, exp: Date.now() + ttlFor(target) * 1000 });
    }
    return new Response(body, { status: r.status, headers: { ...cors, "content-type": type, "cache-control": "max-age=60", "x-relay-cache": "miss" } });
  }
};
