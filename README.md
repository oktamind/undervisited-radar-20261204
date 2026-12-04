# Undervisited Radar — Rank the Next Roblox Breakout

Entry for make.fun's **"Undervisited Radar: Rank the Next Roblox Breakout"**
bounty ($500 in USDC). Given one snapshot of 240–340 Roblox games (14 days of
per-game daily visits plus visits, favorites, average session length, and age),
it ranks the eligible games (`visits < 25000`) most likely to break out —
reaching 100,000 total visits within the next 30 days — and returns up to 10
ids, or an empty list when the week shows no breakout at all.

## The rule

A deterministic binned log-odds scorecard, fitted offline on the 12 practice
snapshots and validated leave-one-week-out. Per eligible game:

- `slope7` — log-linear slope of daily visits over the last 7 nonzero days.
  The sweet spot is 0.10–0.30 (sustained growth); slopes above 0.30 collapse
  (one-day spikes on old games) and flat series score low.
- `last3` — mean visits over the last 3 days. Also an inverted U: 600–1500
  scores best; above 1500 never breaks out (spike / fading launch).
- `fav` — favorites / visits, and `sess` — average session minutes. Both are
  monotone signals: top-quartile favorites break out far more often.
- `age` — days since release. No breakout ever had age above 60 in the
  practice data; age above 45 is heavily penalized.
- `spike` — max daily visits / `last3`. A low spike (smooth ramp) is good;
  a high spike (single-day jump) is bad.

Week-level drift decides the empty list: the log-linear slope of total daily
visits of established games (`visits >= 25000`), the same slope over all
games, and the median per-game slope among established games. When all three
are below their thresholds (established slope < −0.008, all-games slope <
+0.010, median established slope < −0.016), the week is a no-breakout week
and the answer is `[]`. This fires on exactly the 3 no-breakout practice
weeks and none of the 9 breakout weeks.

Games scoring ≥ 1.25 are ranked (best first, ties by id, at most 10). If
nothing clears the bar but the best candidate still scores ≥ −0.5, just that
one game is ranked — a single pick can only help versus an empty list.

## Validation

Leave-one-week-out on the 12 practice snapshots: mean nDCG **0.647**, with
**11/12** cases scoring ≥ 0.4 (the one miss is a quiet week whose two
predictable breakouts sit just below the slope 0.10 bin edge). The provided
example yields exactly `["g114"]`. A gradient-boosting model scored worse
(0.60), so the scorecard is at the flexible-model ceiling.

## Run

Node 22, stdlib only — no dependencies, no network, no randomness, fully
deterministic (two runs on the same input are byte-identical).

```sh
MAKEFUN_INPUT_DIR=/path/to/inputs MAKEFUN_OUTPUT_DIR=/path/to/outputs node main.ts
```

Each `*.in` file in the input dir (one snapshot JSON) produces a `<id>.out`
file with `{"ranked": [...]}`.

## License

MIT. See `LICENSE`.
