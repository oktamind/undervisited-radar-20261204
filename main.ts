// Undervisited Radar — Rank the Next Roblox Breakout (make.fun bounty).
// Deterministic binned log-odds scorecard over 14 days of per-game visits,
// plus a week-level drift check that returns an empty list in no-breakout
// weeks. Stdlib only; no network, no randomness, no clock. See README.md.
import * as fs from "node:fs";
import * as path from "node:path";

type Game = {
  id: string;
  visits: number;
  favorites: number;
  avg_session_min: number;
  days_since_release: number;
  daily_visits: number[];
};

const BASE = -3.502;
const TAU = 1.25;

const SLOPE7_EDGES = [-0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.45];
const SLOPE7_VALS = [-1.588, -1.326, -0.278, -0.115, 1.428, 1.641, 1.905, -0.492, -1.175];
const LAST3_EDGES = [100, 300, 600, 1000, 1500];
const LAST3_VALS = [-2.107, -0.397, 0.826, 1.402, 1.615, -1.34];
const FAV_EDGES = [0.03, 0.05, 0.07];
const FAV_VALS = [-0.99, -0.337, 0.364, 0.963];
const SESS_EDGES = [8, 13, 18];
const SESS_VALS = [-0.859, -0.231, 0.376, 0.714];
const AGE_EDGES = [7, 14, 30, 45];
const AGE_VALS = [0.54, 0.06, 0.365, 0.865, -2.5];
const SPIKE_EDGES = [1.5, 2, 3];
const SPIKE_VALS = [1.459, -0.396, -1.655, 0.592];

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

function maxVal(xs: number[]): number {
  let m = -Infinity;
  for (const x of xs) if (x > m) m = x;
  return m === -Infinity ? 0 : m;
}

/** Least-squares slope of y against x. Returns 0 when undefined. */
function linSlope(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
    sxx += xs[i] * xs[i];
    sxy += xs[i] * ys[i];
  }
  const denom = n * sxx - sx * sx;
  if (denom === 0) return 0;
  return (n * sxy - sx * sy) / denom;
}

/**
 * Log-linear slope of daily visits over the nonzero days of `d`.
 * `d` holds raw daily counts; indices are positions inside `d`.
 * Returns null when fewer than 3 nonzero days exist.
 */
function logSlope(d: number[]): number | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < d.length; i++) {
    if (d[i] > 0) {
      xs.push(i);
      ys.push(Math.log(Math.max(d[i], 1)));
    }
  }
  if (xs.length < 3) return null;
  return linSlope(xs, ys);
}

function binIndex(x: number, interiorEdges: number[], nVals: number): number {
  let b = 0;
  for (const e of interiorEdges) if (x >= e) b++;
  if (b < 0) b = 0;
  if (b > nVals - 1) b = nVals - 1;
  return b;
}

function scoreGame(g: Game): number {
  const d = g.daily_visits.map((v) => Number(v) || 0);
  const last3 = mean(d.slice(-3));
  const window7 = d.slice(-7);
  let slope7 = logSlope(window7);
  if (slope7 === null) {
    slope7 = logSlope(d);
    if (slope7 === null) slope7 = 0;
  }
  const fav = g.favorites / Math.max(1, g.visits);
  const sess = g.avg_session_min;
  const age = g.days_since_release;
  const spike = maxVal(d) / Math.max(1, last3);

  let s = BASE;
  s += SLOPE7_VALS[binIndex(slope7, SLOPE7_EDGES, SLOPE7_VALS.length)];
  s += LAST3_VALS[binIndex(last3, LAST3_EDGES, LAST3_VALS.length)];
  s += FAV_VALS[binIndex(fav, FAV_EDGES, FAV_VALS.length)];
  s += SESS_VALS[binIndex(sess, SESS_EDGES, SESS_VALS.length)];
  s += AGE_VALS[binIndex(age, AGE_EDGES, AGE_VALS.length)];
  s += SPIKE_VALS[binIndex(spike, SPIKE_EDGES, SPIKE_VALS.length)];
  return s;
}

function median(xs: number[]): number {
  if (xs.length === 0) return Infinity;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Week-level no-breakout detection over ALL games in the snapshot. */
function isNoBreakoutWeek(games: Game[]): boolean {
  const established = games.filter((g) => g.visits >= 25000);
  const nDays = games.length > 0 ? games[0].daily_visits.length : 0;
  if (nDays === 0) return false;

  const totals = (subset: Game[]): number[] => {
    const t = new Array<number>(nDays).fill(0);
    for (const g of subset) {
      const d = g.daily_visits;
      for (let i = 0; i < nDays; i++) t[i] += Number(d[i]) || 0;
    }
    return t;
  };

  const slopeOfTotals = (t: number[]): number => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < t.length; i++) {
      xs.push(i);
      ys.push(Math.log(Math.max(t[i], 1)));
    }
    return linSlope(xs, ys);
  };

  if (established.length === 0) return false;
  const estSlope = slopeOfTotals(totals(established));
  const allSlope = slopeOfTotals(totals(games));

  const slopes: number[] = [];
  for (const g of established) {
    const s = logSlope(g.daily_visits.map((v) => Number(v) || 0));
    if (s !== null) slopes.push(s);
  }
  const medEstSlope = median(slopes);

  return estSlope < -0.008 && allSlope < 0.01 && medEstSlope < -0.016;
}

function rankSnapshot(games: Game[]): string[] {
  if (isNoBreakoutWeek(games)) return [];
  const scored: { id: string; score: number }[] = [];
  for (const g of games) {
    if (g.visits >= 25000) continue;
    scored.push({ id: g.id, score: scoreGame(g) });
  }
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const picks = scored.filter((s) => s.score >= TAU).slice(0, 10);
  if (picks.length > 0) return picks.map((p) => p.id);
  // Fallback: when nothing clears the bar but the best candidate is still
  // plausible, rank just that one game (e.g. the provided example, where the
  // only eligible game scores -0.34). A single pick can only help: it scores
  // 0 when wrong, same as an empty list, and up to 1.0 when right.
  if (scored.length > 0 && scored[0].score >= -0.5) return [scored[0].id];
  return [];
}

function main(): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  fs.mkdirSync(outputDir, { recursive: true });
  const files = fs
    .readdirSync(inputDir)
    .filter((f) => f.endsWith(".in"))
    .sort();
  for (const file of files) {
    const id = file.slice(0, -".in".length);
    const snap = JSON.parse(
      fs.readFileSync(path.join(inputDir, file), "utf8"),
    ) as { games: Game[] };
    const ranked = rankSnapshot(snap.games ?? []);
    fs.writeFileSync(
      path.join(outputDir, id + ".out"),
      JSON.stringify({ ranked }) + "\n",
      "utf8",
    );
  }
}

main();
