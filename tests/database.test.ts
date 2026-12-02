import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runMigrations } from '../src/main/db/migrate';
import { MIGRATIONS } from '../src/main/db/migrations';
import { NodeSqliteDb } from './helpers/nodeSqliteAdapter';
import { freshDb } from './helpers/db';
import { loadActivePointsSystem, loadSeasonBonusConfig } from '../src/main/repositories/points';
import { createPlayer, listPlayers } from '../src/main/repositories/players';
import { createSeason } from '../src/main/repositories/seasons';
import { pointsForPosition } from '../src/core/points';
import { startingBonusForPosition } from '../src/core/championship';
import { MAJOR_POINTS, STANDARD_POINTS, DEFAULT_BONUSES } from './helpers/defaults';

const throwsSql = (fn: () => unknown, pattern: RegExp) => assert.throws(fn, pattern);

test('migrations apply once, are recorded, and are idempotent', () => {
  const db = NodeSqliteDb.open();
  const first = runMigrations(db);
  assert.deepEqual(first.applied, [1, 2]);
  const again = runMigrations(db);
  assert.deepEqual(again.applied, []);
  assert.equal(again.currentVersion, MIGRATIONS.length);
  assert.equal(db.all('SELECT * FROM database_migrations').length, 2);
});

test('a database from a newer app version is refused, not corrupted', () => {
  const db = NodeSqliteDb.open();
  runMigrations(db);
  db.run("INSERT INTO database_migrations (version, description) VALUES (99, 'from the future')");
  assert.throws(() => runMigrations(db), /newer than this application supports/);
});

test('a failing migration rolls back completely', () => {
  const db = NodeSqliteDb.open();
  const bad = [{ version: 1, description: 'bad', up: (d: typeof db) => { d.exec('CREATE TABLE a (x INTEGER)'); throw new Error('boom'); } }];
  assert.throws(() => runMigrations(db, bad), /boom/);
  assert.equal(db.get("SELECT name FROM sqlite_master WHERE name = 'a'"), undefined);
  assert.equal(db.all('SELECT * FROM database_migrations').length, 0);
});

test('seeded points tables and bonuses in the database match the spec exactly', () => {
  const db = freshDb();
  const std = loadActivePointsSystem(db, 'Standard Tournament')!;
  const maj = loadActivePointsSystem(db, 'Realm Major')!;
  for (let pos = 1; pos <= 60; pos++) {
    assert.equal(pointsForPosition(std, pos), pointsForPosition(STANDARD_POINTS, pos), `standard ${pos}`);
    assert.equal(pointsForPosition(maj, pos), pointsForPosition(MAJOR_POINTS, pos), `major ${pos}`);
  }
  assert.equal(loadActivePointsSystem(db, 'Tour Championship'), null, 'championship has no points system');
  const p = createPlayer(db, { playerName: 'A' });
  const sid = createSeason(db, { name: 'S', startDate: '2026-01-05', totalWeeks: 12, majorWeeks: [4, 8], participantIds: [p.playerId] });
  const cfg = loadSeasonBonusConfig(db, sid);
  for (let pos = 1; pos <= 40; pos++) assert.equal(startingBonusForPosition(cfg, pos), startingBonusForPosition(DEFAULT_BONUSES, pos), `bonus ${pos}`);
  const places = db.all<{ position: number; basis_points: number }>('SELECT position, basis_points FROM payout_scheme_places ORDER BY position');
  assert.deepEqual(places.map((x) => x.basis_points), [7000, 2000, 1000]);
  const fees = db.all<{ tournament_category: string; entry_fee: number }>('SELECT DISTINCT tournament_category, entry_fee FROM tournaments ORDER BY 1');
  assert.deepEqual(Object.fromEntries(fees.map((f) => [f.tournament_category, f.entry_fee])), { 'Realm Major': 1000, 'Standard Tournament': 500, 'Tour Championship': 0 });
});

test('foreign keys are enforced', () => {
  const db = freshDb();
  throwsSql(() => db.run('INSERT INTO season_players (season_id, player_id) VALUES (999, 999)'), /FOREIGN KEY/i);
});

test('seasons of 8, 10, 12, 16, 20 and custom (13) weeks build correct schedules', () => {
  const db = freshDb();
  for (const total of [8, 10, 12, 16, 20, 13]) {
    const sid = createSeason(db, { name: `Season ${total}`, startDate: '2026-01-05', totalWeeks: total, majorWeeks: total === 13 ? [3, 6, 9] : [], participantIds: [] });
    const t = db.all<{ week_number: number; tournament_category: string; round_count: number; hole_count: number }>('SELECT * FROM tournaments WHERE season_id = ? ORDER BY week_number', [sid]);
    assert.equal(t.length, total);
    assert.equal(t[total - 1]!.tournament_category, 'Tour Championship');
    assert.equal(t[total - 1]!.round_count, 4);
    assert.equal(t[total - 1]!.hole_count, 72);
    assert.equal(t.filter((x) => x.tournament_category !== 'Tour Championship').length, total - 1);
    const rounds = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM tournament_rounds r JOIN tournaments t USING (tournament_id) WHERE t.season_id = ?', [sid])!.n;
    assert.equal(rounds, t.reduce((a, x) => a + x.round_count, 0));
  }
  const majors = db.get<{ n: number }>("SELECT COUNT(*) AS n FROM tournaments WHERE tournament_category = 'Realm Major' AND season_id = (SELECT season_id FROM seasons WHERE season_name = 'Season 13')")!.n;
  assert.equal(majors, 3);
  const major = db.get<{ round_count: number; hole_count: number }>("SELECT round_count, hole_count FROM tournaments WHERE tournament_category = 'Realm Major' LIMIT 1")!;
  assert.deepEqual([major.round_count, major.hole_count], [3, 54]);
});

test('season creation is all-or-nothing', () => {
  const db = freshDb();
  const p = createPlayer(db, { playerName: 'Real' });
  assert.throws(() => createSeason(db, { name: 'Broken', startDate: '2026-01-05', totalWeeks: 8, majorWeeks: [], participantIds: [p.playerId, 9999] }), /does not exist/);
  assert.equal(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM seasons')!.n, 0);
  assert.equal(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM tournaments')!.n, 0);
});

test('invalid seasons are rejected with clear messages', () => {
  const db = freshDb();
  assert.throws(() => createSeason(db, { name: 'X', startDate: '2026-01-05', totalWeeks: 1, majorWeeks: [], participantIds: [] }), /at least 2 weeks/);
  assert.throws(() => createSeason(db, { name: 'X', startDate: '2026-01-05', totalWeeks: 12, majorWeeks: [12], participantIds: [] }), /Tour Championship week/);
  assert.throws(() => createSeason(db, { name: '', startDate: 'nope', totalWeeks: 12, majorWeeks: [], participantIds: [] }), /name is required/);
  createSeason(db, { name: 'Dup', startDate: '2026-01-05', totalWeeks: 3, majorWeeks: [], participantIds: [] });
  assert.throws(() => createSeason(db, { name: 'dup', startDate: '2026-01-05', totalWeeks: 3, majorWeeks: [], participantIds: [] }), /already exists/);
});

test('the database itself blocks a Major in the championship week and a misplaced Tour Championship', () => {
  const db = freshDb();
  const sid = createSeason(db, { name: 'G', startDate: '2026-01-05', totalWeeks: 6, majorWeeks: [], participantIds: [] });
  const ins = (week: number, cat: string) => db.run(
    "INSERT INTO tournaments (season_id, week_number, tournament_name, tournament_category, start_date, closing_date, round_count, hole_count) VALUES (?, ?, 'X', ?, '2026-03-01', '2026-03-07', 2, 36)", [sid, week, cat]);
  db.run('DELETE FROM tournaments WHERE season_id = ? AND week_number IN (3, 6)', [sid]);
  throwsSql(() => ins(6, 'Realm Major'), /Only the Tour Championship may occupy the final season week/);
  throwsSql(() => ins(3, 'Tour Championship'), /must be scheduled in the final season week/);
  throwsSql(() => ins(7, 'Standard Tournament'), /outside the season length/);
  ins(3, 'Realm Major');
  throwsSql(() => db.run("UPDATE tournaments SET week_number = 6 WHERE season_id = ? AND week_number = 3", [sid]), /final season week/);
});

test('duplicate weeks, duplicate participants and duplicate players are prevented', () => {
  const db = freshDb();
  const a = createPlayer(db, { playerName: 'Alice' });
  assert.throws(() => createPlayer(db, { playerName: 'Other', displayName: 'alice' }), /already registered/);
  const sid = createSeason(db, { name: 'D', startDate: '2026-01-05', totalWeeks: 4, majorWeeks: [], participantIds: [a.playerId] });
  throwsSql(() => db.run('INSERT INTO season_players (season_id, player_id) VALUES (?, ?)', [sid, a.playerId]), /UNIQUE/i);
  throwsSql(() => db.run("INSERT INTO tournaments (season_id, week_number, tournament_name, tournament_category, start_date, closing_date, round_count, hole_count) VALUES (?, 1, 'Dup', 'Standard Tournament', '2026-01-05', '2026-01-11', 2, 36)", [sid]), /UNIQUE/i);
});

function setupResults() {
  const db = freshDb();
  const ids = [1, 2, 3].map((i) => createPlayer(db, { playerName: `P${i}` }).playerId);
  const sid = createSeason(db, { name: 'R', startDate: '2026-01-05', totalWeeks: 5, majorWeeks: [2], participantIds: ids });
  const tid = (week: number) => db.get<{ tournament_id: number }>('SELECT tournament_id FROM tournaments WHERE season_id = ? AND week_number = ?', [sid, week])!.tournament_id;
  return { db, ids, sid, tid };
}

test('database rejects invalid scores, mismatched rounds and positions for non-completers', () => {
  const { db, ids, tid } = setupResults();
  const t1 = tid(1), t2 = tid(2);
  const round = (t: number, n: number) => db.get<{ round_id: number }>('SELECT round_id FROM tournament_rounds WHERE tournament_id = ? AND round_number = ?', [t, n])!.round_id;
  const hole = (t: number, r: number, h: number, par: number, strokes: number, rel: number) =>
    db.run('INSERT INTO hole_scores (tournament_id, round_id, player_id, hole_number, hole_par, strokes, score_relative_to_par) VALUES (?, ?, ?, ?, ?, ?, ?)', [t, r, ids[0]!, h, par, strokes, rel]);
  hole(t1, round(t1, 1), 1, 4, 5, 1);
  throwsSql(() => hole(t1, round(t1, 1), 1, 4, 3, -1), /UNIQUE/i);
  throwsSql(() => hole(t1, round(t1, 1), 19, 4, 4, 0), /CHECK/i);
  throwsSql(() => hole(t1, round(t1, 1), 2, 4, -1, -5), /CHECK/i);
  throwsSql(() => hole(t1, round(t1, 1), 2, 4, 4, 3), /CHECK/i);
  throwsSql(() => hole(t2, round(t1, 1), 3, 4, 4, 0), /FOREIGN KEY/i); // round belongs to a different tournament
  throwsSql(() => db.run("INSERT INTO tournament_player_results (tournament_id, player_id, result_status, finishing_position) VALUES (?, ?, 'DNF', 3)", [t1, ids[0]!]), /CHECK/i);
});

test('Tour Championship results can never carry regular-season points (DB-enforced)', () => {
  const { db, ids, sid, tid } = setupResults();
  const champ = tid(5);
  db.run("INSERT INTO tournament_player_results (tournament_id, player_id, finishing_position, points_awarded) VALUES (?, ?, 1, 0)", [champ, ids[0]!]);
  throwsSql(() => db.run("INSERT INTO tournament_player_results (tournament_id, player_id, finishing_position, points_awarded) VALUES (?, ?, 2, 500)", [champ, ids[1]!]), /cannot award regular-season points/);
  throwsSql(() => db.run('UPDATE tournament_player_results SET points_awarded = 10 WHERE tournament_id = ?', [champ]), /cannot award regular-season points/);
  assert.ok(sid > 0);
});

function finalise(db: NodeSqliteDb, tournamentId: number, rows: Array<[number, number | null, number]>) {
  for (const [player, pos, pts] of rows) {
    db.run("INSERT INTO tournament_player_results (tournament_id, player_id, result_status, finishing_position, points_awarded, is_finalised) VALUES (?, ?, ?, ?, ?, 1)", [tournamentId, player, pos === null ? 'DNP' : 'Completed', pos, pts]);
  }
  db.run("UPDATE tournaments SET tournament_status = 'Finalised' WHERE tournament_id = ?", [tournamentId]);
}

import { calculateRegularSeasonStandings } from '../src/main/repositories/standings';

test('standings are computed from finalised results; unplayed events are not zeros; the championship cannot move them', () => {
  const { db, ids, sid, tid } = setupResults();
  const [a, b, c] = ids as [number, number, number];
  finalise(db, tid(1), [[a, 1, 500], [b, 2, 320], [c, 3, 210]]);
  finalise(db, tid(2), [[a, 3, 315], [b, 1, 750], [c, 2, 480]]); // Major
  const mid = calculateRegularSeasonStandings(db, sid);
  assert.equal(mid.isFinal, false);
  assert.equal(mid.finalisedEvents, 2);
  const m = new Map(mid.rows.map((r) => [r.playerId, r]));
  assert.equal(m.get(b)!.pointsBeforeDrop, 1070);
  assert.equal(m.get(b)!.droppedPoints, 320); // two results, drop 1 → keeps best
  assert.equal(m.get(b)!.adjustedPoints, 750);
  assert.equal(mid.rows[0]!.playerId, b);

  finalise(db, tid(3), [[a, 1, 500], [b, 16, 5], [c, null, 0]]);
  finalise(db, tid(4), [[a, 2, 320], [b, 2, 320], [c, 1, 500]]);
  const before = calculateRegularSeasonStandings(db, sid);
  assert.equal(before.isFinal, true);

  const champ = tid(5);
  db.run("INSERT INTO tournament_player_results (tournament_id, player_id, finishing_position, points_awarded, is_finalised) VALUES (?, ?, 1, 0, 1)", [champ, c]);
  db.run("UPDATE tournaments SET tournament_status = 'Finalised' WHERE tournament_id = ?", [champ]);
  const after = calculateRegularSeasonStandings(db, sid);
  assert.deepEqual(after.rows, before.rows, 'regular-season standings and champion unchanged by the Tour Championship');
  assert.equal(after.finalisedEvents, 4);
});

test('500 players: registration, pagination and search stay correct and fast', () => {
  const db = freshDb();
  const t0 = Date.now();
  db.transaction(() => { for (let i = 1; i <= 500; i++) createPlayer(db, { playerName: `Player ${String(i).padStart(3, '0')}` }); });
  assert.ok(Date.now() - t0 < 10_000);
  const p1 = listPlayers(db, { page: 1, pageSize: 50 });
  assert.equal(p1.total, 500);
  assert.equal(p1.rows.length, 50);
  assert.equal(listPlayers(db, { page: 10, pageSize: 50 }).rows.length, 50);
  assert.equal(listPlayers(db, { search: 'Player 250' }).total, 1);
  assert.equal(listPlayers(db, { search: '%' }).total, 0, 'LIKE wildcards are escaped');
  const sid = createSeason(db, { name: 'Big', startDate: '2026-01-05', totalWeeks: 12, majorWeeks: [4, 8], participantIds: p1.rows.map((r) => r.playerId) });
  assert.equal(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM season_players WHERE season_id = ?', [sid])!.n, 50);
});

import { addPlayerToSeason, updateCompetitionSettings, withdrawPlayerFromSeason } from '../src/main/repositories/seasons';
import { deletePlayer, createPlayer as cp } from '../src/main/repositories/players';
import { writeAudit } from '../src/main/repositories/audit';

test('players can join mid-season and withdraw without losing history; players with history cannot be deleted', () => {
  const { db, ids, sid, tid } = setupResults();
  const late = cp(db, { playerName: 'Late Joiner' });
  addPlayerToSeason(db, sid, late.playerId);
  assert.throws(() => addPlayerToSeason(db, sid, late.playerId), /already entered/);
  finalise(db, tid(1), [[ids[0]!, 1, 500], [late.playerId, 2, 320]]);
  withdrawPlayerFromSeason(db, sid, late.playerId, '2026-02-01', 'moved away');
  const st = calculateRegularSeasonStandings(db, sid);
  assert.equal(st.rows.find((r) => r.playerId === late.playerId)!.pointsBeforeDrop, 320, 'history preserved');
  assert.throws(() => deletePlayer(db, late.playerId), /cannot be deleted/);
  const spare = cp(db, { playerName: 'Never Played' });
  deletePlayer(db, spare.playerId);
});

test('competition settings: free before the season starts, locked + audited afterwards', () => {
  const { db, sid } = setupResults();
  updateCompetitionSettings(db, sid, { swingDifficulty: 'Pro' });
  db.run("UPDATE seasons SET season_status = 'Active' WHERE season_id = ?", [sid]);
  assert.throws(() => updateCompetitionSettings(db, sid, { puttPreviews: 2 }), /locked/);
  assert.throws(() => updateCompetitionSettings(db, sid, { puttPreviews: 2 }, { confirmed: true }), /reason is required/);
  updateCompetitionSettings(db, sid, { puttPreviews: 2 }, { confirmed: true, reason: 'League vote' });
  const entry = db.get<{ previous_value: string; new_value: string; reason: string; admin_confirmed: number }>(
    "SELECT * FROM audit_log WHERE action = 'season.competition_settings.update' ORDER BY audit_id DESC LIMIT 1")!;
  assert.equal(JSON.parse(entry.previous_value).putt_previews, 0);
  assert.equal(JSON.parse(entry.new_value).putt_previews, 2);
  assert.equal(entry.reason, 'League vote');
  assert.equal(entry.admin_confirmed, 1);
});

test('the audit log is append-only', () => {
  const db = freshDb();
  const id = writeAudit(db, { action: 'x' });
  throwsSql(() => db.run('UPDATE audit_log SET action = ? WHERE audit_id = ?', ['y', id]), /cannot be edited/);
  throwsSql(() => db.run('DELETE FROM audit_log WHERE audit_id = ?', [id]), /cannot be deleted/);
});

test('data persists across restart; backup is a consistent, openable snapshot', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tlm-'));
  try {
    const file = join(dir, 'league.db');
    let db = freshDb(file);
    const p = createPlayer(db, { playerName: 'Persistent' });
    const sid = createSeason(db, { name: 'Keep', startDate: '2026-01-05', totalWeeks: 8, majorWeeks: [3, 5], participantIds: [p.playerId] });
    const backup = join(dir, 'backup.db');
    db.backupTo(backup);
    db.close();

    db = NodeSqliteDb.open(file);
    assert.deepEqual(runMigrations(db).applied, [], 'no re-migration on restart');
    assert.equal(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM tournaments WHERE season_id = ?', [sid])!.n, 8);
    db.close();

    const snap = NodeSqliteDb.open(backup);
    assert.equal(snap.get<{ integrity_check: string }>('PRAGMA integrity_check')!.integrity_check, 'ok');
    assert.equal(snap.get<{ n: number }>('SELECT COUNT(*) AS n FROM players')!.n, 1);
    assert.equal(snap.get<{ n: number }>('SELECT COUNT(*) AS n FROM tournaments WHERE season_id = ?', [sid])!.n, 8);
    snap.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('foreign-key integrity check passes on a populated database', () => {
  const { db } = setupResults();
  assert.deepEqual(db.all('PRAGMA foreign_key_check'), []);
});

import { getDashboard } from '../src/main/repositories/dashboard';

test('dashboard: empty database shows no fake data', () => {
  const d = getDashboard(freshDb(), '2026-01-01');
  assert.deepEqual(d.totals, { players: 0, activePlayers: 0, seasons: 0 });
  assert.equal(d.season, null);
  assert.equal(d.nextEvent, null);
  assert.deepEqual(d.topFive, []);
  assert.equal(d.latestWinner, null);
  assert.deepEqual(d.finance, { collected: 0, outstanding: 0, refunded: 0 });
});

test('dashboard: reflects real season data (next event, leader, winner, championship, finance)', () => {
  const { db, ids, sid, tid } = setupResults();
  db.run("UPDATE seasons SET season_status = 'Active' WHERE season_id = ?", [sid]);
  finalise(db, tid(1), [[ids[0]!, 2, 320], [ids[1]!, 1, 500], [ids[2]!, 1, 500]]);
  db.run("INSERT INTO tournament_payments (tournament_id, player_id, entry_fee, payment_status) VALUES (?, ?, 500, 'Paid'), (?, ?, 500, 'Unpaid')", [tid(1), ids[0]!, tid(1), ids[1]!]);
  db.run("INSERT INTO announcements (title, message, category, status) VALUES ('Hello', 'Welcome', 'Season', 'Published'), ('Secret', 'Draft only', 'Season', 'Draft')");
  const d = getDashboard(db, '2026-01-06');
  assert.equal(d.season!.name, 'R');
  assert.equal(d.season!.participants, 3);
  assert.equal(d.season!.finalisedEvents, 1);
  assert.equal(d.nextEvent!.weekNumber, 2);
  assert.equal(d.topFive.length, 3);
  assert.deepEqual(d.latestWinner!.winners, ['P2', 'P3'], 'tied winners both listed');
  assert.equal(d.championship!.name, 'Tour Championship');
  assert.deepEqual(d.finance, { collected: 500, outstanding: 500, refunded: 0 });
  assert.deepEqual(d.announcements.map((a) => a.title), ['Hello'], 'drafts are not shown');
});
