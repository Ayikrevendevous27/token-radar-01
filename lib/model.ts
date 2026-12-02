// Token Radar model, version radar-2.
//
// One snapshot in, one ranked board out. The board covers every slug in the
// snapshot's watchlist (the floor, never a ceiling) and adds pre-token
// protocols below the floor, by TVL. A protocol is pre-token when its index
// entry records no token (no market cap, no CoinGecko id, no symbol); live
// protocols are kept apart and shown with the market's own values.
//
// Implied value, radar-2, from the snapshot's own figures only:
//
//   size     = tvl_usd ^ 0.9 x 2.0          (sub-linear in TVL: the largest
//                                            TVLs are often mercenary capital,
//                                            so value grows slower than size)
//   growth   = clamp(change_7d, -60, 120)
//   growthM  = 1 + (growth / 100) x 0.6
//   maturity = 0.6 + min(age_days, 1095) / 1095 x 0.4   (unknown age: 365d)
//   category = 0.90-1.10 by category (see CATEGORY_MULT)
//   chainsM  = 0.95 + min(chains, 5) x 0.02  (0.97-1.05: broader distribution)
//   implied  = max(1, round(size x growthM x maturity x category x chainsM))
//
// The 0.25 starter multiple is a useful cross-check: live-token protocols in
// this snapshot have a median market-cap / TVL of about 0.21, so a 0.25
// multiple on TVL is in the market's own range. Radar-2 keeps that scale
// (size term ≈ 0.25 x TVL at $1B) while letting growth, breadth and category
// move ranks. No protocol name is ever special-cased: the same function
// scores every row. The dashboard shows a live-token comparable for each
// row (nearest live protocol in the same category by TVL) so a reader can
// see whether the model's number is in line with what the market already
// pays for the same kind of protocol.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  size_exponent: number;
  size_scale: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.25,
  growth_weight: 0.6,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  size_exponent: 0.9,
  size_scale: 2.0,
};

export const MODEL_VERSION = 'radar-2';
export const EARLY_ROWS = 160;
export const LIVE_ROWS = 24;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface CompRow {
  slug: string;
  comp_slug: string;
  comp_name: string;
  comp_category: string | null;
  comp_tvl_usd: number;
  comp_mcap_usd: number | null;
  comp_ratio: number | null;
  comp_implied_usd: number | null;
  category_median_ratio: number | null;
}

export interface CategoryCalibration {
  category: string;
  live_count: number;
  median_ratio: number;
  median_tvl_usd: number;
  thin: boolean;
  reliability_note: string;
}

export interface CategoryMedian {
  category: string;
  median_ratio: number;
  n: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  comps: CompRow[];
  category_medians: CategoryMedian[];
  category_calibration?: CategoryCalibration[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Category multiplier, 0.90-1.10, by DefiLlama category (lowercase match). */
export function categoryMultiplier(category: string | null): number {
  const c = (category ?? '').toLowerCase();
  if (c.includes('rwa') || c.includes('real world')) return 1.1;
  if (c.includes('risk curator') || c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) return 1.05;
  if (c.includes('lend') || c.includes('dex') || c.includes('collateral')) return 1.0;
  if (c.includes('yield') || c.includes('perpetual') || c.includes('derivative') || c.includes('cdp')) return 1.0;
  if (c.includes('payment')) return 0.9;
  if (c.includes('bridge')) return 0.9;
  return 1.0;
}

export function chainMultiplier(chains: string[]): number {
  return 0.95 + Math.min(chains.length, 5) * 0.02;
}

export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null; categoryMult: number; chainMult: number } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const categoryMult = categoryMultiplier(protocol.category);
  const chainMult = chainMultiplier(protocol.chains);
  const size = Math.pow(Math.max(protocol.tvl_usd, 1), model.size_exponent) * model.size_scale;
  const implied = Math.max(1, Math.round(size * growthMult * maturityMult * categoryMult * chainMult));
  return { implied, growthPct, growthMult, maturityMult, age, categoryMult, chainMult };
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const { implied, growthPct, growthMult, maturityMult, age } = impliedValue(p, snapshot.as_of, model);
    return { p, implied, growthPct, growthMult, maturityMult, age };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: model.base_multiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield-bearing real-world asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('payment')) return `Route $${capital} of payments through ${name} on ${chain} and keep the receipts.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  return [
    { text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`, cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: action, cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`, time: '15 minutes to set up' },
    { text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`, cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`, cost: `the $${capital} stays in the position`, time: `${hold} days` },
    { text: `Before you withdraw, check the protocol's own points page, confirm the contract is the one it publishes, and never pay to claim or click a claim link from a DM.`, cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
    { text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`, cost: 'nothing but the log', time: '5 minutes' },
  ];
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

// How many live-token protocols a calibration median needs before it can
// be read as a market fact rather than a hint. Below this count a single
// protocol's multiple can drag the median a long way — one live protocol
// at 400x TVL makes a whole category look like a 400x market, when it is
// really one protocol's story. The flag is display-only: it never feeds
// back into any implied value.
export const CALIBRATION_THIN_MIN = 3;

// Plain-words reliability note for a calibration group, from the number
// of live-token protocols behind its median. The dashboard shows this
// next to the median ratio so a reader can tell at a glance which
// multiples rest on a crowd and which rest on one or two names.
export function calibrationReliabilityNote(liveCount: number): string {
  if (liveCount <= 0) return 'no live-token protocols behind this median';
  if (liveCount < CALIBRATION_THIN_MIN) {
    return `thin — median from ${liveCount} live-token protocol${liveCount === 1 ? '' : 's'}, read with care`;
  }
  return `based on ${liveCount} live-token protocols`;
}

// Category calibration: for each category, the market multiples of the
// protocols in it whose token already trades — how many such protocols
// there are, their median market-cap / TVL, and their median TVL. These
// are the market multiples the radar-2 model is checked against: a
// category whose live tokens trade near 3x TVL is a different market
// from one trading near 0.1x, so the board shows the calibration next
// to the model instead of hiding it. Display-only: it never feeds back
// into any implied value.
export function categoryCalibration(protocols: SnapshotProtocol[]): CategoryCalibration[] {
  const buckets = new Map<string, SnapshotProtocol[]>();
  for (const p of protocols) {
    if (p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const label = p.category ?? 'Other';
    const group = buckets.get(label);
    if (group !== undefined) group.push(p);
    else buckets.set(label, [p]);
  }
  const rows: CategoryCalibration[] = [];
  for (const [category, group] of buckets) {
    const ratio = median(group.map((p) => p.mcap_usd! / p.tvl_usd));
    const tvl = median(group.map((p) => p.tvl_usd));
    if (ratio === null || tvl === null) continue;
    rows.push({
      category,
      live_count: group.length,
      median_ratio: Number(ratio.toFixed(4)),
      median_tvl_usd: Math.round(tvl),
      thin: group.length < CALIBRATION_THIN_MIN,
      reliability_note: calibrationReliabilityNote(group.length),
    });
  }
  rows.sort((a, b) => b.median_ratio - a.median_ratio || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return rows;
}

/** Live-token comparables: nearest live protocol in the same category by TVL, plus category medians. */
export function compRows(snapshot: Snapshot, board: BoardRow[]): { comps: CompRow[]; medians: CategoryMedian[] } {
  const live = snapshot.protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.tvl_usd > 0 && p.category !== 'CEX');
  const byCat = new Map<string, number[]>();
  for (const p of live) {
    const ratio = p.mcap_usd! / p.tvl_usd;
    if (!byCat.has(p.category ?? 'Other')) byCat.set(p.category ?? 'Other', []);
    byCat.get(p.category ?? 'Other')!.push(ratio);
  }
  const medians: CategoryMedian[] = [...byCat.entries()]
    .map(([category, vals]) => ({ category, median_ratio: median(vals) ?? 0, n: vals.length }))
    .sort((a, b) => a.category.localeCompare(b.category));
  const medianByCat = new Map(medians.map((m) => [m.category, m.median_ratio]));

  const comps: CompRow[] = board.map((row) => {
    const sameCat = live.filter((p) => (p.category ?? 'Other') === (row.category ?? 'Other'));
    const pool = sameCat.length > 0 ? sameCat : live;
    let best: SnapshotProtocol | null = null;
    let bestDist = Infinity;
    for (const p of pool) {
      const dist = Math.abs(Math.log(p.tvl_usd) - Math.log(Math.max(row.tvl_usd, 1)));
      if (dist < bestDist) { bestDist = dist; best = p; }
    }
    const ratio = best && best.mcap_usd !== null ? best.mcap_usd / best.tvl_usd : null;
    return {
      slug: row.slug,
      comp_slug: best?.slug ?? '',
      comp_name: best?.name ?? '',
      comp_category: best?.category ?? null,
      comp_tvl_usd: best?.tvl_usd ?? 0,
      comp_mcap_usd: best?.mcap_usd ?? null,
      comp_ratio: ratio === null ? null : Math.round(ratio * 10000) / 10000,
      comp_implied_usd: ratio === null ? null : Math.max(1, Math.round(row.tvl_usd * ratio)),
      category_median_ratio: medianByCat.get(row.category ?? 'Other') ?? null,
    };
  });
  return { comps, medians };
}

export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
  };
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const { comps, medians } = compRows(snapshot, board);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
    comps,
    category_medians: medians,
  };
  return { board, radar };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
