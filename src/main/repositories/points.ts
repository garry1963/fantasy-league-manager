import type { BonusConfig } from '../../core/championship';
import type { PointsSystem } from '../../core/points';
import type { TournamentCategory } from '../../shared/types';
import type { Db } from '../db/types';

/** Reads the active points system for a category from the database (never hard-coded). Null = no points awarded. */
export function loadActivePointsSystem(db: Db, category: TournamentCategory): PointsSystem | null {
  const sys = db.get<{ points_system_id: number; default_points: number }>(
    'SELECT points_system_id, default_points FROM points_systems WHERE tournament_category = ? AND is_active = 1', [category]
  );
  if (!sys) return null;
  const tiers = db.all<{ s: number; e: number | null; p: number }>(
    'SELECT finishing_position_start AS s, finishing_position_end AS e, points_value AS p FROM points_tiers WHERE points_system_id = ? ORDER BY finishing_position_start',
    [sys.points_system_id]
  ).map((t) => ({ positionStart: t.s, positionEnd: t.e, points: t.p }));
  return { tiers, defaultPoints: sys.default_points };
}

export function loadSeasonBonusConfig(db: Db, seasonId: number): BonusConfig {
  const tiers = db.all<{ s: number; e: number | null; b: number }>(
    'SELECT finishing_position_start AS s, finishing_position_end AS e, starting_bonus AS b FROM championship_bonuses WHERE season_id = ? ORDER BY finishing_position_start', [seasonId]
  ).map((t) => ({ positionStart: t.s, positionEnd: t.e, bonus: t.b }));
  const cfg = db.get<{ default_bonus: number }>('SELECT default_bonus FROM championship_settings WHERE season_id = ?', [seasonId]);
  return { tiers, defaultBonus: cfg?.default_bonus ?? 0 };
}
