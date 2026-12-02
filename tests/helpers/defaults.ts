// Literal copies of the spec's default tables. They test the pure logic and verify
// that the database seed data matches the specification exactly.
import type { PointsSystem, PointsTier } from '../../src/core/points';
import type { BonusConfig } from '../../src/core/championship';

function table(top15: number[], onwards: number): PointsSystem {
  const tiers: PointsTier[] = top15.map((points, i) => ({ positionStart: i + 1, positionEnd: i + 1, points }));
  tiers.push({ positionStart: 16, positionEnd: null, points: onwards });
  return { defaultPoints: 0, tiers };
}

export const STANDARD_POINTS = table([500, 320, 210, 150, 115, 90, 75, 60, 50, 40, 30, 25, 20, 15, 10], 5);
export const MAJOR_POINTS = table([750, 480, 315, 225, 175, 135, 110, 90, 75, 60, 45, 35, 30, 20, 15], 10);

export const DEFAULT_BONUSES: BonusConfig = {
  defaultBonus: 0,
  tiers: [
    { positionStart: 1, positionEnd: 1, bonus: -10 },
    { positionStart: 2, positionEnd: 2, bonus: -8 },
    { positionStart: 3, positionEnd: 3, bonus: -7 },
    { positionStart: 4, positionEnd: 4, bonus: -6 },
    { positionStart: 5, positionEnd: 5, bonus: -5 },
    { positionStart: 6, positionEnd: 10, bonus: -3 },
    { positionStart: 11, positionEnd: 15, bonus: -1 }
  ]
};
