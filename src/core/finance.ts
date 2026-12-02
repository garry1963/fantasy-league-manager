import type { PaymentStatus } from '../shared/types';

export interface PaymentRecord {
  status: PaymentStatus;
  entryFee: number;
}

export interface PrizePoolSummary {
  /** Paid entries only. */
  prizePool: number;
  paidCount: number;
  /** Fees still owed (Unpaid). Waived fees are tracked but not owed. */
  outstanding: number;
  waivedCount: number;
  refundedTotal: number;
}

export function computePrizePool(payments: readonly PaymentRecord[]): PrizePoolSummary {
  const s: PrizePoolSummary = { prizePool: 0, paidCount: 0, outstanding: 0, waivedCount: 0, refundedTotal: 0 };
  for (const p of payments) {
    if (!Number.isInteger(p.entryFee) || p.entryFee < 0) throw new Error('VC amounts must be whole numbers of 0 or more.');
    if (p.status === 'Paid') { s.prizePool += p.entryFee; s.paidCount++; }
    else if (p.status === 'Unpaid') s.outstanding += p.entryFee;
    else if (p.status === 'Waived') s.waivedCount++;
    else s.refundedTotal += p.entryFee;
  }
  return s;
}

/** Payout share in basis points: 10000 = 100%, so 7000 = 70%. Integers avoid floating-point drift. */
export interface PayoutPlace {
  position: number;
  basisPoints: number;
}

export function validatePayoutPlaces(places: readonly PayoutPlace[]): string[] {
  const errors: string[] = [];
  if (places.length === 0) errors.push('At least one payout place is required.');
  const sorted = [...places].sort((a, b) => a.position - b.position);
  sorted.forEach((p, i) => {
    if (p.position !== i + 1) errors.push('Payout places must run 1, 2, 3 … without gaps or duplicates.');
    if (!Number.isInteger(p.basisPoints) || p.basisPoints <= 0) errors.push(`Place ${p.position}: percentage must be greater than 0.`);
  });
  const total = places.reduce((a, p) => a + p.basisPoints, 0);
  if (places.length > 0 && total !== 10_000) errors.push(`Payout percentages must total 100% (currently ${(total / 100).toFixed(2)}%).`);
  return [...new Set(errors)];
}

export interface PayoutRanking {
  playerId: number;
  /** Finishing position (shared positions allowed). */
  position: number;
}

export interface PayoutAward {
  playerId: number;
  position: number;
  vcAmount: number;
}

/**
 * Splits the pool across payout places.
 *  - Each place pays floor(pool × share).
 *  - Tied players split the combined payout of the places they occupy equally
 *    (rounded down).
 *  - All rounding remainders, and the share of any place nobody filled, go to the
 *    first-ranked player, so the whole pool is always paid out.
 */
export function distributePrizePool(pool: number, places: readonly PayoutPlace[], ranking: readonly PayoutRanking[]): PayoutAward[] {
  if (!Number.isInteger(pool) || pool < 0) throw new Error('The prize pool must be a whole number of VC of 0 or more.');
  const errors = validatePayoutPlaces(places);
  if (errors.length) throw new Error(errors.join(' '));
  if (pool === 0 || ranking.length === 0) return [];

  const placeValue = new Map(places.map((p) => [p.position, Math.floor((pool * p.basisPoints) / 10_000)]));
  const sorted = [...ranking].sort((a, b) => a.position - b.position || a.playerId - b.playerId);

  const awards: PayoutAward[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j < sorted.length && sorted[j]!.position === sorted[i]!.position) j++;
    const group = sorted.slice(i, j);
    const start = sorted[i]!.position;
    let combined = 0;
    for (let pos = start; pos < start + group.length; pos++) combined += placeValue.get(pos) ?? 0;
    const each = Math.floor(combined / group.length);
    if (each > 0) for (const g of group) awards.push({ playerId: g.playerId, position: g.position, vcAmount: each });
    i = j;
  }

  const paid = awards.reduce((a, w) => a + w.vcAmount, 0);
  const remainder = pool - paid;
  if (remainder > 0) {
    const first = sorted[0]!;
    const existing = awards.find((a) => a.playerId === first.playerId);
    if (existing) existing.vcAmount += remainder;
    else awards.unshift({ playerId: first.playerId, position: first.position, vcAmount: remainder });
  }
  return awards;
}
