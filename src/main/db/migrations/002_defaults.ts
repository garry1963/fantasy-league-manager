import type { Db } from '../types';

// Spec defaults. After this migration they live in the database and are read from
// there; the competition logic never contains these numbers.
const STANDARD = [500, 320, 210, 150, 115, 90, 75, 60, 50, 40, 30, 25, 20, 15, 10];
const MAJOR = [750, 480, 315, 225, 175, 135, 110, 90, 75, 60, 45, 35, 30, 20, 15];

function seedPoints(db: Db, name: string, category: string, top15: number[], onwards: number): void {
  const id = db.run('INSERT INTO points_systems (system_name, tournament_category, is_active, default_points) VALUES (?, ?, 1, 0)', [name, category]).lastInsertRowid;
  top15.forEach((points, i) =>
    db.run('INSERT INTO points_tiers (points_system_id, finishing_position_start, finishing_position_end, points_value) VALUES (?, ?, ?, ?)', [id, i + 1, i + 1, points]));
  db.run('INSERT INTO points_tiers (points_system_id, finishing_position_start, finishing_position_end, points_value) VALUES (?, 16, NULL, ?)', [id, onwards]);
}

export function up(db: Db): void {
  seedPoints(db, 'Standard Tournament (default)', 'Standard Tournament', STANDARD, 5);
  seedPoints(db, 'Realm Major (default)', 'Realm Major', MAJOR, 10);
  // Special Events have no default points system: they award none until one is assigned.
  // The Tour Championship never has one: it awards no regular-season points.

  const bonus = db.run.bind(db);
  const tiers: Array<[number, number | null, number]> = [[1, 1, -10], [2, 2, -8], [3, 3, -7], [4, 4, -6], [5, 5, -5], [6, 10, -3], [11, 15, -1]];
  for (const [s, e, b] of tiers) bonus('INSERT INTO default_championship_bonuses (finishing_position_start, finishing_position_end, starting_bonus) VALUES (?, ?, ?)', [s, e, b]);

  const scheme = db.run("INSERT INTO payout_schemes (scheme_name, is_default) VALUES ('Standard 70/20/10', 1)").lastInsertRowid;
  [[1, 7000], [2, 2000], [3, 1000]].forEach(([pos, bp]) =>
    db.run('INSERT INTO payout_scheme_places (payout_scheme_id, position, basis_points) VALUES (?, ?, ?)', [scheme, pos!, bp!]));

  const settings: Record<string, string> = {
    society_name: '2K25 Adventure & Fantasy Course Tour',
    default_fee_standard: '500',
    default_fee_major: '1000',
    default_fee_championship: '0',
    default_fee_special: '0',
    default_rounds_standard: '2',
    default_rounds_major: '3',
    default_rounds_special: '2',
    default_rounds_championship: '4',
    default_weekly_start_day: '1',
    default_weekly_close_day: '0',
    default_drop_enabled: '1',
    default_drop_count: '1',
    default_championship_default_bonus: '0',
    default_championship_venue: 'Fableands',
    comp_swing_difficulty: 'Master or Pro',
    comp_swing_input: 'Swing Stick',
    comp_putt_previews: '0',
    comp_distance_control_meter: 'Off',
    comp_scout_camera: 'Limited (1-2 per hole) or On',
    comp_pro_vision_wind_elevation: 'Off',
    comp_green_grids_lie_grid: 'On',
    comp_consumable_golf_balls: 'Off',
    date_format: 'DD/MM/YYYY'
  };
  for (const [k, v] of Object.entries(settings)) db.run('INSERT INTO app_settings (setting_name, setting_value) VALUES (?, ?)', [k, v]);
}
