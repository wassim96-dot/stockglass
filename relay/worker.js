// StockGlass relay (Cloudflare Worker, free plan). Paste this whole file in the Worker's editor and deploy.
// It fetches only the sites StockGlass uses, so nobody can use it as an open proxy. Its address goes in
// MY_PROXY (index.html) and OWN_RELAY (scripts/lib/net.mjs), as "https://<name>.<account>.workers.dev/?url=".
const ALLOWED = ["query1.finance.yahoo.com", "query2.finance.yahoo.com", "finance.yahoo.com", "fc.yahoo.com",
  "api.nasdaq.com", "www.sec.gov", "data.sec.gov", "efts.sec.gov", "fred.stlouisfed.org", "stooq.com"];
export default {
  async fetch(req) {
    const cors = { "access-control-allow-origin": "*" };
    if (req.method === "OPTIONS") return new Response(null, { headers: { ...cors, "access-control-allow-methods": "GET" } });
    let target;
    try { target = new URL(new URL(req.url).searchParams.get("url")); } catch { return new Response("bad url", { status: 400, headers: cors }); }
    if (target.protocol !== "https:" || !ALLOWED.includes(target.hostname)) return new Response("host not allowed", { status: 403, headers: cors });
    const r = await fetch(target, { headers: { "user-agent": "Mozilla/5.0 StockGlass personal (contact via GitHub wassim96-dot)", "accept": "application/json,text/plain,*/*" } });
    const h = new Headers(cors);
    h.set("content-type", r.headers.get("content-type") || "text/plain");
    h.set("cache-control", "max-age=60");
    return new Response(r.body, { status: r.status, headers: h });
  }
};
