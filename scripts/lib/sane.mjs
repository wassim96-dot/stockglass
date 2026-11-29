// Plausibility checks before a job saves data that came through public relays (29 Nov 2026, security check M1).
// A relay answer only has to pass a shape test, so a wrong or tampered answer could otherwise rewrite the saved history,
// move the scores and send a phone alert. These checks compare the new data with what is already saved.

// Market history: the new series must agree with the saved one on the days both cover (closes do not change after the
// fact), and the newest day must be in a sane range. Returns a list of problems (empty = fine).
export function historyProblems(prev, S, { tol = 0.01, minAgree = 0.98 } = {}) {
  const out = [];
  if (!S.length) return ["no rows"];
  const last = S[S.length - 1];
  if (!(last.vix >= 5 && last.vix <= 150)) out.push(`VIX ${last.vix} outside 5–150`);
  if (!(last.spx > 0)) out.push(`S&P 500 ${last.spx} not positive`);
  if (prev && Array.isArray(prev.rows) && prev.rows.length) {
    const c = Object.fromEntries(prev.columns.map((k, i) => [k, i])), old = new Map(prev.rows.map(r => [r[c.date], r]));
    const lastOld = prev.rows[prev.rows.length - 1];
    let n = 0, agree = 0;
    for (const s of S.slice(0, -5)) {   // the last few days can still be revised (late prints)
      const r = old.get(s.date); if (!r) continue; n++;
      const ok = k => r[c[k]] != null && Math.abs(s[k] / r[c[k]] - 1) <= tol;
      if (ok("vix") && ok("spx")) agree++;
    }
    if (n >= 250 && agree / n < minAgree) out.push(`only ${(100 * agree / n).toFixed(1)}% of ${n} saved days agree with the new series`);
    if (n < 250 && prev.rows.length > 2500) out.push(`new series covers only ${n} of the saved days`);
    const prevSpx = lastOld[c.spx];
    if (last.date > lastOld[c.date] && prevSpx > 0 && Math.abs(last.spx / prevSpx - 1) > 0.25) out.push(`S&P 500 moved ${((last.spx / prevSpx - 1) * 100).toFixed(1)}% since the last saved day`);
  }
  return out;
}

// One price against the previous saved one (same currency): a move larger than `lim` (60% by default) in one step is
// treated as a data problem rather than a market move (a stock split can also trigger it; that ticker then waits a day).
export const priceJump = (prev, next, lim = 0.6) => prev > 0 && next > 0 && Math.abs(next / prev - 1) > lim;
