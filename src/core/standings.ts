import { applyDropWeek, type DropConfig, type DroppedEvent, type EventResult } from './dropWeek';
import { isRegularSeasonCategory } from './categories';

export interface PlayerEventRecord extends EventResult {
  playerId: number;
  /** Finishing position in that event; null for DNP/DNF/Withdrawn/Disqualified. */
  position: number | null;
}

export interface StandingRow {
  position: number;
  playerId: number;
  pointsBeforeDrop: number;
  droppedEvents: DroppedEvent[];
  droppedPoints: number;
  adjustedPoints: number;
  eventsCompleted: number;
  standardWins: number;
  majorWins: number;
  top3: number;
  top5: number;
  averageFinish: number | null;
}

/**
 * Regular-season standings. Tour Championship records are ignored even if they are
 * passed in, so the championship can never move the regular-season table.
 *
 * Positions are shared on equal adjusted points (1, 2, 2, 4). Rows are ordered by
 * adjusted points, then total wins, then player id so the order is deterministic.
 */
export function computeStandings(
  playerIds: readonly number[],
  records: readonly PlayerEventRecord[],
  drop: DropConfig
): StandingRow[] {
  const byPlayer = new Map<number, PlayerEventRecord[]>();
  for (const id of playerIds) byPlayer.set(id, []);
  for (const r of records) {
    if (!isRegularSeasonCategory(r.category)) continue;
    byPlayer.get(r.playerId)?.push(r);
  }
  return buildRows(byPlayer, drop);
}

function buildRows(byPlayer: Map<number, PlayerEventRecord[]>, drop: DropConfig): StandingRow[] {
  const rows = [...byPlayer.entries()].map(([playerId, list]) => {
    const outcome = applyDropWeek(list, drop);
    const finishes = list.map((r) => r.position).filter((p): p is number => p !== null);
    return {
      playerId,
      pointsBeforeDrop: outcome.pointsBeforeDrop,
      droppedEvents: outcome.droppedEvents,
      droppedPoints: outcome.droppedPoints,
      adjustedPoints: outcome.adjustedPoints,
      eventsCompleted: finishes.length,
      standardWins: list.filter((r) => r.position === 1 && r.category !== 'Realm Major').length,
      majorWins: list.filter((r) => r.position === 1 && r.category === 'Realm Major').length,
      top3: finishes.filter((p) => p <= 3).length,
      top5: finishes.filter((p) => p <= 5).length,
      averageFinish: finishes.length ? finishes.reduce((a, b) => a + b, 0) / finishes.length : null
    };
  });

  rows.sort(
    (a, b) =>
      b.adjustedPoints - a.adjustedPoints ||
      b.standardWins + b.majorWins - (a.standardWins + a.majorWins) ||
      a.playerId - b.playerId
  );

  let lastPoints: number | null = null;
  let lastPosition = 0;
  return rows.map((r, i) => {
    const position = r.adjustedPoints === lastPoints ? lastPosition : i + 1;
    lastPoints = r.adjustedPoints;
    lastPosition = position;
    return { position, ...r };
  });
}
