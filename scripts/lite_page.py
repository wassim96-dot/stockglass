#!/usr/bin/env python3
"""StockGlass Lite (26 Dec 2026): one page with every watchlist stock and Discovery's finds, read with both methods (decision file + long-term score).
   Usage: python3 scripts/lite_page.py [--out DIR]  → DIR/lite.html, published as the private "StockGlass Lite" artifact.
   An artifact cannot call Yahoo or SEC, so the page holds the last weekly run (data/latest.json) and Discovery's daily files. No figure and no rule is made here:
   the reading, its words and the look come from view.js and view.css, copied into the page. Never put holdings in it."""
import json, os, glob, argparse, datetime as dt
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ap = argparse.ArgumentParser(); ap.add_argument("--out", default=ROOT); A = ap.parse_args()
R = lambda *p: open(os.path.join(ROOT, *p), encoding="utf-8").read()
L = json.loads(R("data", "latest.json")); D = dt.date.fromisoformat
FIRST, KEEP = "2026-12-23", 60   # Discovery reads the decision file since that day; a find older than KEEP days is left out
def stock(r):
    d, lt, tm = r.get("decision") or None, r.get("long_term") or {}, r.get("timing") or {}
    if d: d = {k: d.get(k) for k in ("state", "label", "reasons", "price", "quality", "safety", "size", "base")}
    return {"s": r["sym"], "n": r.get("name"), "k": r.get("kind") or "equity", "cur": r.get("cur"), "px": r.get("price"), "w1": r.get("chg_1w"), "y1": r.get("chg_1y"), "d": d, "at": L["date"],
            "lt": lt.get("score"), "ltl": lt.get("label"), "pv": bool(lt.get("provisional")), "tm": tm.get("score"), "tml": tm.get("label"), "ne": r.get("next_earnings"), "ph": (r.get("crypto") or {}).get("phase_label")}
W = [stock(r) for r in L["results"]]; have = {x["s"].upper() for x in W}; F = {}
for f in sorted(glob.glob(os.path.join(ROOT, "data", "discovery", "2*.json"))):
    day = os.path.basename(f)[:10]
    if day < FIRST: continue
    for r in json.load(open(f, encoding="utf-8"))["results"]:
        if r["sym"].upper() in have: continue
        if not r.get("state") and r.get("lt") is None: continue
        F[r["sym"]] = {"s": r["sym"], "n": r.get("name"), "k": "equity", "at": day, "d": {"state": r.get("state") or "none", "reasons": [r["why"]] if r.get("why") else [], "exp": r.get("exp"), "over": r.get("over")},
                       "lt": r.get("lt"), "ltl": r.get("lt_label"), "pv": bool(r.get("prov")), "tm": r.get("st"), "tml": r.get("st_label")}
last = max((x["at"] for x in F.values()), default=None)
F = [x for x in F.values() if (D(last) - D(x["at"])).days <= KEEP]
G = json.loads(R("data", "glossary.json")); G = {k: G[k] for k in ("dec_file", "score_lt", "score_t", "dec_scen", "dec_range", "dec_size") if k in G}
js = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace("\u2028", "").replace("\u2029", "")
PAGE = r"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>StockGlass Lite</title>
<meta name="claude:search" content="Stock screen on one page: every watchlist stock and the daily Discovery finds, read with two methods at once, a decision file (safety, quality, price range) and a 0 to 10 long-term score. Search a stock, tap it to open its figures. Navy page with thin lines.">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex, nofollow, noarchive">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
<style>
__CSS__
html{background:var(--page)}body{margin:0;background:var(--page);min-height:100vh}
#app{max-width:720px;margin:0 auto;padding:max(14px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) 40px max(10px,env(safe-area-inset-left))}
#app header{padding:6px 14px 2px}#app h1{font-size:28px;line-height:34px;font-weight:700}#app header p,#foot{font-size:13px;line-height:18px;color:var(--ink3)}
#q{display:block;width:calc(100% - 28px);height:44px;margin:10px 14px 8px;padding:0 16px;border:0;border-radius:22px;background:var(--card);color:var(--ink);font:inherit}#q::placeholder{color:var(--ink3)}
.sg{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:0 14px 6px}.v .sg button{min-height:44px;border-radius:14px;background:var(--band);text-align:center;font-size:15px;font-weight:600}.v .sg [aria-pressed="true"]{background:var(--gold);color:var(--ong)}
.gr{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 14px 6px;border-top:1px solid var(--sep)}.gr h2{font-size:22px;line-height:28px;font-weight:700}
.it{margin:0 14px;border-top:1px solid var(--sep)}.v .it>button{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 12px;width:100%;min-height:56px;padding:9px 0 10px}
.it>button>b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.it>button>b+b{text-align:right}.it>button>small{font-size:13px;line-height:18px;color:var(--ink3)}.it>button>small+small{text-align:right;white-space:nowrap}
.op{margin:0 -14px 10px}.op .v{padding:0}.op .lk{display:inline-flex;align-items:center;min-height:44px;margin:0 14px;font-weight:600}.no{padding:20px 14px;color:var(--ink2)}#foot{padding:18px 14px 0;border-top:1px solid var(--sep);margin-top:16px}
</style></head><body><div id="app" class="v">
<header><h1>StockGlass Lite</h1><p id="when"></p></header>
<input id="q" type="search" placeholder="Search a stock" aria-label="Search a stock" autocomplete="off">
<div class="sg" role="group" aria-label="List"><button type="button" id="b-w"></button><button type="button" id="b-f"></button></div>
<main id="list"></main>
<p id="foot">Decision file passes: the price is below or inside the range that gives the required return, for a company that is safe and good enough. Long-term score passes: 7.5 or more out of 10, on at least 70% of the data. A stock that is not safe or of low quality never passes. The two are not averaged, and neither is proven to predict returns. Saved figures, not live prices. Rule-based screen, not investment advice.</p>
</div>
<script>
__VIEW__
</script>
<script>
{
const W=__W__,F=__F__,DAY="__DAY__",LAST="__LAST__",G=__G__,V=SGView,$=i=>document.getElementById(i),isN=v=>typeof v==="number"&&isFinite(v);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),pct=v=>isN(v)?V.sgn(v*100)+"%":"∅";
let tab="w",open=null;
const rd=x=>x.d?V.both(x.d.state,x.lt,x.pv):null,use=d=>["below","in_range","price_high","close"].includes(d.state),chip=x=>(V.CHIP[x.d.state]||V.CHIP.none)[0];
const SAFE={oe:"cash earned",cover:"interest cover",debt:"debt",due:"debt due",dilution:"share count",filings:"filings",capital:"capital",solvency:"capital",profit:"yearly profit",losses:"loan losses",npl:"bad loans",lcr:"cash reserve",combined:"combined ratio",reserves:"claim reserves"};
function figures(x){const d=x.d||{},P=d.price,at=V.DMY(x.at),r=[],row=V.row;
 if(isN(x.px))r.push(row("Price",isN(x.w1)?`1 week ${V.sgn(x.w1)}%${isN(x.y1)?`, 1 year ${V.sgn(x.y1)}%`:""}`:"At the last run",V.money(x.px,x.cur),"n",at,null,"The price of the saved weekly run, not a live one."));
 if(x.d&&use(d)){const e=P?P.expected:d.exp;if(isN(e)){const lo=P&&P.req_low,hi=P&&P.req_high;r.push(row("Expected return",isN(lo)?`Asked: ${V.num(lo*100)}% to ${V.num(hi*100)}% a year`:"A year, base case over 5 years",pct(e),isN(lo)?e>=hi?"s":e>=lo?"a":"w":"n",at,"dec_scen"))}
  if(!P&&isN(d.over))r.push(row("Against the range","Price against its top",V.sgn(d.over*100)+"%",d.over>0?"w":"s",at,"dec_range"))}
 if(d.quality)r.push(row("Business quality",`${d.quality.passed} of ${d.quality.known} facts met`,d.quality.level?d.quality.level[0].toUpperCase()+d.quality.level.slice(1):"Unknown",d.quality.level==="high"?"s":d.quality.level==="low"?"w":"a",at,null,"Six fixed facts: return on capital, steady margin, cash every year, profit that becomes cash, sales growth, share count. Banks and insurers have their own."));
 if(d.safety){const S=Object.entries(d.safety),bad=S.filter(z=>z[1][0]===false).map(z=>SAFE[z[0]]||z[0]),un=S.filter(z=>z[1][0]==null).map(z=>SAFE[z[0]]||z[0]);if(S.length)r.push(row("Safety checks",bad.length?`Failed: ${bad.join(", ")}`:un.length?`Unknown: ${un.join(", ")}`:"None failed",`${S.length-bad.length-un.length} of ${S.length}`,bad.length?"d":un.length?"a":"s",at,null,"Fixed tests on cash, interest, debt, share count and filings. One failed test ends the decision file."))}
 if(x.d&&use(d)&&d.size&&isN(d.size.max_weight))r.push(row("Largest position","Of your portfolio, an assumption",V.num(d.size.max_weight*100)+"%","n",at,"dec_size"));
 if(!x.d){r.push(row("Long-term score",x.ltl||"",isN(x.lt)?V.num(x.lt):"None",x.pv?"n":V.band(x.lt),at,"score_lt"),row(x.k==="equity"?"Trend strength":"Entry timing",x.tml||"",isN(x.tm)?V.num(x.tm):"None",V.band(x.tm),at,"score_t"))}
 if(x.ne&&x.ne.date)r.push(row("Next results",x.ne.confirmed?"Confirmed date":"Estimated date",V.DMY(x.ne.date),"n"," ",null,"The next report changes the accounts behind both methods."));
 return{id:"fig",t:x.d?"Figures":"Scores",s:x.d&&d.label?d.label:"",chip:"",c:"n",rows:r,folds:[],note:(d.reasons||[]).length?d.reasons.map(z=>z.charAt(0).toUpperCase()+z.slice(1)).join(". ").replace(/\.*$/,"."):""}}
function detail(x){const el=document.createElement("div");el.className="op";const box=document.createElement("div");el.append(box);const L=[];
 if(x.d)L.push(["both","l",V.bothCard({d:{...x.d,when:{cur:x.cur}},lt:x.lt,prov:x.pv,px:x.px,label:x.ltl,tm:x.tm,tmLabel:x.tml,date:V.DMY(x.at)})]);
 L.push(["fig","l",figures(x)]);V.create(box,{ns:"lite",gloss:G,open:["both","fig"]}).set(L);
 const a=document.createElement("a");a.className="lk";a.href="https://wassim96-dot.github.io/stockglass/?s="+encodeURIComponent(x.s);a.target="_blank";a.rel="noopener";a.textContent="Open the live page in StockGlass";el.append(a);return el}
function item(x){const el=document.createElement("div");el.className="it";const b=rd(x),c=x.pv||!isN(x.lt)?"n":x.lt>=V.BOTH_MIN||!x.d?V.band(x.lt):V.band(x.lt)==="w"?"w":"a",on=open===x.s;
 el.innerHTML=`<button type="button" aria-expanded="${on}"><b>${esc(x.n||x.s)}</b><b class="c${c}">${isN(x.lt)?V.num(x.lt):"None"}</b><small>${esc(x.s)}, ${esc(x.d?chip(x).toLowerCase():x.ph?x.ph.toLowerCase():x.k==="fund"?"ETF":x.k)}${tab==="f"?", "+V.DMY(x.at):""}</small><small>${x.pv?"provisional":"long-term"}</small></button>`;
 el.firstChild.onclick=()=>{const y=el.getBoundingClientRect().top;open=on?null:x.s;draw();const n=[...document.querySelectorAll(".it")].find(z=>z.dataset.s===x.s);if(n)scrollBy({top:n.getBoundingClientRect().top-y,behavior:"instant"})};
 el.dataset.s=x.s;if(on)el.append(detail(x));return el}
function draw(){const q=$("q").value.trim().toLowerCase(),hit=x=>!q||(x.s+" "+(x.n||"")).toLowerCase().includes(q),A=(tab==="w"?W:F).filter(hit),L=$("list");L.textContent="";
 $("b-w").textContent=`Watchlist ${W.filter(hit).length}`;$("b-f").textContent=`Discovery ${F.filter(hit).length}`;$("b-w").setAttribute("aria-pressed",tab==="w");$("b-f").setAttribute("aria-pressed",tab==="f");
 $("when").textContent=tab==="w"?`Weekly run of ${V.DMY(DAY)}, both methods`:LAST?`Daily picks off the watchlist, to ${V.DMY(LAST)}, both methods`:"No pick yet";
 const grp=(t,c,X)=>{if(!X.length)return;const h=document.createElement("div");h.className="gr";h.innerHTML=`<h2>${esc(t)}</h2><span class="v-chip b${c}">${X.length}</span>`;L.append(h,...X.map(item))};
 for(const k of V.BOTH_ORDER)grp(V.BOTH[k][0],V.BOTH[k][1],A.filter(x=>x.d&&rd(x).k===k).sort((a,b)=>(b.lt??-1)-(a.lt??-1)));
 grp("Funds, index, coins","n",A.filter(x=>!x.d));if(!A.length){const p=document.createElement("p");p.className="no";p.textContent="No stock matches.";L.append(p)}}
$("q").oninput=()=>{open=null;draw()};$("b-w").onclick=()=>{tab="w";open=null;draw()};$("b-f").onclick=()=>{tab="f";open=null;draw()};draw();
}
</script></body></html>
"""
out = PAGE.replace("__CSS__", R("view.css")).replace("__VIEW__", R("view.js").replace("</script", "<\\/script")).replace("__W__", js(W)).replace("__F__", js(F)).replace("__G__", js(G)).replace("__DAY__", L["date"]).replace("__LAST__", last or "")
os.makedirs(A.out, exist_ok=True); p = os.path.join(A.out, "lite.html"); open(p, "w", encoding="utf-8").write(out)
print(f"lite.html written: {len(W)} watchlist lines of {L['date']}, {len(F)} Discovery stocks to {last}, {len(out) // 1024} KB")
