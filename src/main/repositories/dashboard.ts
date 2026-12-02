import type { DashboardData } from '../../shared/dashboard';
import type { Db } from '../db/types';

export type { DashboardData };
import { calculateRegularSeasonStandings } from './standings';

/** "Current" season = the Active one, else the most recent Scheduled, else the most recent Draft. */
export function getDashboard(db: Db, today: string): DashboardData {
  const n = (sql: string, p: Array<string | number> = []) => db.get<{ n: number }>(sql, p)?.n ?? 0;
  const totals = {
    players: n('SELECT COUNT(*) AS n FROM players'),
    activePlayers: n("SELECT COUNT(*) AS n FROM players WHERE player_status = 'Active'"),
    seasons: n('SELECT COUNT(*) AS n FROM seasons')
  };

  const s = db.get<{ season_id: number; season_name: string; season_status: string; total_weeks: number; regular_season_weeks: number; championship_week: number }>(
    `SELECT * FROM seasons WHERE season_status IN ('Active', 'Scheduled', 'Draft')
      ORDER BY CASE season_status WHEN 'Active' THEN 0 WHEN 'Scheduled' THEN 1 ELSE 2 END, start_date DESC LIMIT 1`
  );

  let season: DashboardData['season'] = null;
  let nextEvent: DashboardData['nextEvent'] = null;
  let topFive: DashboardData['topFive'] = [];
  let finance = { collected: 0, outstanding: 0, refunded: 0 };
  let latestWinner: DashboardData['latestWinner'] = null;
  let championship: DashboardData['championship'] = null;

  if (s) {
    const st = calculateRegularSeasonStandings(db, s.season_id);
    const names = new Map(db.all<{ player_id: number; display_name: string }>('SELECT player_id, display_name FROM players').map((p) => [p.player_id, p.display_name]));
    season = {
      seasonId: s.season_id, name: s.season_name, status: s.season_status, totalWeeks: s.total_weeks,
      regularSeasonWeeks: s.regular_season_weeks, championshipWeek: s.championship_week,
      participants: n('SELECT COUNT(*) AS n FROM season_players WHERE season_id = ?', [s.season_id]),
      finalisedEvents: n("SELECT COUNT(*) AS n FROM tournaments WHERE season_id = ? AND tournament_status = 'Finalised'", [s.season_id]),
      totalEvents: s.total_weeks, isFinalStandings: st.isFinal
    };
    if (st.finalisedEvents > 0) {
      topFive = st.rows.slice(0, 5).map((r) => ({ position: r.position, displayName: names.get(r.playerId) ?? `Player ${r.playerId}`, adjustedPoints: r.adjustedPoints, pointsBeforeDrop: r.pointsBeforeDrop }));
    }
    const e = db.get<{ tournament_name: string; tournament_category: string; week_number: number; start_date: string; closing_date: string; course_name: string | null }>(
      `SELECT t.tournament_name, t.tournament_category, t.week_number, t.start_date, t.closing_date, c.course_name
         FROM tournaments t LEFT JOIN courses c ON c.course_id = t.course_id
        WHERE t.season_id = ? AND t.tournament_status IN ('Scheduled', 'In Progress') AND t.closing_date >= ?
        ORDER BY t.week_number LIMIT 1`, [s.season_id, today]
    );
    if (e) nextEvent = { name: e.tournament_name, category: e.tournament_category, weekNumber: e.week_number, startDate: e.start_date, closingDate: e.closing_date, courseName: e.course_name };

    const f = db.get<{ collected: number | null; outstanding: number | null; refunded: number | null }>(
      `SELECT SUM(CASE WHEN p.payment_status = 'Paid' THEN p.entry_fee END) AS collected,
              SUM(CASE WHEN p.payment_status = 'Unpaid' THEN p.entry_fee END) AS outstanding,
              SUM(CASE WHEN p.payment_status = 'Refunded' THEN p.entry_fee END) AS refunded
         FROM tournament_payments p JOIN tournaments t ON t.tournament_id = p.tournament_id WHERE t.season_id = ?`, [s.season_id]
    );
    finance = { collected: f?.collected ?? 0, outstanding: f?.outstanding ?? 0, refunded: f?.refunded ?? 0 };

    const last = db.get<{ tournament_id: number; tournament_name: string; week_number: number }>(
      `SELECT tournament_id, tournament_name, week_number FROM tournaments
        WHERE season_id = ? AND tournament_status = 'Finalised' ORDER BY week_number DESC LIMIT 1`, [s.season_id]);
    if (last) {
      // Ties for first are all listed; nobody is named if no one holds first place.
      const winners = db.all<{ display_name: string }>(
        `SELECT p.display_name FROM tournament_player_results r JOIN players p ON p.player_id = r.player_id
          WHERE r.tournament_id = ? AND r.finishing_position = 1 ORDER BY p.display_name COLLATE NOCASE`, [last.tournament_id]).map((w) => w.display_name);
      latestWinner = { tournamentName: last.tournament_name, weekNumber: last.week_number, winners };
    }
    const c = db.get<{ tournament_name: string; start_date: string; closing_date: string; tournament_status: string; course_name: string | null }>(
      `SELECT t.tournament_name, t.start_date, t.closing_date, t.tournament_status, c.course_name
         FROM tournaments t LEFT JOIN courses c ON c.course_id = t.course_id
        WHERE t.season_id = ? AND t.tournament_category = 'Tour Championship'`, [s.season_id]);
    if (c) championship = { name: c.tournament_name, startDate: c.start_date, closingDate: c.closing_date, courseName: c.course_name, status: c.tournament_status };
  }

  const announcements = db.all<{ title: string; category: string; created_at: string }>(
    "SELECT title, category, created_at FROM announcements WHERE status = 'Published' ORDER BY announcement_id DESC LIMIT 3"
  ).map((a) => ({ title: a.title, category: a.category, createdAt: a.created_at }));

  const recentActivity = db.all<{ action: string; created_at: string }>('SELECT action, created_at FROM audit_log ORDER BY audit_id DESC LIMIT 8')
    .map((r) => ({ action: r.action, createdAt: r.created_at }));
  return { totals, season, nextEvent, topFive, finance, latestWinner, championship, announcements, recentActivity };
}
