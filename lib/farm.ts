// Farm economics: what a farmer pays and earns for a fixed $500
// position at a 0.05% farmer share. Gas per chain is a STATED
// ASSUMPTION, not a measured fee — and §5.8 tests whether the FARM
// verdicts survive gas at half and at one-and-a-half times the table,
// so the reader can see how much of the verdict is gas.

import type { SnapProtocol } from './types.ts';
import { yearsBetween } from './util.ts';

// The hourly bar a verdict must clear to be FARM, in USD per active hour.
export const FARM_THRESHOLD_PER_HOUR = 100;

// Gas per on-chain action, in USD, by the protocol's first chain.
// Ethereum mainnet is an order of magnitude dearer than an L2 or
// Solana, and the table says so in one place so a reader can argue
// with it. Chains not listed cost $2.
export const GAS_BY_CHAIN: Record<string, number> = {
  Ethereum: 9, Solana: 1, Base: 2, Arbitrum: 2, Optimism: 2, Polygon: 1,
  Tron: 2, BSC: 1, Avalanche: 2, Bittensor: 2, Ink: 2, Stellar: 1,
  Monad: 1, 'Hyperliquid L1': 2, Berachain: 2, Plasma: 2, Unichain: 2,
  'Robinhood Chain': 2, Bitcoin: 3,
};

export function gasFor(chains: string[], multiplier = 1): number {
  for (const c of chains) {
    const g = GAS_BY_CHAIN[c];
    if (g !== undefined) return g * multiplier;
  }
  return 2 * multiplier;
}

export function capitalFor(_tvl: number): number {
  // One fixed $500 position for every row, on purpose: the dashboard's
  // default capital is $500 too, so the net a reader sees on the board
  // is exactly the net in board.json.
  return 500;
}

/** Risk score, 0-9, from snapshot fields only. It is a HEURISTIC, not a
 *  measurement: it sorts rows for a farmer, it does not price risk.
 *  +3 TVL falling faster than 10% in 7 days, +1 falling at all or
 *  unreported; +1 single-chain (concentration); +2 TVL under $100m,
 *  +1 under $1bn; +2 age unknown, +1 under a year old; +1 when the
 *  protocol's category has fewer than 3 live-token comps behind it.
 *  0-2 LOW, 3-5 MEDIUM, 6+ HIGH. */
export function riskScore(p: SnapProtocol, age: number | null, catComps: number): { score: number; label: 'LOW' | 'MEDIUM' | 'HIGH' } {
  let s = 0;
  if (p.change_7d === null) s += 1;
  else if (p.change_7d < -10) s += 3;
  else if (p.change_7d < 0) s += 1;
  if (p.chains.length === 1) s += 1;
  if (p.tvl_usd < 100_000_000) s += 2;
  else if (p.tvl_usd < 1_000_000_000) s += 1;
  if (age === null) s += 2;
  else if (age < 1) s += 1;
  if (catComps < 3) s += 1;
  return { score: s, label: s <= 2 ? 'LOW' : s <= 5 ? 'MEDIUM' : 'HIGH' };
}

/** The 11-step farm plan. Minutes are active work only; the hold itself
 *  costs no minutes, only calendar days. On-chain actions: fund, main,
 *  second, third, one per week, and the exit test. */
export function farmPlan(p: SnapProtocol, age: number | null, capital: number, gas: number): { steps: string[]; hours: number; holdDays: number; gasActions: number } {
  const chain = p.chains[0] ?? 'its main chain';
  const second = p.chains[1] ?? chain;
  const cat = (p.category ?? 'DeFi').toLowerCase();
  const holdDays = age === null ? 45 : age < 1 ? 30 : age < 2 ? 45 : 60;
  const weeks = Math.max(1, Math.round(holdDays / 7));
  const mainAction =
    cat.includes('lending') ? 'supply assets to its lending market'
    : cat.includes('dex') ? 'provide liquidity to its main trading pair'
    : cat.includes('rwa') || cat.includes('collateral') ? 'deposit collateral into its vault'
    : cat.includes('risk') || cat.includes('curator') ? 'deposit into a curated vault'
    : cat.includes('yield') ? 'deposit into its yield vault'
    : 'use its core product with a real position';
  const steps = [
    `Set up a fresh wallet for ${p.name}, write the seed phrase on paper and keep it offline. Takes 20 minutes, no gas yet.`,
    `Fund the wallet with $${capital} plus about $${gas} for gas. Takes 10 minutes and 1 gas action of about $${gas}.`,
    `${mainAction.charAt(0).toUpperCase() + mainAction.slice(1)} on ${chain} with $${capital} — this is the main ${cat} action the protocol tracks. Takes 30 minutes and 1 gas action of about $${gas}.`,
    `Do a second, different action in the same protocol on ${second}: a swap, a second deposit or a borrow, so the wallet is not a one-trick account. Takes 20 minutes and 1 gas action of about $${gas}.`,
    `Do a third action of yet another type in ${p.name} — for example a borrow against the deposit, or liquidity in a different pool — so the activity looks like real use, not a script. Takes 20 minutes and 1 gas action of about $${gas}.`,
    `Join ${p.name}'s official points or rewards page and its official community channel, and check the links the protocol itself publishes. Takes 15 minutes; never follow a link from a stranger.`,
    `Repeat one qualifying action each week for ${holdDays} days: one deposit, swap or borrow per week, keeping the position open the whole time. Takes 15 minutes per week, 1 gas action of about $${gas} per week.`,
    `Check ${p.name}'s official points page once a week and claim only from links that protocol itself publishes; never pay anyone to claim for you. Takes 10 minutes per week.`,
    `Keep a farm log every week: wallet, date and every transaction hash, so you can prove activity and spot a missed week. Takes 5 minutes per week.`,
    `Hold the position for ${holdDays} days in total — protocols this age reward persistence, and withdrawing early usually resets progress. No extra cost and no active minutes, only calendar days.`,
    `Prepare the claim and test the exit: check eligibility on the official page, then withdraw a small amount first to confirm the exit works before moving the rest. Takes 15 minutes and 1 gas action of about $${gas}.`,
  ];
  const baseMinutes = 20 + 10 + 30 + 20 + 20 + 15 + 15;
  const weeklyMinutes = (15 + 10 + 5) * weeks;
  const hours = Math.round(((baseMinutes + weeklyMinutes) / 60) * 10) / 10;
  const gasActions = 5 + weeks;
  return { steps, hours, holdDays, gasActions };
}

/** Farm timeline: each step placed on the hold calendar, so the plan
 *  reads as a schedule, not just a list. Day 0 is funding; the weekly
 *  actions land every 7 days; the exit test lands on the hold day. */
export function farmTimeline(p: SnapProtocol, age: number | null): { step: number; day: number; minutes: number; label: string }[] {
  const holdDays = age === null ? 45 : age < 1 ? 30 : age < 2 ? 45 : 60;
  const weeks = Math.max(1, Math.round(holdDays / 7));
  const out: { step: number; day: number; minutes: number; label: string }[] = [
    { step: 1, day: 0, minutes: 20, label: 'fresh wallet' },
    { step: 2, day: 0, minutes: 10, label: 'fund' },
    { step: 3, day: 0, minutes: 30, label: 'main action' },
    { step: 4, day: 1, minutes: 20, label: 'second action' },
    { step: 5, day: 2, minutes: 20, label: 'third action' },
    { step: 6, day: 2, minutes: 15, label: 'join points page' },
  ];
  for (let w = 1; w <= weeks; w += 1) {
    // weeks is round(holdDays/7), so the last weekly action can fall
    // past the hold day (60 days -> 9 weeks -> day 63). Clamp it to the
    // hold day: the last weekly action happens on the final day.
    const day = Math.min(w * 7, holdDays);
    out.push({ step: 7, day, minutes: 15, label: `week ${w} action` });
    out.push({ step: 8, day, minutes: 10, label: `week ${w} points check` });
    out.push({ step: 9, day, minutes: 5, label: `week ${w} farm log` });
  }
  out.push({ step: 10, day: holdDays, minutes: 0, label: 'hold complete' });
  out.push({ step: 11, day: holdDays, minutes: 15, label: 'claim + exit test' });
  return out;
}

export interface FarmVerdict {
  net: number;
  netPerHour: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
  breakEvenShare: number;
  breakEvenImplied: number;
}

/** The verdict at one gas multiplier. The shipped board uses
 *  multiplier 1; §5.8 recomputes at 0.5 and 1.5 to show how much of
 *  the verdict is gas. */
export function farmVerdict(
  p: SnapProtocol,
  age: number | null,
  expected: number,
  odds: number,
  gasMultiplier = 1,
  thresholdPerHour = 100,
  farmerShare = 0.0005,
): FarmVerdict {
  const capital = capitalFor(p.tvl_usd);
  const gas = gasFor(p.chains, gasMultiplier);
  const plan = farmPlan(p, age, capital, gas);
  const farmerValue = expected * farmerShare;
  const totalCost = capital + gas * plan.gasActions;
  const net = Math.round(farmerValue - totalCost);
  const netPerHour = Math.round((net / plan.hours) * 10) / 10;
  const verdict: FarmVerdict['verdict'] = net > 0 && netPerHour >= thresholdPerHour ? 'FARM' : net > 0 ? 'THIN' : 'SKIP';
  return {
    net,
    netPerHour,
    verdict,
    breakEvenShare: Math.round((totalCost / expected) * 1_000_000) / 1_000_000,
    breakEvenImplied: Math.max(1, Math.round(totalCost / (farmerShare * odds))),
  };
}

export function ageOf(p: SnapProtocol, asOf: string): number | null {
  return yearsBetween(p.listed_at, asOf);
}
