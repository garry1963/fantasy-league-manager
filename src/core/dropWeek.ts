import type { TournamentCategory } from '../shared/types';
import { isRegularSeasonCategory } from './categories';

/** One finalised event result for one player. Unplayed/future events must NOT be supplied. */
export interface EventResult {
  tournamentId: number;
  weekNumber: number;
  name: string;
  category: TournamentCategory;
  points: number;
}

export interface DropConfig {
  enabled: boolean;
  numberToDrop: number;
}

export interface DroppedEvent {
  tournamentId: number;
  weekNumber: number;
  name: string;
  points: number;
}

export interface DropOutcome {
  pointsBeforeDrop: number;
  droppedEvents: DroppedEvent[];
  droppedPoints: number;
  adjustedPoints: number;
  eventsCounted: number;
}

export function validateDropConfig(cfg: DropConfig): string[] {
  if (!Number.isInteger(cfg.numberToDrop) || cfg.numberToDrop < 0) return ['The number of dropped results must be a whole number of 0 or more.'];
  return [];
}

/**
 * Drop Week rules:
 *  - Only regular-season results are eligible; Tour Championship results are ignored.
 *  - The lowest-scoring results are dropped; equal lows drop the earliest week first.
 *  - Only `numberToDrop` results are dropped, and a player always keeps at least one
 *    result (a player with a single result has nothing dropped).
 *  - Events a player has no result for are simply absent: they are never treated as 0.
 *    (A DNP in a finalised event is an explicit result worth 0 and can be dropped.)
 */
export function applyDropWeek(results: readonly EventResult[], cfg: DropConfig): DropOutcome {
  const errors = validateDropConfig(cfg);
  if (errors.length) throw new Error(errors.join(' '));

  const eligible = results.filter((r) => isRegularSeasonCategory(r.category));
  const before = eligible.reduce((sum, r) => sum + r.points, 0);

  const dropCount = cfg.enabled ? Math.min(cfg.numberToDrop, Math.max(0, eligible.length - 1)) : 0;
  const dropped = [...eligible]
    .sort((a, b) => a.points - b.points || a.weekNumber - b.weekNumber || a.tournamentId - b.tournamentId)
    .slice(0, dropCount)
    .sort((a, b) => a.weekNumber - b.weekNumber)
    .map<DroppedEvent>((r) => ({ tournamentId: r.tournamentId, weekNumber: r.weekNumber, name: r.name, points: r.points }));

  const droppedPoints = dropped.reduce((sum, r) => sum + r.points, 0);
  return {
    pointsBeforeDrop: before,
    droppedEvents: dropped,
    droppedPoints,
    adjustedPoints: before - droppedPoints,
    eventsCounted: eligible.length
  };
}
