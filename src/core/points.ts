import type { ResultStatus } from '../shared/types';
import type { RankedEntry } from './ranking';

export interface PointsTier {
  positionStart: number;
  /** null = this tier runs "onwards" (e.g. 16th onwards). */
  positionEnd: number | null;
  points: number;
}

export interface PointsSystem {
  tiers: PointsTier[];
  /** Used for any position not covered by a tier. */
  defaultPoints: number;
}

export function validatePointsSystem(system: PointsSystem): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(system.defaultPoints) || system.defaultPoints < 0) errors.push('Default points must be a whole number of 0 or more.');
  const tiers = [...system.tiers].sort((a, b) => a.positionStart - b.positionStart);
  tiers.forEach((t, i) => {
    if (!Number.isInteger(t.positionStart) || t.positionStart < 1) errors.push(`Tier ${i + 1}: start position must be 1 or more.`);
    if (t.positionEnd !== null && (!Number.isInteger(t.positionEnd) || t.positionEnd < t.positionStart)) {
      errors.push(`Tier starting at ${t.positionStart}: end position must be at least the start position.`);
    }
    if (!Number.isInteger(t.points) || t.points < 0) errors.push(`Tier starting at ${t.positionStart}: points must be a whole number of 0 or more.`);
    const next = tiers[i + 1];
    if (next) {
      if (t.positionEnd === null) errors.push(`An open-ended tier (from ${t.positionStart}) must be the last tier.`);
      else if (next.positionStart <= t.positionEnd) errors.push(`Tiers overlap around position ${next.positionStart}.`);
    }
  });
  return errors;
}

/** Points for a finishing position, read from the supplied (database-driven) system. */
export function pointsForPosition(system: PointsSystem, position: number): number {
  if (!Number.isInteger(position) || position < 1) throw new Error('Finishing position must be 1 or more.');
  const tier = system.tiers.find((t) => position >= t.positionStart && (t.positionEnd === null || position <= t.positionEnd));
  return tier ? tier.points : system.defaultPoints;
}

/**
 * Shared-rank scoring falls out of the ranking: players tied for 2nd both have
 * position 2 and both receive 2nd-place points; the next player is 4th.
 * Anyone without a finishing position (DNP/DNF/Withdrawn/Disqualified) gets 0.
 */
export function allocatePoints(
  ranked: readonly RankedEntry[],
  statuses: ReadonlyMap<number, ResultStatus>,
  system: PointsSystem | null
): Map<number, number> {
  const out = new Map<number, number>();
  for (const r of ranked) {
    const status = statuses.get(r.playerId);
    if (!system || status !== 'Completed' || r.position === null) out.set(r.playerId, 0);
    else out.set(r.playerId, pointsForPosition(system, r.position));
  }
  return out;
}
