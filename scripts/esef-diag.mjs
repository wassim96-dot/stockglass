// temporary diagnostic (branch esef-diag only)
const B = "https://filings.xbrl.org", UA = { "user-agent": "StockGlass diag " + (process.env.SEC_UA || "") };
const t0 = () => Date.now();
async function get(u, ms = 120000) { const s = t0(); try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(ms) }); const tx = await r.text(); return { st: r.status, ms: t0() - s, len: tx.length, tx }; } catch (e) { return { st: "ERR " + e.message, ms: t0() - s, len: 0, tx: "" }; } }
for (const [cc, sz] of [["FR", 1000], ["FR", 200], ["IT", 200], ["PL", 200]]) {
  const r = await get(`${B}/api/filings?filter[country]=${cc}&include=entity&sort=-processed&page[size]=${sz}&page[number]=1`);
  let n = "", meta = ""; try { const j = JSON.parse(r.tx); n = (j.data || []).length; meta = JSON.stringify(j.meta || j.links || {}).slice(0, 300); } catch {}
  console.log(`LIST ${cc} size=${sz}: status ${r.st}, ${r.ms} ms, ${r.len} bytes, ${n} rows ${meta}`);
}
const r = await get(`${B}/api/filings?filter[country]=BE&include=entity&sort=-processed&page[size]=1000`);
const j = JSON.parse(r.tx); const ent = new Map((j.included || []).map(x => [String(x.id), x.attributes]));
console.log("first filing attributes:", JSON.stringify(j.data[0].attributes).slice(0, 1500));
console.log("first entity attributes:", JSON.stringify((j.included || [])[0]).slice(0, 600));
for (const f of j.data) { const e = ent.get(String(f.relationships?.entity?.data?.id)) || {}; if (/UCB|AGEAS|ELIA/i.test(e.name || ""))
  console.log("BE", e.name, e.identifier, f.attributes.period_end, f.attributes.processed, "json:", f.attributes.json_url ? "yes" : "NO", "err:", f.attributes.error_count, "keys:", Object.keys(f.attributes).join(",")); }
const big = j.data.find(f => f.attributes.json_url);
if (big) { const g = await get(B + big.attributes.json_url, 180000); console.log(`one xBRL-JSON: status ${g.st}, ${g.ms} ms, ${(g.len / 1e6).toFixed(1)} MB`); }
