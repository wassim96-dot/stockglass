#!/usr/bin/env python3
"""Runs the Python copies of the shared rules for tests/check-copies.mjs (no network).

stdin: JSON list of calls [{"fn": "regime.fear_zone", "args": [...]}, ...]; stdout: JSON list of results ({"ok": value} or
{"err": message}). Modules: regime = scripts/regime.py (or the one given with --regime, e.g. the skill's copy);
weekly.credit_read = credit_read() taken from scripts/weekly_review.py (that file is a script, so only the function is loaded);
skill_render.credit_read = credit_read() from the skill's scripts/render.py when --render is given;
skill_score.consts = the WI, LENS, LENS_ETF, LENS_CRYPTO, TM_TIERS, TM_TIERS_ETF and SETUP_W literals of the skill's scripts/score.py
when --score is given; skill_score.setup_score = its setup_score() (short-term setup score, 28 Nov 2026); skill_score.aurelion_check =
its aurelion_check() (Aurelion card, 4 Dec 2026); skill_score.boll_note = its boll_note() (weekly Bollinger line, 18 Dec 2026); skill_score.gate_core = its gate_core() (coverage gate, 11 Dec 2026); skill_score.stop_guide / fin_kind_core / lt_tier_pick / price_check (audit of 20 Dec 2026); skill_ltvol.lt_vol = lt_vol() of the skill's scripts/ltvol.py
(Long-term volatility, 6 Dec 2026).
"""
import ast, importlib.util, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_module(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m


def load_function(path, fn, consts=None):
    """Exec only the named top-level function of a script file (plus the imports it needs and the constants given)."""
    src = open(path, encoding="utf-8").read(); tree = ast.parse(src)
    ns = dict(consts or {})
    for node in tree.body:
        if isinstance(node, (ast.Import, ast.ImportFrom)): exec(compile(ast.Module([node], []), path, "exec"), ns)
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and node.name == fn:
            exec(compile(ast.Module([node], []), path, "exec"), ns); return ns[fn]
    raise KeyError(f"{fn} not found in {path}")


def load_consts(path, names):
    """Top-level literal assignments (dicts of numbers) of a script, without running it."""
    out = {}
    for node in ast.parse(open(path, encoding="utf-8").read()).body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and getattr(node.targets[0], "id", None) in names:
            out[node.targets[0].id] = ast.literal_eval(node.value)
    return out


def main():
    args = sys.argv[1:]; opt = lambda k: args[args.index(k) + 1] if k in args else None
    mods = {"regime": load_module(opt("--regime") or os.path.join(ROOT, "scripts", "regime.py"), "regime_under_test"), "decision": load_module(os.path.join(ROOT, "scripts", "decision.py"), "decision_under_test")}
    fns = {"weekly.credit_read": lambda: load_function(os.path.join(ROOT, "scripts", "weekly_review.py"), "credit_read"),
           "weekly.checks_read": lambda: load_function(os.path.join(ROOT, "scripts", "weekly_review.py"), "checks_read", {"re": __import__("re")}),
           "weekly.both_read": lambda: load_function(os.path.join(ROOT, "scripts", "weekly_review.py"), "both_read", load_consts(os.path.join(ROOT, "scripts", "weekly_review.py"), {"BOTH_MIN", "BOTH"}))}
    if opt("--score"):
        sys.path.insert(0, os.path.dirname(os.path.abspath(opt("--score"))))   # its imports (catalyst, ownership, flows) resolve from the skill folder
        fns["skill_score.consts"] = lambda: (lambda: {k: getattr(_sm(), k) for k in ("WI", "LENS", "LENS_ETF", "LENS_CRYPTO", "TM_TIERS", "TM_TIERS_ETF", "SETUP_W", "CRYPTO_PH")})
        fns["skill_score.setup_score"] = lambda: load_function(opt("--score"), "setup_score", load_consts(opt("--score"), {"SETUP_W", "SETUP_MIN"}))
        fns["skill_score.rsi_note"] = lambda: load_function(opt("--score"), "rsi_note", {"rsi_series": load_function(opt("--score"), "rsi_series")})
        fns["skill_score.boll_note"] = lambda: load_function(opt("--score"), "boll_note")   # weekly Bollinger context line, 18 Dec 2026
        fns["skill_score.bar_windows"] = lambda: load_function(opt("--score"), "bar_windows")   # bar-count windows, 18 Dec 2026
        fns["skill_score.weekly_beta"] = lambda: load_function(opt("--score"), "weekly_beta")   # weekly beta, 18 Dec 2026
        fns["skill_score.aurelion_check"] = lambda: load_function(opt("--score"), "aurelion_check", load_consts(opt("--score"), {"AU_FIN", "AU_CYC"}))
        import datetime as _dt
        fns["skill_score.fx_to"] = lambda: (lambda cur, to, R, day: _sm().fx_to(cur, to, R, _dt.date.fromisoformat(day)))            # dated exchange rates (25 Dec 2026)
        fns["skill_score.buy_tax"] = lambda: (lambda name, sym, day: _sm().buy_tax({"name": name, "ticker": sym}, _dt.date.fromisoformat(day)))   # French tax on share purchases
        fns["skill_score.gate_core"] = lambda: load_function(opt("--score"), "gate_core", load_consts(opt("--score"), {"GATE", "MIN_COVERAGE"}))   # coverage gate, 11 Dec 2026
        fns["skill_score.gate_limit"] = lambda: load_function(opt("--score"), "gate_limit")   # what a score is about must be measured, 25 Dec 2026
        _sm = lambda: load_module(opt("--score"), "skill_score_full")   # periods and Piotroski (11 Dec 2026, audit M07/M13): whole module, they share helpers
        fns["skill_score.span_cagr"] = lambda: _sm().span_cagr
        fns["skill_score.yoy_growth"] = lambda: _sm().yoy_growth
        fns["skill_score.piotroski_f"] = lambda: _sm().piotroski_f
        fns["skill_score.roic_core"] = lambda: _sm().roic_core   # ROIC, 12 Dec 2026 (audit M21)
        fns["skill_score.stop_guide"] = lambda: _sm().stop_guide         # position size from the stop (20 Dec 2026 audit)
        fns["skill_score.fin_kind_core"] = lambda: _sm().fin_kind_core   # bank/insurer/lender routing (20 Dec 2026 audit)
        fns["skill_score.lt_tier_pick"] = lambda: _sm().lt_tier_pick     # top long-term label guard (20 Dec 2026 audit)
        fns["skill_score.fwd_eps"] = lambda: _sm().fwd_eps               # forward EPS, next-12-month blend (20 Dec 2026 audit)
        fns["skill_score.cls_sym"] = lambda: _sm().cls_sym               # US share classes: BRK.B → BRK-B (23 Dec 2026)
        fns["skill_score.both_read"] = lambda: _sm().both_read           # both methods (26 Dec 2026)
        fns["skill_score.w200_core"] = lambda: _sm().w200_core           # 200-week average context line (20 Dec 2026)
        fns["skill_ltvol.lt_vol"] = lambda: load_module(os.path.join(os.path.dirname(os.path.abspath(opt("--score"))), "ltvol.py"), "skill_ltvol").lt_vol   # Long-term volatility, 6 Dec 2026
    if opt("--render"): fns["skill_render.credit_read"] = lambda: load_function(opt("--render"), "credit_read")
    cache, out = {}, []
    for call in json.load(sys.stdin):
        try:
            name = call["fn"]
            if name not in cache:
                mod, _, attr = name.partition(".")
                cache[name] = fns[name]() if name in fns else getattr(mods[mod], attr)
            out.append({"ok": cache[name](*call.get("args", []))})
        except Exception as e:                       # noqa: BLE001 (report, the JS side decides)
            out.append({"err": f"{type(e).__name__}: {e}"})
    json.dump(out, sys.stdout, default=lambda o: list(o) if isinstance(o, (tuple, set)) else str(o))


if __name__ == "__main__":
    main()
