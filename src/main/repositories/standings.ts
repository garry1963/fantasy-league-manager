import { computeStandings, type PlayerEventRecord, type StandingRow } from '../../core/standings';
import type { TournamentCategory } from '../../shared/types';
import type { Db } from '../db/types';

export interface RegularSeasonStandings {
  /** Provisional until every regular-season event is finalised. */
  isFinal: boolean;
  finalisedEvents: number;
  totalRegularEvents: number;
  rows: StandingRow[];
}

/**
 * Regular-season standings, calculated live from finalised results. Only
 * finalised, non-Tour-Championship events count; events a player has no result
 * row for (including future events) are simply absent, never zero.
 */
export function calculateRegularSeasonStandings(db: Db, seasonId: number): RegularSeasonStandings {
  const players = db.all<{ player_id: number }>('SELECT player_id FROM season_players WHERE season_id = ?', [seasonId]).map((r) => r.player_id);

  const records = db.all<{ player_id: number; tournament_id: number; week_number: number; tournament_name: string; tournament_category: TournamentCategory; points_awarded: number; finishing_position: number | null }>(
    `SELECT r.player_id, t.tournament_id, t.week_number, t.tournament_name, t.tournament_category, r.points_awarded, r.finishing_position
       FROM tournament_player_results r
       JOIN tournaments t ON t.tournament_id = r.tournament_id
      WHERE t.season_id = ? AND t.tournament_category <> 'Tour Championship'
        AND t.tournament_status = 'Finalised' AND r.is_finalised = 1`, [seasonId]
  ).map<PlayerEventRecord>((r) => ({
    playerId: r.player_id, tournamentId: r.tournament_id, weekNumber: r.week_number, name: r.tournament_name,
    category: r.tournament_category, points: r.points_awarded, position: r.finishing_position
  }));

  const drop = db.get<{ enabled: number; n: number }>('SELECT enabled, number_of_results_to_drop AS n FROM drop_week_settings WHERE season_id = ?', [seasonId]);
  const rows = computeStandings(players, records, { enabled: (drop?.enabled ?? 0) === 1, numberToDrop: drop?.n ?? 0 });

  const counts = db.get<{ fin: number; total: number }>(
    `SELECT SUM(tournament_status = 'Finalised') AS fin, COUNT(*) AS total FROM tournaments WHERE season_id = ? AND tournament_category <> 'Tour Championship'`, [seasonId]
  );
  const fin = counts?.fin ?? 0, total = counts?.total ?? 0;
  return { isFinal: total > 0 && fin === total, finalisedEvents: fin, totalRegularEvents: total, rows };
}
