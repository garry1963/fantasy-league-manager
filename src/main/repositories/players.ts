import { assertValid, ValidationError } from '../../shared/errors';
import { PLAYER_STATUSES, type PlayerStatus } from '../../shared/types';
import type { Db } from '../db/types';
import { writeAudit } from './audit';

export interface PlayerInput {
  playerName: string;
  displayName?: string;
  contactInformation?: string;
  notes?: string;
  status?: PlayerStatus;
}

export interface PlayerRow {
  playerId: number;
  playerName: string;
  displayName: string;
  contactInformation: string | null;
  registrationDate: string;
  status: PlayerStatus;
  notes: string | null;
}

interface Raw {
  player_id: number; player_name: string; display_name: string; contact_information: string | null;
  registration_date: string; player_status: PlayerStatus; notes: string | null;
}
const map = (r: Raw): PlayerRow => ({
  playerId: r.player_id, playerName: r.player_name, displayName: r.display_name, contactInformation: r.contact_information,
  registrationDate: r.registration_date, status: r.player_status, notes: r.notes
});

function validate(input: PlayerInput): string[] {
  const errors: string[] = [];
  if (!input.playerName?.trim()) errors.push('Player name is required.');
  if (input.status !== undefined && !PLAYER_STATUSES.includes(input.status)) errors.push('Invalid player status.');
  return errors;
}

function ensureUniqueDisplayName(db: Db, displayName: string, exceptId?: number): void {
  const clash = db.get<{ player_id: number }>(
    'SELECT player_id FROM players WHERE display_name = ? COLLATE NOCASE AND player_id <> ?', [displayName, exceptId ?? -1]
  );
  if (clash) throw new ValidationError(`A player with the display name "${displayName}" is already registered.`);
}

export function createPlayer(db: Db, input: PlayerInput): PlayerRow {
  assertValid(validate(input));
  const name = input.playerName.trim();
  const display = input.displayName?.trim() || name;
  return db.transaction(() => {
    ensureUniqueDisplayName(db, display);
    const id = db.run(
      'INSERT INTO players (player_name, display_name, contact_information, notes, player_status) VALUES (?, ?, ?, ?, ?)',
      [name, display, input.contactInformation?.trim() || null, input.notes?.trim() || null, input.status ?? 'Active']
    ).lastInsertRowid;
    writeAudit(db, { action: 'player.create', relatedTable: 'players', relatedRecordId: id, newValue: { name, display } });
    return getPlayer(db, id)!;
  });
}

export function updatePlayer(db: Db, playerId: number, input: PlayerInput): PlayerRow {
  assertValid(validate(input));
  return db.transaction(() => {
    const before = getPlayer(db, playerId);
    if (!before) throw new ValidationError('Player not found.');
    const name = input.playerName.trim();
    const display = input.displayName?.trim() || name;
    ensureUniqueDisplayName(db, display, playerId);
    db.run(
      'UPDATE players SET player_name = ?, display_name = ?, contact_information = ?, notes = ?, player_status = ? WHERE player_id = ?',
      [name, display, input.contactInformation?.trim() || null, input.notes?.trim() || null, input.status ?? before.status, playerId]
    );
    const after = getPlayer(db, playerId)!;
    writeAudit(db, { action: 'player.update', relatedTable: 'players', relatedRecordId: playerId, previousValue: before, newValue: after });
    return after;
  });
}

export function getPlayer(db: Db, playerId: number): PlayerRow | undefined {
  const r = db.get<Raw>('SELECT * FROM players WHERE player_id = ?', [playerId]);
  return r ? map(r) : undefined;
}

/** Players with any history are never deleted; set them Inactive instead. */
export function deletePlayer(db: Db, playerId: number): void {
  const used = db.get<{ n: number }>(
    `SELECT (SELECT COUNT(*) FROM season_players WHERE player_id = ?) + (SELECT COUNT(*) FROM tournament_player_results WHERE player_id = ?) AS n`,
    [playerId, playerId]
  );
  if ((used?.n ?? 0) > 0) throw new ValidationError('This player has season or tournament history and cannot be deleted. Mark them Inactive instead.');
  db.transaction(() => {
    const before = getPlayer(db, playerId);
    if (!before) throw new ValidationError('Player not found.');
    db.run('DELETE FROM players WHERE player_id = ?', [playerId]);
    writeAudit(db, { action: 'player.delete', relatedTable: 'players', relatedRecordId: playerId, previousValue: before });
  });
}

export interface PlayerQuery {
  search?: string;
  status?: PlayerStatus;
  page?: number;
  pageSize?: number;
}

export interface Page<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
}

export function listPlayers(db: Db, q: PlayerQuery = {}): Page<PlayerRow> {
  const pageSize = Math.min(Math.max(q.pageSize ?? 25, 1), 200);
  const page = Math.max(q.page ?? 1, 1);
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (q.search?.trim()) {
    where.push('(player_name LIKE ? ESCAPE \'\\\' OR display_name LIKE ? ESCAPE \'\\\')');
    const like = `%${q.search.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    params.push(like, like);
  }
  if (q.status) { where.push('player_status = ?'); params.push(q.status); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM players ${clause}`, params)?.n ?? 0;
  const rows = db.all<Raw>(
    `SELECT * FROM players ${clause} ORDER BY display_name COLLATE NOCASE LIMIT ? OFFSET ?`,
    [...params, pageSize, (page - 1) * pageSize]
  ).map(map);
  return { rows, total, page, pageSize };
}
