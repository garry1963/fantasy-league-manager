import test from 'node:test';
import assert from 'node:assert/strict';
import { computeChampionship, startingBonusForPosition, validateBonusConfig } from '../src/core/championship';
import { computePrizePool, distributePrizePool, validatePayoutPlaces, type PayoutPlace } from '../src/core/finance';
import { DEFAULT_BONUSES } from './helpers/defaults';

test('default starting bonuses by regular-season position, for any field size', () => {
  const expected: Record<number, number> = { 1: -10, 2: -8, 3: -7, 4: -6, 5: -5, 6: -3, 10: -3, 11: -1, 15: -1, 16: 0, 100: 0, 500: 0 };
  for (const [pos, bonus] of Object.entries(expected)) assert.equal(startingBonusForPosition(DEFAULT_BONUSES, Number(pos)), bonus, `position ${pos}`);
});

test('spec example: adjusted scores -18, -17, -17, -9 and positions 1, T2, T2, 4', () => {
  // Regular-season positions chosen to give bonuses -10, -5, -8, -3 respectively.
  const rows = computeChampionship([
    { playerId: 1, regularSeasonPosition: 1, status: 'Completed', grossRelativeToPar: -8 },
    { playerId: 2, regularSeasonPosition: 5, status: 'Completed', grossRelativeToPar: -12 },
    { playerId: 3, regularSeasonPosition: 2, status: 'Completed', grossRelativeToPar: -9 },
    { playerId: 4, regularSeasonPosition: 6, status: 'Completed', grossRelativeToPar: -6 }
  ], DEFAULT_BONUSES);
  assert.deepEqual(rows.map((r) => r.adjustedScore), [-18, -17, -17, -9]);
  assert.deepEqual(rows.map((r) => r.position), [1, 2, 2, 4]);
  assert.deepEqual(rows.map((r) => r.label), ['1', 'T2', 'T2', '4']);
  assert.deepEqual(rows.map((r) => r.startingBonus), [-10, -5, -8, -3]);
});

test('championship winner can differ from the regular-season leader; climb is computed', () => {
  const rows = computeChampionship([
    { playerId: 1, regularSeasonPosition: 1, status: 'Completed', grossRelativeToPar: 0 },
    { playerId: 2, regularSeasonPosition: 12, status: 'Completed', grossRelativeToPar: -14 }
  ], DEFAULT_BONUSES);
  assert.equal(rows[0]!.playerId, 2);
  assert.equal(rows[0]!.climb, 11);
  assert.equal(rows[1]!.climb, -1);
});

test('administrator playoff separates a championship tie; DNF is unranked', () => {
  const rows = computeChampionship([
    { playerId: 1, regularSeasonPosition: 20, status: 'Completed', grossRelativeToPar: -5, playoffOrder: 2 },
    { playerId: 2, regularSeasonPosition: 20, status: 'Completed', grossRelativeToPar: -5, playoffOrder: 1 },
    { playerId: 3, regularSeasonPosition: 1, status: 'DNF', grossRelativeToPar: null }
  ], DEFAULT_BONUSES);
  assert.deepEqual(rows.map((r) => r.playerId), [2, 1, 3]);
  assert.equal(rows[2]!.position, null);
  assert.equal(rows[2]!.adjustedScore, null);
});

test('championship handles 500 players', () => {
  const entries = Array.from({ length: 500 }, (_, i) => ({ playerId: i + 1, regularSeasonPosition: i + 1, status: 'Completed' as const, grossRelativeToPar: (i % 20) - 10 }));
  const rows = computeChampionship(entries, DEFAULT_BONUSES);
  assert.equal(rows.length, 500);
  assert.ok(rows.every((r) => r.position !== null));
});

test('invalid bonus configurations are rejected', () => {
  assert.ok(validateBonusConfig({ defaultBonus: 2, tiers: [] }).length);
  assert.ok(validateBonusConfig({ defaultBonus: 0, tiers: [{ positionStart: 1, positionEnd: 1, bonus: 3 }] }).length);
  assert.ok(validateBonusConfig({ defaultBonus: 0, tiers: [{ positionStart: 1, positionEnd: 5, bonus: -1 }, { positionStart: 4, positionEnd: 8, bonus: -1 }] }).length);
  assert.deepEqual(validateBonusConfig(DEFAULT_BONUSES), []);
});

const PLACES: PayoutPlace[] = [{ position: 1, basisPoints: 7000 }, { position: 2, basisPoints: 2000 }, { position: 3, basisPoints: 1000 }];
const payments = (n: number, fee: number, status: 'Paid' | 'Unpaid' | 'Waived' | 'Refunded' = 'Paid') => Array.from({ length: n }, () => ({ status, entryFee: fee }));

test('prize pool counts paid entries only', () => {
  const s = computePrizePool([...payments(18, 500), ...payments(1, 500, 'Unpaid'), ...payments(1, 500, 'Waived'), ...payments(2, 500, 'Refunded')]);
  assert.equal(s.prizePool, 9000);
  assert.equal(s.paidCount, 18);
  assert.equal(s.outstanding, 500);
  assert.equal(s.waivedCount, 1);
  assert.equal(s.refundedTotal, 1000);
  assert.throws(() => computePrizePool([{ status: 'Paid', entryFee: 1.5 }]));
});

test('spec examples: 20 × 500 = 10,000 → 7,000/2,000/1,000; 20 × 1,000 = 20,000 → 14,000/4,000/2,000', () => {
  for (const [fee, expected] of [[500, [7000, 2000, 1000]], [1000, [14000, 4000, 2000]]] as const) {
    const pool = computePrizePool(payments(20, fee)).prizePool;
    const awards = distributePrizePool(pool, PLACES, [{ playerId: 1, position: 1 }, { playerId: 2, position: 2 }, { playerId: 3, position: 3 }, { playerId: 4, position: 4 }]);
    assert.deepEqual(awards.map((a) => a.vcAmount), expected);
  }
});

test('rounding remainder goes to first place and the whole pool is paid out', () => {
  const awards = distributePrizePool(1001, PLACES, [{ playerId: 1, position: 1 }, { playerId: 2, position: 2 }, { playerId: 3, position: 3 }]);
  assert.deepEqual(awards.map((a) => a.vcAmount), [701, 200, 100]);
  assert.equal(awards.reduce((a, w) => a + w.vcAmount, 0), 1001);
});

test('ties split the combined places; unfilled places go to first so the pool is fully paid', () => {
  const tie = distributePrizePool(10_000, PLACES, [{ playerId: 1, position: 1 }, { playerId: 2, position: 2 }, { playerId: 3, position: 2 }]);
  assert.deepEqual(tie.map((a) => [a.playerId, a.vcAmount]), [[1, 7000], [2, 1500], [3, 1500]]);
  const short = distributePrizePool(10_000, PLACES, [{ playerId: 1, position: 1 }, { playerId: 2, position: 2 }]);
  assert.equal(short.reduce((a, w) => a + w.vcAmount, 0), 10_000);
  assert.equal(short[0]!.vcAmount, 8000);
});

test('payout percentages must total exactly 100%', () => {
  assert.deepEqual(validatePayoutPlaces(PLACES), []);
  assert.ok(validatePayoutPlaces([{ position: 1, basisPoints: 7000 }, { position: 2, basisPoints: 2000 }]).length);
  assert.ok(validatePayoutPlaces([{ position: 1, basisPoints: 8000 }, { position: 2, basisPoints: 3000 }]).length);
  assert.ok(validatePayoutPlaces([{ position: 1, basisPoints: 5000 }, { position: 3, basisPoints: 5000 }]).length);
  assert.equal(distributePrizePool(0, PLACES, []).length, 0);
});
