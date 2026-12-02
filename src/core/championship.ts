import type { ResultStatus } from '../shared/types';
import { rankByLowestScore } from './ranking';

export interface BonusTier {
  positionStart: number;
  /** null = "onwards". */
  positionEnd: number | null;
  /** Starting score adjustment, 0 or negative (e.g. -10). */
  bonus: number;
}

export interface BonusConfig {
  tiers: BonusTier[];
  /** Bonus for positions beyond every tier; Even par (0) by default. */
  defaultBonus: number;
}

export function validateBonusConfig(cfg: BonusConfig): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(cfg.defaultBonus) || cfg.defaultBonus > 0) errors.push('The default starting bonus must be a whole number of 0 (Even) or less.');
  const tiers = [...cfg.tiers].sort((a, b) => a.positionStart - b.positionStart);
  tiers.forEach((t, i) => {
    if (!Number.isInteger(t.positionStart) || t.positionStart < 1) errors.push(`Bonus tier ${i + 1}: start position must be 1 or more.`);
    if (t.positionEnd !== null && (!Number.isInteger(t.positionEnd) || t.positionEnd < t.positionStart)) {
      errors.push(`Bonus tier starting at ${t.positionStart}: end position must be at least the start position.`);
    }
    if (!Number.isInteger(t.bonus) || t.bonus > 0) errors.push(`Bonus tier starting at ${t.positionStart}: bonus must be 0 (Even) or a negative whole number.`);
    const next = tiers[i + 1];
    if (next) {
      if (t.positionEnd === null) errors.push(`An open-ended bonus tier (from ${t.positionStart}) must be the last tier.`);
      else if (next.positionStart <= t.positionEnd) errors.push(`Bonus tiers overlap around position ${next.positionStart}.`);
    }
  });
  return errors;
}

/** Starting bonus for a final regular-season position; works for any number of players. */
export function startingBonusForPosition(cfg: BonusConfig, position: number): number {
  if (!Number.isInteger(position) || position < 1) throw new Error('Regular-season position must be 1 or more.');
  const tier = cfg.tiers.find((t) => position >= t.positionStart && (t.positionEnd === null || position <= t.positionEnd));
  return tier ? tier.bonus : cfg.defaultBonus;
}

/** Adjusted Championship Score = four-round gross score relative to par + starting bonus. */
export function adjustedChampionshipScore(grossRelativeToPar: number, startingBonus: number): number {
  return grossRelativeToPar + startingBonus;
}

export interface ChampionshipEntry {
  playerId: number;
  /** Final adjusted regular-season position (shared positions allowed). */
  regularSeasonPosition: number;
  status: ResultStatus;
  /** Four-round gross score relative to par; required for Completed. */
  grossRelativeToPar: number | null;
  playoffOrder?: number | null;
}

export interface ChampionshipRow {
  playerId: number;
  regularSeasonPosition: number;
  startingBonus: number;
  grossRelativeToPar: number | null;
  adjustedScore: number | null;
  position: number | null;
  tied: boolean;
  label: string;
  /** Regular-season position minus championship position (positive = climbed). */
  climb: number | null;
}

/**
 * Pure function: reads final regular-season positions and returns championship rows.
 * It has no way to alter regular-season points or standings.
 */
export function computeChampionship(entries: readonly ChampionshipEntry[], cfg: BonusConfig): ChampionshipRow[] {
  const errors = validateBonusConfig(cfg);
  if (errors.length) throw new Error(errors.join(' '));

  const withScores = entries.map((e) => {
    const bonus = startingBonusForPosition(cfg, e.regularSeasonPosition);
    const adjusted = e.status === 'Completed' && e.grossRelativeToPar !== null ? adjustedChampionshipScore(e.grossRelativeToPar, bonus) : null;
    return { e, bonus, adjusted };
  });

  const ranks = rankByLowestScore(
    withScores.map(({ e, adjusted }) => ({ playerId: e.playerId, status: e.status, score: adjusted, playoffOrder: e.playoffOrder }))
  );
  const rankById = new Map(ranks.map((r) => [r.playerId, r]));

  return withScores
    .map(({ e, bonus, adjusted }) => {
      const r = rankById.get(e.playerId)!;
      return {
        playerId: e.playerId,
        regularSeasonPosition: e.regularSeasonPosition,
        startingBonus: bonus,
        grossRelativeToPar: e.grossRelativeToPar,
        adjustedScore: adjusted,
        position: r.position,
        tied: r.tied,
        label: r.label,
        climb: r.position === null ? null : e.regularSeasonPosition - r.position
      };
    })
    .sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || a.playerId - b.playerId);
}
