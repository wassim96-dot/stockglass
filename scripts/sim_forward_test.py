#!/usr/bin/env python3
"""How often the forward test (scripts/forward_test.py, rule in docs/forward-test.md) is wrong or right in made-up histories. Needs numpy; not part of a job.

    python3 scripts/sim_forward_test.py [--worlds 500] [--seed 1] [--skill 0] [--style-memory 0] [--drift 0.05]
200 companies in 9 sectors, 3 years of weekly runs. Labels last about half a year; sectors and the style behind the label swing; every company drifts by its own amount (--drift, spread per year).
--skill: true return gap per year between the companies below and above (0 = nothing to find). --style-memory: how much of a quarter's style return repeats in the next one."""
import argparse, datetime as dt, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import forward_test as F


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--worlds", type=int, default=500); ap.add_argument("--seed", type=int, default=1); ap.add_argument("--skill", type=float, default=0); ap.add_argument("--style-memory", type=float, default=0); ap.add_argument("--drift", type=float, default=.05)
    a = ap.parse_args(); g = np.random.default_rng(a.seed); W, S, H = 156 + 13, 200, 13; sec = np.repeat(np.arange(9), 23)[:S]; days = [(dt.date(2027, 1, 1) + dt.timedelta(weeks=k)).isoformat() for k in range(156)]; pick = F.pick_blocks(days, H)
    one = two = 0
    for _ in range(a.worlds):
        q = [g.normal(0, .03)]
        for _ in range(W // H): q.append(a.style_memory * q[-1] + (1 - a.style_memory ** 2) ** .5 * g.normal(0, .03))
        style = np.repeat(q, H)[:W] / H; sf = g.normal(0, .05 / H ** .5, (9, W)); al = g.normal(0, a.drift / 52, S); lab = np.zeros((S, W), int); cur = g.choice([1, 0, -1], S, p=[.25, .5, .25])
        for k in range(W): new = g.random(S) < 1 / 26; cur = np.where(new, g.choice([1, 0, -1], S, p=[.25, .5, .25]), cur); lab[:, k] = cur
        r = al[:, None] + sf[sec] + lab * (style / 2 + a.skill / 104) + g.normal(0, .13 / H ** .5, (S, W)); c = np.concatenate([np.zeros((S, 1)), np.cumsum(r, 1)], 1); cells = {"_": {i: int(sec[i]) for i in range(S)}}; v = []
        for d in pick:
            k = days.index(d); y = c[:, k + H] - c[:, k]; cells[d] = {i: ({1: 1, -1: 0}.get(int(lab[i, k])), float(y[i])) for i in range(S)}; v.append(F.gap_of(list(cells[d].values())))
        one += F.sign_flip_p(v) < .05
        for n, lim in ((F.LOOKS_B[0], .01), (F.LOOKS_B[1], .045)):   # the rule as written: two looks, both p-values, the right sign
            if np.mean(v[:n]) > 0 and F.sign_flip_p(v[:n]) < lim and F.label_p({"_": cells["_"], **{d: cells[d] for d in pick[:n]}}, 199) < lim: two += 1; break
    print(f"{a.worlds} worlds, {len(pick)} periods, true gap {a.skill:.0%} a year, style memory {a.style_memory:g}: sign test under 5% in {one / a.worlds:.1%}; the whole rule says useful in {two / a.worlds:.1%}")


if __name__ == "__main__": main()
