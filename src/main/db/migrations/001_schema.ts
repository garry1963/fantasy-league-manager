import type { Db } from '../types';
import {
  ANNOUNCEMENT_CATEGORIES, ANNOUNCEMENT_STATUSES, PARTICIPATION_STATUSES, PAYMENT_STATUSES, PAYOUT_STATUSES,
  PLAYER_STATUSES, RESULT_STATUSES, SEASON_STATUSES, TOURNAMENT_CATEGORIES, TOURNAMENT_STATUSES
} from '../../../shared/types';

const list = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(', ');

export function up(db: Db): void {
  db.exec(`
-- ───────────────────────── Players & courses ─────────────────────────
CREATE TABLE players (
  player_id           INTEGER PRIMARY KEY AUTOINCREMENT,
  player_name         TEXT NOT NULL CHECK (length(trim(player_name)) > 0),
  display_name        TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  profile_image       TEXT,
  contact_information TEXT,
  registration_date   TEXT NOT NULL DEFAULT (date('now')),
  player_status       TEXT NOT NULL DEFAULT 'Active' CHECK (player_status IN (${list(PLAYER_STATUSES)})),
  notes               TEXT
);
CREATE UNIQUE INDEX ux_players_display_name ON players (display_name COLLATE NOCASE);
CREATE INDEX ix_players_name   ON players (player_name COLLATE NOCASE);
CREATE INDEX ix_players_status ON players (player_status);

CREATE TABLE courses (
  course_id     INTEGER PRIMARY KEY AUTOINCREMENT,
  course_name   TEXT NOT NULL CHECK (length(trim(course_name)) > 0),
  country       TEXT,
  region        TEXT,
  course_type   TEXT,
  description   TEXT,
  designer      TEXT,
  hole_count    INTEGER NOT NULL DEFAULT 18 CHECK (hole_count > 0),
  course_length INTEGER CHECK (course_length IS NULL OR course_length > 0),
  difficulty    TEXT,
  theme         TEXT,
  image_path    TEXT,
  notes         TEXT
);
CREATE UNIQUE INDEX ux_courses_name ON courses (course_name COLLATE NOCASE);
CREATE INDEX ix_courses_theme ON courses (theme);

CREATE TABLE course_holes (
  course_id   INTEGER NOT NULL REFERENCES courses (course_id) ON DELETE CASCADE,
  hole_number INTEGER NOT NULL CHECK (hole_number BETWEEN 1 AND 18),
  par         INTEGER NOT NULL CHECK (par BETWEEN 3 AND 6),
  PRIMARY KEY (course_id, hole_number)
);

-- ───────────────────────── Seasons ─────────────────────────
CREATE TABLE seasons (
  season_id            INTEGER PRIMARY KEY AUTOINCREMENT,
  season_name          TEXT NOT NULL CHECK (length(trim(season_name)) > 0),
  description          TEXT,
  start_date           TEXT NOT NULL,
  total_weeks          INTEGER NOT NULL CHECK (total_weeks >= 2),
  regular_season_weeks INTEGER NOT NULL,
  championship_week    INTEGER NOT NULL,
  weekly_start_day     INTEGER NOT NULL DEFAULT 1 CHECK (weekly_start_day BETWEEN 0 AND 6),
  weekly_close_day     INTEGER NOT NULL DEFAULT 0 CHECK (weekly_close_day BETWEEN 0 AND 6),
  season_status        TEXT NOT NULL DEFAULT 'Draft' CHECK (season_status IN (${list(SEASON_STATUSES)})),
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  -- The final week is always the Tour Championship; every earlier week is regular season.
  CHECK (regular_season_weeks = total_weeks - 1),
  CHECK (championship_week = total_weeks),
  CHECK (weekly_start_day <> weekly_close_day)
);
CREATE UNIQUE INDEX ux_seasons_name ON seasons (season_name COLLATE NOCASE);
CREATE INDEX ix_seasons_status ON seasons (season_status);

CREATE TABLE season_players (
  season_player_id     INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id            INTEGER NOT NULL REFERENCES seasons (season_id) ON DELETE CASCADE,
  player_id            INTEGER NOT NULL REFERENCES players (player_id) ON DELETE RESTRICT,
  participation_status TEXT NOT NULL DEFAULT 'Active' CHECK (participation_status IN (${list(PARTICIPATION_STATUSES)})),
  registration_date    TEXT NOT NULL DEFAULT (date('now')),
  withdrawal_date      TEXT,
  notes                TEXT,
  UNIQUE (season_id, player_id)
);
CREATE INDEX ix_season_players_player ON season_players (player_id);

CREATE TABLE season_competition_settings (
  season_id             INTEGER PRIMARY KEY REFERENCES seasons (season_id) ON DELETE CASCADE,
  swing_difficulty      TEXT NOT NULL,
  swing_input           TEXT NOT NULL,
  putt_previews         INTEGER NOT NULL CHECK (putt_previews >= 0),
  distance_control_meter TEXT NOT NULL,
  scout_camera          TEXT NOT NULL,
  pro_vision_wind_elevation TEXT NOT NULL,
  green_grids_lie_grid  TEXT NOT NULL,
  consumable_golf_balls TEXT NOT NULL
);

-- ───────────────────────── Tournaments ─────────────────────────
CREATE TABLE payout_schemes (
  payout_scheme_id INTEGER PRIMARY KEY AUTOINCREMENT,
  scheme_name      TEXT NOT NULL UNIQUE,
  is_default       INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1))
);
CREATE UNIQUE INDEX ux_payout_schemes_default ON payout_schemes (is_default) WHERE is_default = 1;

CREATE TABLE payout_scheme_places (
  payout_scheme_id INTEGER NOT NULL REFERENCES payout_schemes (payout_scheme_id) ON DELETE CASCADE,
  position         INTEGER NOT NULL CHECK (position >= 1),
  basis_points     INTEGER NOT NULL CHECK (basis_points > 0 AND basis_points <= 10000),
  PRIMARY KEY (payout_scheme_id, position)
);

CREATE TABLE tournaments (
  tournament_id       INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id           INTEGER NOT NULL REFERENCES seasons (season_id) ON DELETE CASCADE,
  week_number         INTEGER NOT NULL CHECK (week_number >= 1),
  tournament_name     TEXT NOT NULL CHECK (length(trim(tournament_name)) > 0),
  tournament_category TEXT NOT NULL CHECK (tournament_category IN (${list(TOURNAMENT_CATEGORIES)})),
  course_id           INTEGER REFERENCES courses (course_id) ON DELETE SET NULL,
  start_date          TEXT NOT NULL,
  closing_date        TEXT NOT NULL,
  round_count         INTEGER NOT NULL CHECK (round_count >= 1),
  hole_count          INTEGER NOT NULL CHECK (hole_count >= 1),
  entry_fee           INTEGER NOT NULL DEFAULT 0 CHECK (entry_fee >= 0),
  payout_scheme_id    INTEGER REFERENCES payout_schemes (payout_scheme_id) ON DELETE SET NULL,
  tournament_status   TEXT NOT NULL DEFAULT 'Scheduled' CHECK (tournament_status IN (${list(TOURNAMENT_STATUSES)})),
  notes               TEXT,
  UNIQUE (season_id, week_number),
  CHECK (closing_date >= start_date)
);
CREATE INDEX ix_tournaments_season   ON tournaments (season_id, week_number);
CREATE INDEX ix_tournaments_course   ON tournaments (course_id);
CREATE INDEX ix_tournaments_status   ON tournaments (tournament_status);

CREATE TABLE tournament_rounds (
  round_id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id    INTEGER NOT NULL REFERENCES tournaments (tournament_id) ON DELETE CASCADE,
  round_number     INTEGER NOT NULL CHECK (round_number >= 1),
  weather          TEXT,
  wind_strength    TEXT,
  wind_direction   TEXT,
  pin_position     INTEGER CHECK (pin_position IS NULL OR pin_position >= 1),
  green_firmness   TEXT,
  green_speed      TEXT,
  fairway_firmness TEXT,
  time_of_day      TEXT,
  notes            TEXT,
  UNIQUE (tournament_id, round_number),
  UNIQUE (round_id, tournament_id)
);

CREATE TABLE tournament_player_results (
  result_id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id     INTEGER NOT NULL REFERENCES tournaments (tournament_id) ON DELETE CASCADE,
  player_id         INTEGER NOT NULL REFERENCES players (player_id) ON DELETE RESTRICT,
  result_status     TEXT NOT NULL DEFAULT 'Completed' CHECK (result_status IN (${list(RESULT_STATUSES)})),
  finishing_position INTEGER CHECK (finishing_position IS NULL OR finishing_position >= 1),
  total_gross_score INTEGER CHECK (total_gross_score IS NULL OR total_gross_score > 0),
  score_relative_to_par INTEGER,
  points_awarded    INTEGER NOT NULL DEFAULT 0 CHECK (points_awarded >= 0),
  playoff_order     INTEGER CHECK (playoff_order IS NULL OR playoff_order >= 1),
  is_finalised      INTEGER NOT NULL DEFAULT 0 CHECK (is_finalised IN (0, 1)),
  notes             TEXT,
  UNIQUE (tournament_id, player_id),
  -- No invented finishing positions for anyone who did not complete the event.
  CHECK (result_status = 'Completed' OR finishing_position IS NULL)
);
CREATE INDEX ix_results_player ON tournament_player_results (player_id);

CREATE TABLE result_history (
  history_id         INTEGER PRIMARY KEY AUTOINCREMENT,
  result_id          INTEGER NOT NULL REFERENCES tournament_player_results (result_id) ON DELETE CASCADE,
  kind               TEXT NOT NULL CHECK (kind IN ('Original', 'Amendment')),
  result_status      TEXT NOT NULL,
  finishing_position INTEGER,
  total_gross_score  INTEGER,
  score_relative_to_par INTEGER,
  points_awarded     INTEGER NOT NULL,
  reason             TEXT,
  recorded_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_result_history_result ON result_history (result_id);

CREATE TABLE hole_scores (
  hole_score_id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id         INTEGER NOT NULL,
  round_id              INTEGER NOT NULL,
  player_id             INTEGER NOT NULL REFERENCES players (player_id) ON DELETE RESTRICT,
  hole_number           INTEGER NOT NULL CHECK (hole_number BETWEEN 1 AND 18),
  hole_par              INTEGER NOT NULL CHECK (hole_par BETWEEN 3 AND 6),
  strokes               INTEGER NOT NULL CHECK (strokes BETWEEN 1 AND 25),
  score_relative_to_par INTEGER NOT NULL,
  CHECK (score_relative_to_par = strokes - hole_par),
  UNIQUE (round_id, player_id, hole_number),
  -- A hole score's round must belong to the same tournament.
  FOREIGN KEY (round_id, tournament_id) REFERENCES tournament_rounds (round_id, tournament_id) ON DELETE CASCADE
);
CREATE INDEX ix_hole_scores_player ON hole_scores (tournament_id, player_id);

CREATE TABLE score_adjustments (
  adjustment_id        INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id        INTEGER NOT NULL REFERENCES tournaments (tournament_id) ON DELETE CASCADE,
  player_id            INTEGER NOT NULL REFERENCES players (player_id) ON DELETE RESTRICT,
  round_number         INTEGER NOT NULL CHECK (round_number >= 1),
  reason               TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  supporting_notes     TEXT NOT NULL CHECK (length(trim(supporting_notes)) > 0),
  original_score_status TEXT NOT NULL,
  adjustment_details   TEXT NOT NULL CHECK (length(trim(adjustment_details)) > 0),
  admin_confirmed      INTEGER NOT NULL CHECK (admin_confirmed = 1),
  created_at           TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ───────────────────────── Points & standings ─────────────────────────
CREATE TABLE points_systems (
  points_system_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  system_name         TEXT NOT NULL UNIQUE,
  tournament_category TEXT NOT NULL CHECK (tournament_category IN (${list(TOURNAMENT_CATEGORIES)})),
  is_active           INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
  default_points      INTEGER NOT NULL DEFAULT 0 CHECK (default_points >= 0)
);
-- At most one active system per category.
CREATE UNIQUE INDEX ux_points_systems_active ON points_systems (tournament_category) WHERE is_active = 1;

CREATE TABLE points_tiers (
  points_tier_id           INTEGER PRIMARY KEY AUTOINCREMENT,
  points_system_id         INTEGER NOT NULL REFERENCES points_systems (points_system_id) ON DELETE CASCADE,
  finishing_position_start INTEGER NOT NULL CHECK (finishing_position_start >= 1),
  finishing_position_end   INTEGER,
  points_value             INTEGER NOT NULL CHECK (points_value >= 0),
  CHECK (finishing_position_end IS NULL OR finishing_position_end >= finishing_position_start),
  UNIQUE (points_system_id, finishing_position_start)
);

CREATE TABLE drop_week_settings (
  drop_setting_id         INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id               INTEGER NOT NULL UNIQUE REFERENCES seasons (season_id) ON DELETE CASCADE,
  enabled                 INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  number_of_results_to_drop INTEGER NOT NULL DEFAULT 1 CHECK (number_of_results_to_drop >= 0),
  tie_break_rule          TEXT NOT NULL DEFAULT 'EarliestEventFirst' CHECK (tie_break_rule IN ('EarliestEventFirst'))
);

-- A cache only: standings can always be recalculated from tournament_player_results.
CREATE TABLE season_standings (
  standing_id       INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id         INTEGER NOT NULL REFERENCES seasons (season_id) ON DELETE CASCADE,
  player_id         INTEGER NOT NULL REFERENCES players (player_id) ON DELETE RESTRICT,
  position          INTEGER NOT NULL CHECK (position >= 1),
  points_before_drop INTEGER NOT NULL,
  dropped_points    INTEGER NOT NULL,
  adjusted_points   INTEGER NOT NULL,
  is_final          INTEGER NOT NULL DEFAULT 0 CHECK (is_final IN (0, 1)),
  calculated_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (season_id, player_id)
);

-- ───────────────────────── Tour Championship ─────────────────────────
CREATE TABLE championship_settings (
  championship_setting_id INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id     INTEGER NOT NULL UNIQUE REFERENCES seasons (season_id) ON DELETE CASCADE,
  course_id     INTEGER REFERENCES courses (course_id) ON DELETE SET NULL,
  round_count   INTEGER NOT NULL DEFAULT 4 CHECK (round_count >= 1),
  hole_count    INTEGER NOT NULL DEFAULT 72 CHECK (hole_count >= 1),
  default_bonus INTEGER NOT NULL DEFAULT 0 CHECK (default_bonus <= 0)
);

CREATE TABLE championship_bonuses (
  bonus_id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id                INTEGER NOT NULL REFERENCES seasons (season_id) ON DELETE CASCADE,
  finishing_position_start INTEGER NOT NULL CHECK (finishing_position_start >= 1),
  finishing_position_end   INTEGER,
  starting_bonus           INTEGER NOT NULL CHECK (starting_bonus <= 0),
  CHECK (finishing_position_end IS NULL OR finishing_position_end >= finishing_position_start),
  UNIQUE (season_id, finishing_position_start)
);

CREATE TABLE default_championship_bonuses (
  finishing_position_start INTEGER PRIMARY KEY CHECK (finishing_position_start >= 1),
  finishing_position_end   INTEGER,
  starting_bonus           INTEGER NOT NULL CHECK (starting_bonus <= 0),
  CHECK (finishing_position_end IS NULL OR finishing_position_end >= finishing_position_start)
);

CREATE TABLE championship_results (
  championship_result_id INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id         INTEGER NOT NULL REFERENCES seasons (season_id) ON DELETE CASCADE,
  player_id         INTEGER NOT NULL REFERENCES players (player_id) ON DELETE RESTRICT,
  regular_season_position INTEGER NOT NULL CHECK (regular_season_position >= 1),
  starting_bonus    INTEGER NOT NULL CHECK (starting_bonus <= 0),
  gross_total       INTEGER,
  score_relative_to_par INTEGER,
  adjusted_score    INTEGER,
  finishing_position INTEGER CHECK (finishing_position IS NULL OR finishing_position >= 1),
  playoff_order     INTEGER CHECK (playoff_order IS NULL OR playoff_order >= 1),
  result_status     TEXT NOT NULL DEFAULT 'Completed' CHECK (result_status IN (${list(RESULT_STATUSES)})),
  UNIQUE (season_id, player_id),
  CHECK (result_status = 'Completed' OR finishing_position IS NULL)
);

-- ───────────────────────── Finance (VC, whole numbers only) ─────────────────────────
CREATE TABLE tournament_payments (
  payment_id     INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id  INTEGER NOT NULL REFERENCES tournaments (tournament_id) ON DELETE CASCADE,
  player_id      INTEGER NOT NULL REFERENCES players (player_id) ON DELETE RESTRICT,
  entry_fee      INTEGER NOT NULL CHECK (entry_fee >= 0),
  payment_status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (payment_status IN (${list(PAYMENT_STATUSES)})),
  payment_date   TEXT,
  notes          TEXT,
  UNIQUE (tournament_id, player_id)
);
CREATE INDEX ix_payments_player ON tournament_payments (player_id);

CREATE TABLE tournament_payouts (
  payout_id           INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id       INTEGER NOT NULL REFERENCES tournaments (tournament_id) ON DELETE CASCADE,
  player_id           INTEGER NOT NULL REFERENCES players (player_id) ON DELETE RESTRICT,
  finishing_position  INTEGER NOT NULL CHECK (finishing_position >= 1),
  payout_basis_points INTEGER NOT NULL CHECK (payout_basis_points >= 0),
  vc_amount           INTEGER NOT NULL CHECK (vc_amount >= 0),
  payout_status       TEXT NOT NULL DEFAULT 'Pending' CHECK (payout_status IN (${list(PAYOUT_STATUSES)})),
  UNIQUE (tournament_id, player_id)
);

CREATE TABLE financial_adjustments (
  adjustment_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id       INTEGER REFERENCES seasons (season_id) ON DELETE SET NULL,
  player_id       INTEGER REFERENCES players (player_id) ON DELETE RESTRICT,
  tournament_id   INTEGER REFERENCES tournaments (tournament_id) ON DELETE SET NULL,
  amount          INTEGER NOT NULL CHECK (amount <> 0),
  adjustment_type TEXT NOT NULL,
  reason          TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  adjustment_date TEXT NOT NULL DEFAULT (date('now'))
);

-- ───────────────────────── History & administration ─────────────────────────
CREATE TABLE awards (
  award_id              INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id             INTEGER NOT NULL REFERENCES seasons (season_id) ON DELETE CASCADE,
  player_id             INTEGER NOT NULL REFERENCES players (player_id) ON DELETE RESTRICT,
  award_name            TEXT NOT NULL CHECK (length(trim(award_name)) > 0),
  award_category        TEXT NOT NULL,
  related_tournament_id INTEGER REFERENCES tournaments (tournament_id) ON DELETE SET NULL,
  award_date            TEXT,
  image_path            TEXT,
  notes                 TEXT
);
CREATE INDEX ix_awards_season ON awards (season_id);
CREATE INDEX ix_awards_player ON awards (player_id);

CREATE TABLE announcements (
  announcement_id INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id       INTEGER REFERENCES seasons (season_id) ON DELETE SET NULL,
  tournament_id   INTEGER REFERENCES tournaments (tournament_id) ON DELETE SET NULL,
  title           TEXT NOT NULL CHECK (length(trim(title)) > 0),
  message         TEXT NOT NULL,
  category        TEXT NOT NULL CHECK (category IN (${list(ANNOUNCEMENT_CATEGORIES)})),
  status          TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN (${list(ANNOUNCEMENT_STATUSES)})),
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE audit_log (
  audit_id          INTEGER PRIMARY KEY AUTOINCREMENT,
  action            TEXT NOT NULL,
  related_table     TEXT,
  related_record_id TEXT,
  previous_value    TEXT,
  new_value         TEXT,
  reason            TEXT,
  admin_confirmed   INTEGER NOT NULL DEFAULT 0 CHECK (admin_confirmed IN (0, 1)),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_audit_created ON audit_log (created_at);

CREATE TABLE app_settings (
  setting_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  setting_name  TEXT NOT NULL UNIQUE,
  setting_value TEXT NOT NULL
);

-- ───────────────────────── Database-level competition guard rails ─────────────────────────
-- Defence in depth: these hold even if application code has a bug.

CREATE TRIGGER trg_tournaments_week_guard_ins BEFORE INSERT ON tournaments
BEGIN
  SELECT RAISE(ABORT, 'Week number is outside the season length')
   WHERE NEW.week_number > (SELECT total_weeks FROM seasons WHERE season_id = NEW.season_id);
  SELECT RAISE(ABORT, 'Only the Tour Championship may occupy the final season week')
   WHERE NEW.tournament_category <> 'Tour Championship'
     AND NEW.week_number = (SELECT championship_week FROM seasons WHERE season_id = NEW.season_id);
  SELECT RAISE(ABORT, 'The Tour Championship must be scheduled in the final season week')
   WHERE NEW.tournament_category = 'Tour Championship'
     AND NEW.week_number <> (SELECT championship_week FROM seasons WHERE season_id = NEW.season_id);
END;

CREATE TRIGGER trg_tournaments_week_guard_upd BEFORE UPDATE OF week_number, tournament_category, season_id ON tournaments
BEGIN
  SELECT RAISE(ABORT, 'Week number is outside the season length')
   WHERE NEW.week_number > (SELECT total_weeks FROM seasons WHERE season_id = NEW.season_id);
  SELECT RAISE(ABORT, 'Only the Tour Championship may occupy the final season week')
   WHERE NEW.tournament_category <> 'Tour Championship'
     AND NEW.week_number = (SELECT championship_week FROM seasons WHERE season_id = NEW.season_id);
  SELECT RAISE(ABORT, 'The Tour Championship must be scheduled in the final season week')
   WHERE NEW.tournament_category = 'Tour Championship'
     AND NEW.week_number <> (SELECT championship_week FROM seasons WHERE season_id = NEW.season_id);
END;

CREATE TRIGGER trg_results_no_championship_points_ins BEFORE INSERT ON tournament_player_results
BEGIN
  SELECT RAISE(ABORT, 'Tour Championship results cannot award regular-season points')
   WHERE NEW.points_awarded <> 0
     AND (SELECT tournament_category FROM tournaments WHERE tournament_id = NEW.tournament_id) = 'Tour Championship';
END;

CREATE TRIGGER trg_results_no_championship_points_upd BEFORE UPDATE OF points_awarded, tournament_id ON tournament_player_results
BEGIN
  SELECT RAISE(ABORT, 'Tour Championship results cannot award regular-season points')
   WHERE NEW.points_awarded <> 0
     AND (SELECT tournament_category FROM tournaments WHERE tournament_id = NEW.tournament_id) = 'Tour Championship';
END;

-- Historical records are never silently deleted.
CREATE TRIGGER trg_audit_log_immutable_upd BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'The audit log cannot be edited'); END;
CREATE TRIGGER trg_audit_log_immutable_del BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'The audit log cannot be deleted from'); END;
`);
}
