// SEC statements for the watchlist (4 Dec 2026): for every watchlist company that files with the SEC (10-K/10-Q, 20-F or
// 40-F), reads EDGAR's XBRL "companyfacts" file and saves income statement, balance sheet and cash flow in Alpha Vantage's
// field names (annualReports / quarterlyReports, values as strings, "None" when missing), so the stock-verdict skill can use
// them before Alpha Vantage (free, official, and with each year's `filed` date). Output: data/sec/<SEC ticker>.json and
// data/sec/index.json (watchlist symbol → SEC ticker, file, last update).
// Sources: https://www.sec.gov/files/company_tickers.json and https://data.sec.gov/api/xbrl/companyfacts/CIK##########.json
// (public domain US government data). SEC fair-access rules: a descriptive User-Agent, at most 10 requests a second; this
// job sends one request at a time. A company that fails keeps its previous file; a new file with fewer annual years than
// the saved one is not written.
// Usage: node scripts/sec-statements.mjs [TICKER ...]   (no arguments = watchlist.txt)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { fetchText, sleep } from "./lib/net.mjs";
const { ttm, oneSeries } = createRequire(import.meta.url)("../decision.js");   // same 12-month rule as the page

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "sec");
const SEC_UA = process.env.SEC_UA || "StockGlass personal research wassim96-dot@users.noreply.github.com";   // SEC wants "name + e-mail"; GitHub no-reply address, never a real one
const YEARS = 10, QUARTERS = 12;

// Watchlist symbols listed outside the US whose company also files with the SEC under another ticker (ADR or US listing).
export const SEC_ALIAS = {
  "AZN.ST": "AZN", "SAN.PA": "SNY", "TTE.PA": "TTE", "ABI.BR": "BUD", "EQNR.OL": "EQNR", "RACE.MI": "RACE", "ENI.MI": "E",
  "SAN.MC": "SAN", "NOVN.SW": "NVS", "GSK.L": "GSK", "ABX.TO": "B", "RY.TO": "RY", "ENB.TO": "ENB", "SHOP.TO": "SHOP",
  "CP.TO": "CP", "BN.TO": "BN", "LOGN.SW": "LOGI",
};
// watchlist symbol → SEC ticker to try (null = not an SEC filer: suffix without alias, index, crypto)
export const secTicker = s => SEC_ALIAS[s] ?? (/^[A-Z][A-Z0-9-]*$/.test(s) && !/-USD$/.test(s) ? s : null);

// Diluted EPS and diluted weighted-average shares (audit M03, 11 Dec 2026; not Alpha Vantage fields: build_input.py reads them
// as `dilutedEPS` / `dilutedAverageShares`). Basic only when no diluted figure is tagged (no dilutive securities).
const EPS_C = [["us-gaap", "EarningsPerShareDiluted"], ["us-gaap", "EarningsPerShareBasicAndDiluted"], ["ifrs-full", "DilutedEarningsLossPerShare"],
  ["us-gaap", "EarningsPerShareBasic"], ["ifrs-full", "BasicEarningsLossPerShare"]];
const DSH_C = [["us-gaap", "WeightedAverageNumberOfDilutedSharesOutstanding"], ["us-gaap", "WeightedAverageNumberOfShareOutstandingBasicAndDiluted"],
  ["ifrs-full", "AdjustedWeightedAverageShares"], ["us-gaap", "WeightedAverageNumberOfSharesOutstandingBasic"], ["ifrs-full", "WeightedAverageShares"]];
// Alpha Vantage field → XBRL concepts, first match wins for each period (companies switch concepts over the years).
const G = "us-gaap", I = "ifrs-full";
export const MAP = {
  oneoff: {
    wd: [[G, "AssetImpairmentCharges"], [G, "GoodwillAndIntangibleAssetImpairment"], [G, "GoodwillImpairmentLoss"], [G, "ImpairmentOfIntangibleAssetsExcludingGoodwill"], [G, "ImpairmentOfLongLivedAssetsHeldForUse"], [I, "ImpairmentLossRecognisedInProfitOrLossGoodwill"], [I, "ImpairmentLossRecognisedInProfitOrLoss"]],
    gain: [[G, "GainLossOnSaleOfBusiness"], [G, "DisposalGroupNotDiscontinuedOperationGainLossOnDisposal"]],
    disc: [[G, "IncomeLossFromDiscontinuedOperationsNetOfTax"], [G, "IncomeLossFromDiscontinuedOperationsNetOfTaxAttributableToReportingEntity"], [I, "ProfitLossFromDiscontinuedOperations"]],
  },
  income: {
    totalRevenue: [[G, "Revenues"], [G, "RevenueFromContractWithCustomerExcludingAssessedTax"], [G, "RevenueFromContractWithCustomerIncludingAssessedTax"],
      [G, "SalesRevenueNet"], [G, "SalesRevenueGoodsNet"], [G, "SalesRevenueServicesNet"], [G, "RevenuesNetOfInterestExpense"], [I, "Revenue"], [I, "RevenueFromContractsWithCustomers"], [I, "RevenueFromSaleOfGoods"]],
    grossProfit: [[G, "GrossProfit"], [I, "GrossProfit"]],
    costOfRevenue: [[G, "CostOfRevenue"], [G, "CostOfGoodsAndServicesSold"], [G, "CostOfGoodsSold"], [G, "CostOfServices"],
      [G, "CostOfGoodsAndServiceExcludingDepreciationDepletionAndAmortization"], [I, "CostOfSales"]],   // 18 Dec 2026: gross = revenue − cost when GrossProfit is not tagged
    operatingIncome: [[G, "OperatingIncomeLoss"], [I, "ProfitLossFromOperatingActivities"]],
    netIncome: [[G, "NetIncomeLoss"], [G, "ProfitLoss"], [I, "ProfitLossAttributableToOwnersOfParent"], [I, "ProfitLoss"]],
    interestExpense: [[G, "InterestExpense"], [G, "InterestExpenseNonoperating"], [G, "InterestExpenseDebt"], [G, "InterestAndDebtExpense"], [G, "InterestExpenseLongTermDebt"], [G, "InterestExpenseBorrowings"], [G, "InterestExpenseOperating"], [G, "InterestExpenseOther"], [I, "InterestExpense"], [I, "InterestExpenseOnBorrowings"], [G, "InterestPaidNet"], [G, "InterestPaid"], [I, "InterestPaidClassifiedAsOperatingActivities"], [I, "InterestPaidClassifiedAsFinancingActivities"]],
    // interest paid in cash last. Never ifrs-full FinanceCosts (clean-up audit of 22 Dec 2026, item 1): it is the gross finance expense with currency and
    // derivative losses, whose gains sit in finance income (Eni 2025: 8,170 m€ against 7,196 m€), and it made Eni and AB InBev fail the interest test
    incomeBeforeTax: [[G, "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest"],
      [G, "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"], [I, "ProfitLossBeforeTax"]],
    incomeTaxExpense: [[G, "IncomeTaxExpenseBenefit"], [I, "IncomeTaxExpenseContinuingOperations"]],
    sellingGeneralAndAdministrative: [[G, "SellingGeneralAndAdministrativeExpense"], [I, "SellingGeneralAndAdministrativeExpense"]],
    depreciationAndAmortization: [[G, "DepreciationDepletionAndAmortization"], [G, "DepreciationAndAmortization"], [G, "DepreciationAmortizationAndAccretionNet"],
      [G, "Depreciation"], [I, "DepreciationAndAmortisationExpense"], [I, "AdjustmentsForDepreciationAndAmortisationExpense"], [I, "DepreciationAmortisationAndImpairmentLossReversalOfImpairmentLossRecognisedInProfitOrLoss"]],
  },
  balance: {
    totalAssets: [[G, "Assets"], [I, "Assets"]],
    totalCurrentAssets: [[G, "AssetsCurrent"], [I, "CurrentAssets"]],
    totalCurrentLiabilities: [[G, "LiabilitiesCurrent"], [I, "CurrentLiabilities"]],
    cashAndCashEquivalentsAtCarryingValue: [[G, "CashAndCashEquivalentsAtCarryingValue"], [G, "Cash"], [G, "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"], [I, "CashAndCashEquivalents"]],
    cashAndShortTermInvestments: [[G, "CashCashEquivalentsAndShortTermInvestments"]],
    shortTermInvestments: [[G, "ShortTermInvestments"], [G, "MarketableSecuritiesCurrent"], [G, "AvailableForSaleSecuritiesDebtSecuritiesCurrent"], [G, "DebtSecuritiesCurrent"], [G, "DebtSecuritiesAvailableForSaleExcludingAccruedInterestCurrent"], [I, "CurrentInvestments"]],   // DebtSecuritiesCurrent: NVIDIA since its January 2026 accounts (item 4), the next one DexCom; its listed shares (EquitySecuritiesFvNi) are not cash
    currentNetReceivables: [[G, "AccountsReceivableNetCurrent"], [G, "ReceivablesNetCurrent"], [I, "TradeAndOtherCurrentReceivables"]],
    inventory: [[G, "InventoryNet"], [I, "Inventories"]],
    propertyPlantEquipment: [[G, "PropertyPlantAndEquipmentNet"], [G, "PropertyPlantAndEquipmentAndFinanceLeaseRightOfUseAssetAfterAccumulatedDepreciationAndAmortization"], [I, "PropertyPlantAndEquipment"]],
    longTermDebt: [[G, "LongTermDebtNoncurrent"], [G, "LongTermDebtAndCapitalLeaseObligations"], [G, "LongTermNotesPayable"], [G, "SeniorLongTermNotes"], [G, "UnsecuredLongTermDebt"], [G, "ConvertibleLongTermNotesPayable"], [G, "ConvertibleNotesPayableNoncurrent"], [G, "LongTermLineOfCredit"], [G, "SeniorNotes"], [I, "NoncurrentPortionOfNoncurrentBorrowings"], [I, "LongtermBorrowings"]],
    shortTermDebt: [[G, "DebtCurrent"], [G, "LongTermDebtAndCapitalLeaseObligationsCurrent"], [I, "CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings"]],
    totalShareholderEquity: [[G, "StockholdersEquity"], [G, "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"], [I, "EquityAttributableToOwnersOfParent"], [I, "Equity"]],
    leaseLiabilities: [[I, "LeaseLiabilities"]],   // IFRS filers (25 Dec 2026, independent audit F15): profit leaves the rent out, so the lease debt belongs in the debt tests
    retainedEarnings: [[G, "RetainedEarningsAccumulatedDeficit"], [I, "RetainedEarnings"]],
    commonStockSharesOutstanding: [[G, "CommonStockSharesOutstanding"]],
  },
  cashflow: {
    operatingCashflow: [[G, "NetCashProvidedByUsedInOperatingActivities"], [G, "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"], [I, "CashFlowsFromUsedInOperatingActivities"]],
    capitalExpenditures: [[G, "PaymentsToAcquirePropertyPlantAndEquipment"], [G, "PaymentsToAcquireProductiveAssets"], [G, "PaymentsToAcquireOtherPropertyPlantAndEquipment"], [G, "PaymentsForCapitalImprovements"], [G, "PaymentsToAcquireOtherProductiveAssets"],
      [G, "PaymentsToAcquireMachineryAndEquipment"], [G, "PaymentsToExploreAndDevelopOilAndGasProperties"], [G, "PaymentsToAcquireOilAndGasPropertyAndEquipment"], [I, "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"], [I, "PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets"]],
    dividendPayout: [[G, "PaymentsOfDividends"], [G, "PaymentsOfDividendsCommonStock"], [I, "DividendsPaidClassifiedAsFinancingActivities"]],
    dividendPayoutCommonStock: [[G, "PaymentsOfDividendsCommonStock"]],
    paymentsForRepurchaseOfCommonStock: [[G, "PaymentsForRepurchaseOfCommonStock"], [I, "PaymentsToAcquireOrRedeemEntitysShares"]],
    paymentsForRepurchaseOfEquity: [[G, "PaymentsForRepurchaseOfEquity"]],
    // 22 Dec 2026 (audit P0-06), for owner earnings: pay in shares, software and other intangibles, IFRS lease repayments and interest under financing
    stockBasedCompensation: [[G, "ShareBasedCompensation"], [G, "AllocatedShareBasedCompensationExpense"], [G, "ShareBasedCompensationIncludingDiscontinuedOperations"], [I, "AdjustmentsForSharebasedPayments"], [I, "ExpenseFromSharebasedPaymentTransactionsWithEmployees"], [I, "ExpenseFromEquitysettledSharebasedPaymentTransactions"]],
    capitalizedSoftware: [[G, "PaymentsToDevelopSoftware"], [G, "PaymentsForSoftware"], [G, "PaymentsToAcquireSoftware"], [G, "PaymentsForCapitalizedSoftware"]],
    purchaseOfIntangibles: [[G, "PaymentsToAcquireIntangibleAssets"], [I, "PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities"], [I, "PurchaseOfIntangibleAssets"]],
    leasePrincipalFinancing: [[I, "PaymentsOfLeaseLiabilitiesClassifiedAsFinancingActivities"], [I, "RepaymentsOfLeaseLiabilities"]],
    interestPaidFinancing: [[I, "InterestPaidClassifiedAsFinancingActivities"]],
    proceedsFromIssuanceOfCommonStock: [[G, "ProceedsFromIssuanceOfCommonStock"], [I, "ProceedsFromIssuingShares"]],
  },
};
// short-term debt pieces, summed when no total current debt is given
const ST_PARTS = [[G, "LongTermDebtCurrent"], [G, "ShortTermBorrowings"], [G, "CommercialPaper"], [I, "ShorttermBorrowings"], [I, "CurrentPortionOfLongtermBorrowings"]];
/* (25 Dec 2026) Novartis tags its long-term bonds alone as "Borrowings" and its commercial paper apart: 27.3 + 1.5 bn$ were read for 27.9 + 5.6 bn$ in the 2025 report.
   Where Borrowings minus its current portion is exactly the line "other non-current financial liabilities", that line and "other current financial liabilities" are the company's own
   debt totals; an annual report that proves it holds for the half-years too, which tag these two lines only */
const FIN_NC = [[I, "OtherNoncurrentFinancialLiabilities"]], FIN_C = [[I, "OtherCurrentFinancialLiabilities"]];
// principal due by year, from the latest annual report (22 Dec 2026): next 12 months + year two, for the "debt due in 24 months" test
const DUE = [[[G, "LongTermDebtMaturitiesRepaymentsOfPrincipalInNextTwelveMonths"], [G, "LongTermDebtAndCapitalLeaseObligationsMaturitiesRepaymentsOfPrincipalInNextTwelveMonths"]], [[G, "LongTermDebtMaturitiesRepaymentsOfPrincipalInYearTwo"], [G, "LongTermDebtAndCapitalLeaseObligationsMaturitiesRepaymentsOfPrincipalInYearTwo"]]];
// any borrowing concept at all: a filer that tags none of them in 3 years, and no interest, has no debt to report
const DEBT_NO = /AtCarryingValue|Facility|Capacity|FaceAmount|Fee|Percent|Repurchase|FairValue|Unamortized|Periodic|Term$|Issuance|Extinguish|Repay|Proceeds/, DEBT_RX = /^(LongTermDebt|ShortTermBorrowings|DebtCurrent|DebtInstrument(CarryingAmount|FaceAmount)|CommercialPaper|LineOfCredit|(Senior|Convertible|Unsecured|Secured).*(Notes|Debt)|NotesPayable|LongTermNotes|Borrowings|.*NoncurrentBorrowings|LongtermBorrowings|ShorttermBorrowings|InterestExpenseDebt)/;
const ANNUAL_FORMS = /^(10-K|10-KT|20-F|40-F)(\/A)?$/;
const DAY = 864e5, days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// Facts of one concept in one unit → { dur: Map("start|end" → {start,end,val,filed,first,annual}), inst: Map(end → {val,filed}) }
// Restated values win (latest filing); `first` keeps the first time the period was published (for `filed`).
function index(list = []) {
  const dur = new Map(), inst = new Map();
  for (const f of list) {
    if (!isFinite(f.val) || !f.end) continue;
    if (f.start) {
      const k = f.start + "|" + f.end, o = dur.get(k), annual = ANNUAL_FORMS.test(f.form || "");
      if (!o) dur.set(k, { start: f.start, end: f.end, val: f.val, filed: f.filed, first: annual ? f.filed : null });
      else {
        if ((f.filed || "") >= (o.filed || "")) { o.val = f.val; o.filed = f.filed; }
        if (annual && (!o.first || f.filed < o.first)) o.first = f.filed;
      }
    } else {
      const o = inst.get(f.end);
      if (!o || (f.filed || "") >= (o.filed || "")) inst.set(f.end, { val: f.val, filed: f.filed });
    }
  }
  return { dur, inst };
}
// Annual values (period 340–380 days) by end date, and discrete quarters (80–100 days) by end date: given directly, or
// the difference of two year-to-date values with the same start (10-Q cash flows are year-to-date; Q4 = year − 9 months).
export function periods({ dur }) {
  const annual = new Map(), quarter = new Map(), byStart = new Map();
  for (const p of dur.values()) {
    const n = days(p.start, p.end);
    if (n >= 340 && n <= 380) { const o = annual.get(p.end); if (!o || Math.abs(n - 365) < Math.abs(days(o.start, o.end) - 365)) annual.set(p.end, p); }
    if (n >= 80 && n <= 100) quarter.set(p.end, { val: p.val, filed: p.filed });
    if (n >= 80 && n <= 380) { if (!byStart.has(p.start)) byStart.set(p.start, []); byStart.get(p.start).push(p); }
  }
  for (const list of byStart.values()) {
    list.sort((a, b) => a.end < b.end ? -1 : 1);
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i], gap = days(a.end, b.end);
      if (gap >= 80 && gap <= 100 && !quarter.has(b.end)) quarter.set(b.end, { val: b.val - a.val, filed: b.filed, derived: true });
    }
  }
  return { annual, quarter };
}

// The reporting currency: the money unit of the most recent facts of the main concepts (a company that changed currency, such
// as Nebius from roubles to dollars, reports in its current one; older years in the other currency stay "None").
export function currencyOf(facts) {
  const n = {};
  for (const [tx, c] of [[G, "Revenues"], [G, "Assets"], [G, "NetIncomeLoss"], [I, "Revenue"], [I, "Assets"], [I, "ProfitLoss"],
    [G, "RevenueFromContractWithCustomerExcludingAssessedTax"], [G, "StockholdersEquity"], [I, "EquityAttributableToOwnersOfParent"]])
    for (const [u, l] of Object.entries(facts[tx]?.[c]?.units || {})) if (/^[A-Z]{3}$/.test(u)) {
      const o = n[u] || (n[u] = { last: "", count: 0 }); o.count += l.length;
      for (const f of l) if (f.end > o.last) o.last = f.end;
    }
  return Object.entries(n).sort((a, b) => b[1].last.localeCompare(a[1].last) || b[1].count - a[1].count)[0]?.[0] || "USD";
}
// Revenue under the company's own XBRL namespace (some IFRS filers, e.g. Novartis, tag net sales with their own concept):
// tried after every standard concept, names like Revenue(s), NetSales, TotalRevenues, NetSalesToThirdParties…
const STD_NS = new Set([G, I, "dei", "srt", "invest"]);
const OWN_REV = /^(Total)?(Net)?(Sales|Revenues?)(ToThirdParties)?(FromContinuingOperations)?$/;
export const ownRevenue = facts => Object.keys(facts).filter(t => !STD_NS.has(t)).flatMap(t => Object.keys(facts[t] || {}).filter(c => OWN_REV.test(c)).sort((a, b) => a.length - b.length).map(c => [t, c]));

// (22 Dec 2026, item 4) the newest balance sheet lost its short-term investments although a report of the last 18 months had them for at least a
// quarter of the cash pile: the company probably changed the tag (NVIDIA, January 2026). Returns the last date with them, else null.
export function lostSecurities(st) {
  const n = v => v == null || v === "None" ? null : +v, B = [...(st.balance.quarterlyReports || []), ...(st.balance.annualReports || [])].sort((a, b) => a.fiscalDateEnding < b.fiscalDateEnding ? 1 : -1);
  if (!B.length || n(B[0].shortTermInvestments) != null || (n(B[0].cashAndShortTermInvestments) || 0) > (n(B[0].cashAndCashEquivalentsAtCarryingValue) || 0)) return null;
  const p = B.find(b => n(b.shortTermInvestments) > 0); if (!p || days(p.fiscalDateEnding, B[0].fiscalDateEnding) > 550) return null;
  return n(p.shortTermInvestments) >= .25 * (n(p.cashAndShortTermInvestments) || Infinity) ? p.fiscalDateEnding : null;
}

// Alpha Vantage shape → the rows decision.js reads (positive flows, numbers), 22 Dec 2026
const N = v => v == null || v === "None" ? null : +v;
export function decisionRows(st) {
  /* a report that tags only its short-term debt, by a company whose recent annual reports tag long-term debt, has no usable total: left empty, so the
     last full balance sheet counts (T-Mobile: 6 bn in a quarter against 86 bn in the annual report) */
  const ltdKnown = (st.balance.annualReports || []).slice(0, 3).some(b => N(b.longTermDebt) > 0);
  const row = (i, b, c) => { const l = N(b.longTermDebt), k = N(b.shortTermDebt), sw = N(c.capitalizedSoftware), ig = N(c.purchaseOfIntangibles), rv = N(i.totalRevenue), nd = st.no_debt_tagged && l == null && k == null && !(Math.abs(N(i.interestExpense) || 0) > .005 * (rv || Infinity)), d1 = N(b.debtDueNextYear), d2 = N(b.debtDueYearTwo);
    const o = { end: i.fiscalDateEnding, filed: i.filed, rev: N(i.totalRevenue), gross: N(i.grossProfit), op: N(i.operatingIncome), ni: N(i.netIncome), eps: N(i.dilutedEPS), dsh: N(i.dilutedAverageShares), int: N(i.interestExpense), dep: N(i.depreciationAndAmortization), pretax: N(i.incomeBeforeTax), tax: N(i.incomeTaxExpense),
      shares: N(b.commonStockSharesOutstanding), debt: nd ? 0 : l == null && (k == null || ltdKnown || Math.abs(N(i.interestExpense) || 0) > .15 * k) ? null : (l || 0) + (k || 0), cash: N(b.cashAndShortTermInvestments), equity: N(b.totalShareholderEquity), due12: nd ? 0 : k != null ? k : d1, due24: d1 != null && d2 != null ? Math.max(d1, k || 0) + d2 : null, nodebt: nd ? 1 : null,   // sg_v 9 (audit F07): "no debt line found" is not proof of no debt, so the decision file checks it
      ocf: N(c.operatingCashflow), capex: N(c.capitalExpenditures), intang: sw == null && ig == null ? null : Math.abs(sw || 0) + Math.abs(ig || 0), sbc: N(c.stockBasedCompensation), leasedebt: N(b.leaseLiabilities), lease: N(c.leasePrincipalFinancing), intfin: N(c.interestPaidFinancing),
      div: N(c.dividendPayout) ?? N(c.dividendPayoutCommonStock), buy: N(c.paymentsForRepurchaseOfCommonStock) ?? N(c.paymentsForRepurchaseOfEquity) };
    for (const k2 in o) if (o[k2] == null) delete o[k2]; return o; };
  const all = kind => st.income[kind].map((x, q) => row(x, st.balance[kind][q] || {}, st.cashflow[kind][q] || {})).reverse();
  const annual = all("annualReports"), Q = all("quarterlyReports"), t = ttm(Q, ["rev", "gross", "op", "ni", "ocf", "capex", "intang", "sbc", "int", "dep", "div", "buy", "pretax", "tax"]), b = Q[Q.length - 1], la = annual[annual.length - 1];
  if (t) { for (const k in t) if (t[k] == null) delete t[k]; if (b.dsh > 0) t.dsh = b.dsh; if (la && t.end <= la.end) t.end = null; }
  /* (23 Dec 2026) sales of the 12 months before those: eight quarters in a row, else left out. Shown beside the decision ("now"), read by no test */
  if (t && t.end && t.rev != null) { const p = Q.slice(-8, -4), z = p.length === 4 && ttm(p, ["rev"]); if (z && z.rev > 0 && days(z.end, t.end) >= 355 && days(z.end, t.end) <= 375) t.rev_prev = z.rev; }
  const bal = b && la && b.end > la.end ? b : la, balance = bal ? Object.fromEntries(["end", "debt", "nodebt", "cash", "equity", "shares", "due12", "leasedebt"].filter(k => bal[k] != null).map(k => [k, bal[k]])) : null;
  /* (22 Dec 2026, item 3) the rest of the same balance sheet, so the page can put 12-month profit over capital of the same dates */
  if (balance) { const raw = [...(st.balance.quarterlyReports || []), ...(st.balance.annualReports || [])].find(r => r.fiscalDateEnding === balance.end) || {};
    for (const [k, f] of [["assets", "totalAssets"], ["ca", "totalCurrentAssets"], ["cl", "totalCurrentLiabilities"], ["inv", "inventory"]]) if (N(raw[f]) != null) balance[k] = N(raw[f]); }
  if (balance && la && la.due24 != null) { balance.due24 = la.due24; balance.due24_end = la.end; }
  /* (23 Dec 2026) the newest quarter beside the same quarter a year earlier: shown on the card, read by no test.
     A quarter older than the last annual report is not the newest: then nothing is shown */
  /* the fourth quarter is not filed on its own: the year minus its three quarters */
  const Q4 = annual.map(y => { const s = Q.filter(r => days(r.end, y.end) > 60 && days(r.end, y.end) < 300); if (Q.some(r => r.end === y.end) || s.length !== 3) return null;
    return { end: y.end, ...Object.fromEntries(["rev", "op", "ni"].map(k => [k, y[k] == null || s.some(r => r[k] == null) ? null : y[k] - s.reduce((m, r) => m + r[k], 0)])) }; }).filter(Boolean), QA = [...Q, ...Q4].sort((x, y) => x.end < y.end ? -1 : 1);
  const nq = QA[QA.length - 1], pq = nq && QA.find(r => Math.abs(days(r.end, nq.end) - 364) <= 20), few = r => Object.fromEntries(["end", "rev", "op", "ni"].filter(k => r[k] != null).map(k => [k, r[k]]));
  const latest = pq && (nq.op != null || nq.rev != null) && !(la && la.end > nq.end) ? { ...few(nq), months: 3, prev: few(pq) } : null;
  for (const o of st.one_offs || []) { const r = [t, ...annual].find(x => x && x.end === o.end); if (r) Object.assign(r, o); }   // write-downs, gain on businesses sold, discontinued businesses
  const lost = lostSecurities(st);
  return { currency: st.reportedCurrency, ifrs: st.ifrs, revenue_concept: st.revenue_concept, annual, ttm: t && t.end ? t : null, balance, ...(latest ? { latest } : {}), ...(lost ? { securities_lost: lost } : {}) };
}

/* (27 Dec 2026, owner's request) the accounts as they were known after each report of the last 6 years, for "now against its own past" (SGView.past in view.js):
   f filing date, e period end, eps, rev, fcf, eb (operating profit + depreciation), nd (debt − cash), eq, sh (diluted shares), each over the last 12 months of that day, else its last
   fiscal year. Built with the same functions as sg_d from the filings published by that day only; share figures as filed (splits are applied by the reader). Shown, never scored. */
const HIST_FORMS = /^(10-K|10-KT|10-Q|10-QT|20-F|40-F)(\/A)?$/, HIST_DAYS = 2300;
export function histRows(cf, now = new Date()) {
  const facts = cf.facts || {}, use = new Set([MAP.oneoff, MAP.income, MAP.balance, MAP.cashflow].flatMap(o => Object.values(o).flat()).concat(EPS_C, DSH_C, ST_PARTS, FIN_NC, FIN_C, [[I, "Borrowings"], [I, "CurrentPortionOfLongtermBorrowings"], [G, "LongTermDebt"], ["dei", "EntityCommonStockSharesOutstanding"]], ownRevenue(facts)).map(x => x.join(":")));
  const iso = d => new Date(+now - d * DAY).toISOString().slice(0, 10), from = iso(HIST_DAYS), old = iso(HIST_DAYS + 1500), L = [], D = new Set();
  const key = new Set([...MAP.income.totalRevenue, ...MAP.income.netIncome, ...MAP.cashflow.operatingCashflow].map(x => x.join(":")));
  for (const [ns, o] of Object.entries(facts)) for (const [n, c] of Object.entries(o || {})) { const id = ns + ":" + n; if (!use.has(id) && !DEBT_RX.test(n)) continue;
    for (const [u, l] of Object.entries((c && c.units) || {})) { const k = (l || []).filter(x => x.end >= old && x.filed); if (!k.length) continue; L.push([ns, n, u, k]); if (key.has(id)) for (const x of k) if (x.filed >= from && HIST_FORMS.test(x.form || "")) D.add(x.filed); } }
  const out = [], r = (v, d) => v == null || !isFinite(v) ? null : +v.toFixed(d), both = (t, y, a, b) => t && t[a] != null && t[b] != null ? t : y;
  for (const f of [...D].sort()) {
    const F = {}; for (const [ns, n, u, k] of L) { const x = k.filter(z => z.filed <= f); if (x.length) ((F[ns] = F[ns] || {})[n] = F[ns][n] || { units: {} }).units[u] = x; }
    let d; try { const st = toStatements({ facts: F }, "");
      /* sales of the fourth quarter when the year and the quarters carry different tags (Alphabet 2020): the year minus its three quarters */
      for (const q of st.income.quarterlyReports) { if (q.totalRevenue !== "None") continue; const yr = st.income.annualReports.find(a => a.fiscalDateEnding === q.fiscalDateEnding), p = st.income.quarterlyReports.filter(z => { const n = days(z.fiscalDateEnding, q.fiscalDateEnding); return n > 60 && n < 300 && z.totalRevenue !== "None"; });
        if (yr && yr.totalRevenue !== "None" && p.length === 3) q.totalRevenue = String(+yr.totalRevenue - p.reduce((s, z) => s + +z.totalRevenue, 0)); }
      d = decisionRows(st); } catch { continue; }
    const t = d.ttm, y = d.annual[d.annual.length - 1] || {}, b = d.balance || {}, v = k => t && t[k] != null ? t[k] : y[k], c = both(t, y, "ocf", "capex"), p = both(t, y, "op", "dep"), sh = (t && t.dsh) || y.dsh || y.shares;
    if (!(t || y.end)) continue;
    const o = { f, e: (t || y).end, eps: r(t && t.ni != null && sh > 0 ? t.ni / sh : y.eps != null ? y.eps : y.ni != null && sh > 0 ? y.ni / sh : null, 4), rev: r(v("rev"), 0), fcf: c.ocf != null && c.capex != null ? r(c.ocf - Math.abs(c.capex), 0) : null, eb: p.op != null && p.dep != null ? r(p.op + p.dep, 0) : null,
      nd: [b, y].filter(x => x.debt != null && x.cash != null).map(x => r(x.debt - x.cash, 0))[0] ?? null, eq: r(b.equity, 0), sh: r(sh, 0) };
    for (const k in o) if (o[k] == null) delete o[k];
    const z = out[out.length - 1], same = z && Object.keys({ ...z, ...o }).every(k => k === "f" || z[k] === o[k]); if (!same) out.push(o);
  }
  return out;
}

const S = v => v == null || !isFinite(v) ? "None" : String(Math.round(v));
const S4 = v => v == null || !isFinite(v) ? "None" : String(Math.round(v * 1e4) / 1e4);   // per-share values keep their decimals
const desc = m => [...m.keys()].sort().reverse();

// companyfacts JSON → { income, balance, cashflow } in Alpha Vantage's shape (newest first)
export function toStatements(cf, symbol) {
  const facts = cf.facts || {}, cur = currencyOf(facts);
  const series = (tx, c, unit) => index(facts[tx]?.[c]?.units?.[unit]);
  const memo = new Map(), get = (tx, c) => {
    const k = tx + ":" + c; if (memo.has(k)) return memo.get(k);
    const unit = /EarningsPerShare|EarningsLossPerShare/.test(c) ? cur + "/shares" : /SharesOutstanding|ShareOutstanding|WeightedAverageShares/.test(c) ? "shares" : cur, ix = series(tx, c, unit), v = { ix, ...periods(ix) }; memo.set(k, v); return v;
  };
  // the statement dates: annual ends published in an annual report, and quarter ends, from revenue / net income / cash flow
  const revChain = [...MAP.income.totalRevenue, ...ownRevenue(facts)];
  const keyC = [...revChain, ...MAP.income.netIncome, ...MAP.cashflow.operatingCashflow];
  const aEnds = new Map(), qEnds = new Set();
  for (const [tx, c] of keyC) { const v = get(tx, c); for (const [e, p] of v.annual) if (p.first && (!aEnds.has(e) || p.first < aEnds.get(e))) aEnds.set(e, p.first); for (const e of v.quarter.keys()) qEnds.add(e); }
  const annualDates = desc(aEnds).slice(0, YEARS), quarterDates = [...qEnds].sort().reverse().slice(0, QUARTERS);
  // one revenue concept per company (22 Dec 2026, audit P0-03): the concept with the newest year, then the most years, then the larger latest value.
  // Another concept fills a missing period only where both agree within 2% in every year they share (Mastercard 5-year growth: 16.5%, not 6.8%).
  const revOne = oneSeries(revChain.map(([tx, c]) => { const v = get(tx, c); return { id: tx + ":" + c, v, pts: Object.fromEntries([...v.annual].map(([e, p]) => [e, p.val])) }; }), annualDates);
  /* (23 Dec 2026) quarters only: a second concept that gives the same sales as the chosen one in the latest year (within 0.5%) may fill a quarter even if an
     older year differs (Sonoco: the two tags agree in 2025, not in 2022, and the quarterly reports use only the second one; its last 12 months had no sales) */
  const y0 = annualDates[0], r0 = revOne[0]?.v.annual.get(y0)?.val, revNow = r0 > 0 ? revChain.map(([tx, c]) => ({ v: get(tx, c) })).filter(x => { const p = x.v.annual.get(y0); return p && Math.abs(p.val / r0 - 1) <= .005; }) : [];
  const pickRev = (end, kind) => { for (const x of kind === "quarter" ? [...revOne, ...revNow] : revOne) { const p = x.v[kind].get(end); if (p) return p.val; } return null; };
  const pickDur = (chain, end, kind) => { for (const [tx, c] of chain) { const p = get(tx, c)[kind].get(end); if (p) return p.val; } return null; };
  // shares on the cover page (dei, dated a few weeks after the period end) when the balance sheet gives none
  const coverShares = end => { let best = null; for (const [e, p] of get("dei", "EntityCommonStockSharesOutstanding").ix.inst) { const n = days(end, e); if (n >= 0 && n <= 120 && (!best || n < best.n)) best = { n, v: p.val }; } return best ? best.v : null; };
  // per-share and share-count figures are never differences of year-to-date values (Q4 EPS ≠ year − 9 months): reported periods only
  const pickRep = (chain, end, kind) => { for (const [tx, c] of chain) { const p = get(tx, c)[kind].get(end); if (p && !p.derived) return p.val; } return null; };
  const pickInst = (chain, end) => { for (const [tx, c] of chain) { const p = get(tx, c).ix.inst.get(end); if (p) return p.val; } return null; };
  /* (22 Dec 2026, item 2) quarterly depreciation only from the tag that gave the latest year: some companies tag the full figure once a year and a narrower one
     each quarter (S&P Global: 134 m$ over four quarters, 1,179 m$ in the year). Without that tag the quarters stay empty and the year's EBITDA is used. */
  const depYear = annualDates.length ? MAP.income.depreciationAndAmortization.filter(([tx, c]) => get(tx, c).annual.get(annualDates[0])).slice(0, 1) : [];
  /* …unless the quarters add up to at least the year: then the year has the narrower tag (Salesforce: 3,996 m$ over four quarters, 1,200 m$ in the year) */
  const depAll = MAP.income.depreciationAndAmortization, depQ = dates => { const v = dates.slice(0, 4).map(d => pickDur(depAll, d, "quarter")), y = annualDates.length ? pickDur(depAll, annualDates[0], "annual") : null;
    return v.length === 4 && v.every(x => x != null) && (y == null || v.reduce((s, x) => s + x, 0) >= y) ? depAll : depYear; };
  /* IFRS filers: interest under 1% of the year-end debt means the debt is newer than the interest (Genmab: 27 m$ in 2025 on 5.3 bn$ borrowed in December 2025):
     left empty, so the decision file applies its "interest not published" rule instead of showing a cover of 39 times */
  const bondsOnly = annualDates.slice(0, 2).some(d => { const [b, p, n] = [[[I, "Borrowings"]], [[I, "CurrentPortionOfLongtermBorrowings"]], FIN_NC].map(ch => pickInst(ch, d)); return b > 0 && p != null && n > 0 && b - p === n; });
  const build = (kind, dates) => {
    const inc = [], bal = [], cfl = [];
    const depC = kind === "quarter" ? depQ(dates) : null;
    for (const d of dates) {
      const base = { fiscalDateEnding: d, reportedCurrency: cur }; if (kind === "annual") base.filed = aEnds.get(d);
      const i = { ...base }; for (const [f, ch] of Object.entries(MAP.income)) i[f] = f === "totalRevenue" ? pickRev(d, kind) : pickDur(ch, d, kind);
      if (kind === "quarter") i.depreciationAndAmortization = pickDur(depC, d, kind);
      i.dilutedEPS = pickRep(EPS_C, d, kind); i.dilutedAverageShares = pickRep(DSH_C, d, kind);   // audit M03 (11 Dec 2026)
      if (i.grossProfit == null && i.costOfRevenue != null && i.totalRevenue != null) i.grossProfit = i.totalRevenue - i.costOfRevenue;   // 18 Dec 2026: from the filing
      if (i.sellingGeneralAndAdministrative == null) { const sm = pickDur([[G, "SellingAndMarketingExpense"]], d, kind), ga = pickDur([[G, "GeneralAndAdministrativeExpense"]], d, kind); if (sm != null && ga != null) i.sellingGeneralAndAdministrative = sm + ga; }
      i.ebitda = i.operatingIncome != null && i.depreciationAndAmortization != null ? i.operatingIncome + i.depreciationAndAmortization : null;
      const b = { ...base }; for (const [f, ch] of Object.entries(MAP.balance)) b[f] = pickInst(ch, d);
      if (b.longTermDebt == null) { const tot = pickInst([[G, "LongTermDebt"]], d); if (tot != null) b.longTermDebt = tot - (pickInst([[G, "LongTermDebtCurrent"]], d) || 0); }   // total minus current portion
      if (b.commonStockSharesOutstanding == null) b.commonStockSharesOutstanding = coverShares(d) ?? pickRep([[G, "WeightedAverageNumberOfDilutedSharesOutstanding"], [I, "AdjustedWeightedAverageShares"]], d, kind);   // never a year − 9 months difference
      if (bondsOnly) { const n = pickInst(FIN_NC, d), s = pickInst(FIN_C, d); if (n != null && s != null) { b.longTermDebt = n; b.shortTermDebt = s; } }
      if (b.shortTermDebt == null) { const parts = ST_PARTS.map(([tx, c]) => pickInst([[tx, c]], d)).filter(v => v != null); if (parts.length) b.shortTermDebt = parts.reduce((s, v) => s + v, 0); }
      if (b.cashAndShortTermInvestments == null && b.cashAndCashEquivalentsAtCarryingValue != null) b.cashAndShortTermInvestments = b.cashAndCashEquivalentsAtCarryingValue + (b.shortTermInvestments || 0);
      if (b.longTermDebt == null) { const all = pickInst([[I, "Borrowings"]], d); if (all != null && all >= (b.shortTermDebt || 0)) b.longTermDebt = all - (b.shortTermDebt || 0); }   // IFRS filers that tag one total (AB InBev, Ferrari, Novartis)
      if (kind === "annual" && facts[I] && !facts[G]?.Assets && i.interestExpense && Math.abs(i.interestExpense) < .01 * ((b.longTermDebt || 0) + (b.shortTermDebt || 0))) i.interestExpense = null;
      b.shortLongTermDebtTotal = null;   // no reliable total in XBRL: build_input.py adds long + short and says so
      const due = DUE.map(ch => pickInst(ch, d)); b.debtDueNextYear = due[0]; b.debtDueYearTwo = due[1];
      const c = { ...base }; for (const [f, ch] of Object.entries(MAP.cashflow)) c[f] = pickDur(ch, d, kind);
      // "productive assets" already holds software and other intangibles: not counted twice
      if (pickDur(MAP.cashflow.capitalExpenditures.slice(0, 1), d, kind) == null && pickDur([[G, "PaymentsToAcquireProductiveAssets"]], d, kind) != null) c.capitalizedSoftware = c.purchaseOfIntangibles = 0;
      if (c.capitalExpenditures != null && c.capitalExpenditures === pickDur([[I, "PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets"]], d, kind)) c.capitalizedSoftware = c.purchaseOfIntangibles = 0;   // one line for all investment (SAP, Nokia)
      for (const [arr, o] of [[inc, i], [bal, b], [cfl, c]]) arr.push(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === "fiscalDateEnding" || k === "reportedCurrency" || k === "filed" ? v : k === "dilutedEPS" ? S4(v) : S(v)])));
    }
    return [inc, bal, cfl];
  };
  const [ia, ba, ca] = build("annual", annualDates), [iq, bq, cq] = build("quarter", quarterDates);
  // a "quarter" whose income fields are all missing (e.g. only a cash-flow difference exists) is dropped from all three
  const keepQ = iq.map(r => ["totalRevenue", "netIncome", "operatingIncome"].some(k => r[k] !== "None"));
  const q = arr => arr.filter((_, k) => keepQ[k]);
  // fields the latest annual report leaves empty (so a run knows what to take from elsewhere), and the revenue concept used
  const latest = { ...(ia[0] || {}), ...(ba[0] || {}), ...(ca[0] || {}) };
  const missing = Object.keys(latest).filter(k => latest[k] === "None" && !["shortLongTermDebtTotal", "grossProfit", "inventory", "capitalExpenditures", "dilutedEPS", "dilutedAverageShares", "leaseLiabilities"].includes(k));
  /* (23 Dec 2026) one-off items, shown beside the decision and read by no test: write-downs (the largest of the tags, which overlap), gain on businesses sold, and
     the result of discontinued businesses, which says that a gain may sit outside operating profit. Each year, and the 12 months to the newest quarter =
     year + year to date − same months a year earlier. A period without the tag counts as zero: companies tag these lines only when there is an amount */
  const flow = ([tx, c]) => { const v = get(tx, c), D = [...v.ix.dur.values()], y0 = annualDates[0], y1 = annualDates[1], q0 = quarterDates.find(d => iq.some(r => r.fiscalDateEnding === d && (r.netIncome !== "None" || r.operatingIncome !== "None")));
    const span = (from, to) => { const p = D.find(x => Math.abs(days(from, x.start) - 1) <= 7 && Math.abs(days(x.end, to)) <= 10); if (p) return p.val; return [...v.quarter].filter(([e]) => days(from, e) > 60 && days(e, to) >= -10).reduce((s, x) => s + x[1].val, 0); };
    const out = Object.fromEntries(annualDates.map(d => [d, v.annual.get(d)?.val ?? 0]));
    if (y0 && y1 && q0 > y0 && days(y0, q0) < 300) { const b = new Date(Date.parse(q0) - 364 * DAY).toISOString().slice(0, 10); out[q0] = out[y0] + span(y0, q0) - span(y1, b); }
    return out; };
  const oneOff = (chain, pick) => { const F = chain.filter(([tx, c]) => facts[tx]?.[c]).map(flow), o = {}; for (const f of F) for (const d in f) if (o[d] == null || pick(f[d], o[d])) o[d] = f[d]; return o; };
  const big = (a, b) => Math.abs(a) > Math.abs(b), wd = oneOff(MAP.oneoff.wd, (a, b) => a > b), gn = oneOff(MAP.oneoff.gain, big), dc = oneOff(MAP.oneoff.disc, big);
  const one_offs = [...new Set([...Object.keys(wd), ...Object.keys(gn)])].sort().reverse().map(end => ({ end, ...(wd[end] > 0 ? { wd: wd[end] } : {}), ...(gn[end] ? { gain: gn[end] } : {}), ...(dc[end] ? { disc: dc[end] } : {}) })).filter(o => o.wd || o.gain);
  const revUsed = annualDates[0] && revOne.find(x => x.v.annual.get(annualDates[0]));
  const since = annualDates[0] || "9999", debtTags = [G, I].flatMap(tx => Object.entries(facts[tx] || {}).filter(([c, o]) => DEBT_RX.test(c) && !DEBT_NO.test(c) && Object.values(o.units || {}).some(l => l.some(f => f.end >= since && f.val > 0))).map(x => x[0])), hasDebt = debtTags.length > 0;
  return {
    reportedCurrency: cur, missing_latest: missing, revenue_concept: revUsed ? revUsed.id : null, one_offs, ifrs: !facts[G] || !facts[G].Assets, no_debt_tagged: !hasDebt, debt_tags: debtTags.slice(0, 5),
    income: { symbol, annualReports: ia, quarterlyReports: q(iq) },
    balance: { symbol, annualReports: ba, quarterlyReports: q(bq) },
    cashflow: { symbol, annualReports: ca, quarterlyReports: q(cq) },
  };
}

// Rows with their corrections (25 Dec 2026, independent audit F26): the statements are built again as of every filing date, and a row whose figures changed gets
// `history: [{ before: "2024-08-01", v: { totalRevenue: "1200" } }, …]` = the values it had before that day, newest change last. To read a past date, undo every entry whose day is later,
// newest first (skill: sec_statements.py --as-of). Yearly and quarterly rows; a value that was not published yet reads "None".
export function withHistory(cf, symbol) {
  const days = new Set(); for (const o of Object.values(cf.facts || {})) for (const c of Object.values(o || {})) for (const l of Object.values(c.units || {})) for (const f of l) if (f.filed) days.add(f.filed);
  const st = toStatements(cf, symbol), H = {}, row = (s, kind, per) => new Map(s[kind][per].map(r => [r.fiscalDateEnding, r])), KINDS = ["income", "balance", "cashflow"], PER = ["annualReports", "quarterlyReports"];
  const until = d => ({ ...cf, facts: Object.fromEntries(Object.entries(cf.facts || {}).map(([ns, o]) => [ns, Object.fromEntries(Object.entries(o || {}).map(([n, c]) => [n, { ...c, units: Object.fromEntries(Object.entries(c.units || {}).map(([u, l]) => [u, l.filter(f => (f.filed || "") <= d)])) }]))])) });
  let next = st, day = null;
  for (const d of [...days].sort().reverse()) {   // from today backwards: what did this day's filings change?
    if (day) {
      let was; try { was = toStatements(until(d), symbol); } catch { break; }
      if (was.reportedCurrency !== st.reportedCurrency) break;   // figures in another currency cannot be compared
      for (const k of KINDS) for (const q of PER) { const now = row(next, k, q); for (const [end, old] of row(was, k, q)) {
        const r = now.get(end); if (!r) continue; const v = {};
        for (const f of new Set([...Object.keys(r), ...Object.keys(old)])) if (!["fiscalDateEnding", "reportedCurrency", "filed"].includes(f) && (old[f] ?? "None") !== (r[f] ?? "None")) v[f] = old[f] ?? "None";
        if (Object.keys(v).length) (H[`${k}|${q}|${end}`] = H[`${k}|${q}|${end}`] || []).unshift({ before: day, v });
      } }
      next = was;
    }
    day = d;
  }
  for (const k of KINDS) for (const q of PER) for (const r of st[k][q]) { const h = H[`${k}|${q}|${r.fiscalDateEnding}`]; if (h) r.history = h; }
  st.history_from = [...days].sort()[0] || null; return st;   // tells a reader that a row without `history` was never changed
}

async function secJSON(url) {
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetchText(url, { timeout: 60000, accept: "application/json", headers: { "user-agent": SEC_UA } });
      if (r.status === 404) return null;
      if (r.ok) return JSON.parse(r.text);
      if (r.status === 403) throw Error(`HTTP 403 for ${url} (SEC refused the request): ${r.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300)}`);
      throw Error(`HTTP ${r.status}`);
    } catch (e) { if (k === 2 || /403/.test(e.message)) throw e; await sleep(2000 * (k + 1)); }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const watch = args.length ? args : [...new Set(fs.readFileSync(path.join(ROOT, "watchlist.txt"), "utf8").split("\n").map(l => l.replace(/#.*/, "").trim().split(/\s+/)[0]).filter(Boolean))];
  const want = new Map(); for (const s of watch) { const t = secTicker(s); if (t) { if (!want.has(t)) want.set(t, []); want.get(t).push(s); } }
  // SEC_FACTS_DIR (11 Dec 2026): companyfacts files already extracted from SEC's nightly bulk file by sec-bulk.mjs (same job);
  // then no per-company request is made, and the ticker map saved by sec-bulk.mjs is used if SEC refuses company_tickers.json.
  const LOCAL = process.env.SEC_FACTS_DIR || "";
  let cik;
  try {
    const tickers = await secJSON("https://www.sec.gov/files/company_tickers.json");
    cik = new Map(Object.values(tickers || {}).map(o => [String(o.ticker).toUpperCase(), { cik: String(o.cik_str).padStart(10, "0"), name: o.title }]));
  } catch (e) {
    if (!LOCAL) throw e;
    cik = new Map(Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, "data", "edgar", "tickers.json"), "utf8"))).map(([t, c]) => [t, { cik: c, name: null }]));
  }
  if (cik.size < 5000) throw Error(`company_tickers.json has only ${cik.size} rows`);
  fs.mkdirSync(OUT, { recursive: true });
  const ixPath = path.join(OUT, "index.json"); let ix = {}; try { ix = JSON.parse(fs.readFileSync(ixPath, "utf8")).symbols || {}; } catch {}
  let ok = 0, kept = 0, skipped = 0;
  for (const [t, syms] of want) {
    const c = cik.get(t);
    if (!c) { skipped++; continue; }   // not an SEC filer under that ticker (funds, delisted ADRs): nothing to save
    let cf = null;
    if (LOCAL) try { cf = JSON.parse(fs.readFileSync(path.join(LOCAL, `CIK${c.cik}.json`), "utf8")); } catch {}
    if (!cf) await sleep(150);
    try {
      if (!cf) cf = await secJSON(`https://data.sec.gov/api/xbrl/companyfacts/CIK${c.cik}.json`);
      if (!cf) { console.log(`${t}: no XBRL facts`); skipped++; continue; }
      const st = withHistory(cf, t), file = path.join(OUT, `${t}.json`);
      const nA = st.income.annualReports.length;
      let prevA = 0, prevCur = null; try { const o = JSON.parse(fs.readFileSync(file, "utf8")); prevA = o.income.annualReports.length; prevCur = o.reportedCurrency; } catch {}
      // fewer annual years than the saved file → keep it, unless the reporting currency changed (then the new file replaces it)
      if (!nA || (nA < Math.min(prevA, YEARS) && prevCur === st.reportedCurrency)) { console.log(`${t}: ${nA} annual reports (saved file has ${prevA}): previous file kept`); kept++; continue; }
      const out = { symbol: t, name: c.name || cf.entityName || null, cik: c.cik, watchlist: syms, source: "SEC EDGAR companyfacts (XBRL), public domain",
        updated: new Date().toISOString(), ...st };
      // unchanged apart from the time stamp → not rewritten (a daily run would otherwise rewrite every file)
      let prev = null; try { prev = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
      if (prev && JSON.stringify({ ...prev, updated: 0 }) === JSON.stringify({ ...out, updated: 0 })) out.updated = prev.updated;
      else fs.writeFileSync(file, JSON.stringify(out));
      const last = st.income.annualReports[0] || {};
      for (const s of syms) ix[s] = { sec: t, file: `${t}.json`, currency: st.reportedCurrency, last_annual: last.fiscalDateEnding, last_quarter: st.income.quarterlyReports[0]?.fiscalDateEnding || null, updated: out.updated };
      ok++; console.log(`${t}: ${nA} years, ${st.income.quarterlyReports.length} quarters, ${st.reportedCurrency}${st.missing_latest.length ? "; latest year lacks " + st.missing_latest.join(", ") : ""}`);
    } catch (e) { console.log(`${t}: ${e.message}; previous file kept`); kept++; if (/403/.test(e.message)) break; }
  }
  fs.writeFileSync(ixPath, JSON.stringify({ source: "SEC EDGAR companyfacts (XBRL), public domain", updated: new Date().toISOString(), symbols: ix }, null, 1));
  console.log(`SEC statements: ${ok} saved, ${kept} kept from before, ${skipped} not SEC filers`);
  if (!ok && kept) process.exit(1);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(e => { console.error(e.message); process.exit(1); });
