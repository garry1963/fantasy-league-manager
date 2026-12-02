import { computeSeasonStructure, generateSeasonSlots, validateMajorWeeks, validateWeeklyDays, validateTotalWeeks } from '../../core/seasonWeeks';
import { isValidIsoDate } from '../../core/dates';
import { assertValid, ValidationError } from '../../shared/errors';
import type { SeasonStatus, TournamentCategory } from '../../shared/types';
import type { Db } from '../db/types';
import { writeAudit } from './audit';
import { getIntSetting, getSetting } from './settings';

export interface CompetitionSettings {
  swingDifficulty: string;
  swingInput: string;
  puttPreviews: number;
  distanceControlMeter: string;
  scoutCamera: string;
  proVisionWindElevation: string;
  greenGridsLieGrid: string;
  consumableGolfBalls: string;
}

export interface SeasonWizardInput {
  name: string;
  description?: string;
  startDate: string;
  totalWeeks: number;
  weeklyStartDay?: number;
  weeklyCloseDay?: number;
  majorWeeks: number[];
  majorNames?: Record<number, string>;
  /** Optional course per week number. */
  courseByWeek?: Record<number, number>;
  championshipCourseId?: number;
  participantIds: number[];
  dropWeek?: { enabled: boolean; count: number };
  competition?: Partial<CompetitionSettings>;
  status?: Extract<SeasonStatus, 'Draft' | 'Scheduled'>;
}

const FEE_KEY: Record<TournamentCategory, string> = {
  'Standard Tournament': 'standard', 'Realm Major': 'major', 'Special Event': 'special', 'Tour Championship': 'championship'
};

export function defaultCompetitionSettings(db: Db): CompetitionSettings {
  return {
    swingDifficulty: getSetting(db, 'comp_swing_difficulty'),
    swingInput: getSetting(db, 'comp_swing_input'),
    puttPreviews: getIntSetting(db, 'comp_putt_previews'),
    distanceControlMeter: getSetting(db, 'comp_distance_control_meter'),
    scoutCamera: getSetting(db, 'comp_scout_camera'),
    proVisionWindElevation: getSetting(db, 'comp_pro_vision_wind_elevation'),
    greenGridsLieGrid: getSetting(db, 'comp_green_grids_lie_grid'),
    consumableGolfBalls: getSetting(db, 'comp_consumable_golf_balls')
  };
}

/**
 * Creates a season, its full week-by-week tournament schedule (with the Tour
 * Championship in the final week), rounds, participants, drop-week settings,
 * championship settings/bonuses and competition settings, all in ONE transaction:
 * either everything is created or nothing is.
 */
export function createSeason(db: Db, input: SeasonWizardInput): number {
  const startDay = input.weeklyStartDay ?? getIntSetting(db, 'default_weekly_start_day');
  const closeDay = input.weeklyCloseDay ?? getIntSetting(db, 'default_weekly_close_day');
  const errors: string[] = [];
  if (!input.name?.trim()) errors.push('Season name is required.');
  if (!isValidIsoDate(input.startDate)) errors.push('Season start date must be a valid date.');
  errors.push(...validateTotalWeeks(input.totalWeeks), ...validateWeeklyDays(startDay, closeDay));
  if (errors.length === 0) errors.push(...validateMajorWeeks(input.majorWeeks, computeSeasonStructure(input.totalWeeks)));
  const ids = input.participantIds ?? [];
  if (new Set(ids).size !== ids.length) errors.push('A player cannot be entered in the same season twice.');
  assertValid(errors);

  return db.transaction(() => {
    if (db.get('SELECT 1 FROM seasons WHERE season_name = ? COLLATE NOCASE', [input.name.trim()])) {
      throw new ValidationError(`A season named "${input.name.trim()}" already exists.`);
    }
    for (const id of ids) {
      const p = db.get<{ player_status: string; display_name: string }>('SELECT player_status, display_name FROM players WHERE player_id = ?', [id]);
      if (!p) throw new ValidationError(`Player ${id} does not exist.`);
      if (p.player_status !== 'Active') throw new ValidationError(`${p.display_name} is ${p.player_status} and cannot be entered. Set them Active first.`);
    }

    const s = computeSeasonStructure(input.totalWeeks);
    const seasonId = db.run(
      `INSERT INTO seasons (season_name, description, start_date, total_weeks, regular_season_weeks, championship_week, weekly_start_day, weekly_close_day, season_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [input.name.trim(), input.description?.trim() || null, input.startDate, s.totalWeeks, s.regularSeasonWeeks, s.championshipWeek, startDay, closeDay, input.status ?? 'Draft']
    ).lastInsertRowid;

    const slots = generateSeasonSlots({ startDate: input.startDate, totalWeeks: input.totalWeeks, weeklyStartDay: startDay, weeklyCloseDay: closeDay, majorWeeks: input.majorWeeks, majorNames: input.majorNames });
    const defaultScheme = db.get<{ payout_scheme_id: number }>('SELECT payout_scheme_id FROM payout_schemes WHERE is_default = 1');

    for (const slot of slots) {
      const key = FEE_KEY[slot.category];
      const rounds = getIntSetting(db, `default_rounds_${key}`);
      const fee = getIntSetting(db, `default_fee_${key}`);
      const course = slot.category === 'Tour Championship' ? input.championshipCourseId : input.courseByWeek?.[slot.weekNumber];
      const tid = db.run(
        `INSERT INTO tournaments (season_id, week_number, tournament_name, tournament_category, course_id, start_date, closing_date, round_count, hole_count, entry_fee, payout_scheme_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [seasonId, slot.weekNumber, slot.name, slot.category, course ?? null, slot.startDate, slot.closingDate, rounds, rounds * 18, fee, defaultScheme?.payout_scheme_id ?? null]
      ).lastInsertRowid;
      for (let r = 1; r <= rounds; r++) db.run('INSERT INTO tournament_rounds (tournament_id, round_number) VALUES (?, ?)', [tid, r]);
    }

    for (const pid of ids) db.run('INSERT INTO season_players (season_id, player_id) VALUES (?, ?)', [seasonId, pid]);

    const drop = input.dropWeek ?? { enabled: getIntSetting(db, 'default_drop_enabled') === 1, count: getIntSetting(db, 'default_drop_count') };
    if (!Number.isInteger(drop.count) || drop.count < 0) throw new ValidationError('The number of dropped results must be 0 or more.');
    db.run('INSERT INTO drop_week_settings (season_id, enabled, number_of_results_to_drop) VALUES (?, ?, ?)', [seasonId, drop.enabled ? 1 : 0, drop.count]);

    const venueName = getSetting(db, 'default_championship_venue');
    const venue = input.championshipCourseId ?? db.get<{ course_id: number }>('SELECT course_id FROM courses WHERE course_name = ? COLLATE NOCASE', [venueName])?.course_id;
    const champRounds = getIntSetting(db, 'default_rounds_championship');
    db.run('INSERT INTO championship_settings (season_id, course_id, round_count, hole_count, default_bonus) VALUES (?, ?, ?, ?, ?)',
      [seasonId, venue ?? null, champRounds, champRounds * 18, getIntSetting(db, 'default_championship_default_bonus')]);
    db.run(`INSERT INTO championship_bonuses (season_id, finishing_position_start, finishing_position_end, starting_bonus)
            SELECT ?, finishing_position_start, finishing_position_end, starting_bonus FROM default_championship_bonuses`, [seasonId]);
    if (venue) db.run("UPDATE tournaments SET course_id = ? WHERE season_id = ? AND tournament_category = 'Tour Championship' AND course_id IS NULL", [venue, seasonId]);

    const c = { ...defaultCompetitionSettings(db), ...input.competition };
    db.run(
      `INSERT INTO season_competition_settings (season_id, swing_difficulty, swing_input, putt_previews, distance_control_meter, scout_camera, pro_vision_wind_elevation, green_grids_lie_grid, consumable_golf_balls)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [seasonId, c.swingDifficulty, c.swingInput, c.puttPreviews, c.distanceControlMeter, c.scoutCamera, c.proVisionWindElevation, c.greenGridsLieGrid, c.consumableGolfBalls]
    );

    writeAudit(db, { action: 'season.create', relatedTable: 'seasons', relatedRecordId: seasonId, newValue: { name: input.name.trim(), totalWeeks: input.totalWeeks, majorWeeks: input.majorWeeks, players: ids.length } });
    return seasonId;
  });
}

const LOCKED: readonly SeasonStatus[] = ['Active', 'Completed', 'Archived'];

/**
 * Competition settings are free to edit until the season begins. Afterwards a change
 * needs explicit administrator confirmation and a reason, and records old and new values.
 */
export function updateCompetitionSettings(
  db: Db, seasonId: number, changes: Partial<CompetitionSettings>, opts: { confirmed?: boolean; reason?: string } = {}
): void {
  db.transaction(() => {
    const season = db.get<{ season_status: SeasonStatus }>('SELECT season_status FROM seasons WHERE season_id = ?', [seasonId]);
    if (!season) throw new ValidationError('Season not found.');
    const locked = LOCKED.includes(season.season_status);
    if (locked && !opts.confirmed) throw new ValidationError('Competition settings are locked because the season has started. Administrator confirmation is required to change them.');
    if (locked && !opts.reason?.trim()) throw new ValidationError('A reason is required to change locked competition settings.');

    const before = db.get<Record<string, unknown>>('SELECT * FROM season_competition_settings WHERE season_id = ?', [seasonId]);
    const cols: Record<keyof CompetitionSettings, string> = {
      swingDifficulty: 'swing_difficulty', swingInput: 'swing_input', puttPreviews: 'putt_previews', distanceControlMeter: 'distance_control_meter',
      scoutCamera: 'scout_camera', proVisionWindElevation: 'pro_vision_wind_elevation', greenGridsLieGrid: 'green_grids_lie_grid', consumableGolfBalls: 'consumable_golf_balls'
    };
    for (const [k, v] of Object.entries(changes) as Array<[keyof CompetitionSettings, string | number]>) {
      db.run(`UPDATE season_competition_settings SET ${cols[k]} = ? WHERE season_id = ?`, [v, seasonId]);
    }
    const after = db.get<Record<string, unknown>>('SELECT * FROM season_competition_settings WHERE season_id = ?', [seasonId]);
    writeAudit(db, { action: 'season.competition_settings.update', relatedTable: 'season_competition_settings', relatedRecordId: seasonId, previousValue: before, newValue: after, reason: opts.reason, adminConfirmed: !!opts.confirmed });
  });
}

export interface SeasonSummary {
  seasonId: number;
  name: string;
  startDate: string;
  totalWeeks: number;
  regularSeasonWeeks: number;
  championshipWeek: number;
  status: SeasonStatus;
  participants: number;
}

export function listSeasons(db: Db): SeasonSummary[] {
  return db.all<{ season_id: number; season_name: string; start_date: string; total_weeks: number; regular_season_weeks: number; championship_week: number; season_status: SeasonStatus; n: number }>(
    `SELECT s.*, (SELECT COUNT(*) FROM season_players sp WHERE sp.season_id = s.season_id) AS n FROM seasons s ORDER BY s.start_date DESC, s.season_id DESC`
  ).map((r) => ({ seasonId: r.season_id, name: r.season_name, startDate: r.start_date, totalWeeks: r.total_weeks, regularSeasonWeeks: r.regular_season_weeks, championshipWeek: r.championship_week, status: r.season_status, participants: r.n }));
}

/** Withdraws a player from a season while keeping every historical result and payment. */
export function withdrawPlayerFromSeason(db: Db, seasonId: number, playerId: number, date: string, reason?: string): void {
  db.transaction(() => {
    const r = db.run("UPDATE season_players SET participation_status = 'Withdrawn', withdrawal_date = ? WHERE season_id = ? AND player_id = ?", [date, seasonId, playerId]);
    if (r.changes === 0) throw new ValidationError('That player is not entered in this season.');
    writeAudit(db, { action: 'season.player.withdraw', relatedTable: 'season_players', relatedRecordId: `${seasonId}:${playerId}`, reason });
  });
}

/** Adds a player mid-season. Unique (season, player) is enforced by the database. */
export function addPlayerToSeason(db: Db, seasonId: number, playerId: number): void {
  db.transaction(() => {
    const p = db.get<{ player_status: string }>('SELECT player_status FROM players WHERE player_id = ?', [playerId]);
    if (!p) throw new ValidationError('Player not found.');
    if (p.player_status !== 'Active') throw new ValidationError('Only Active players can be entered into a season.');
    if (db.get('SELECT 1 FROM season_players WHERE season_id = ? AND player_id = ?', [seasonId, playerId])) throw new ValidationError('That player is already entered in this season.');
    db.run('INSERT INTO season_players (season_id, player_id) VALUES (?, ?)', [seasonId, playerId]);
    writeAudit(db, { action: 'season.player.add', relatedTable: 'season_players', relatedRecordId: `${seasonId}:${playerId}` });
  });
}
