import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDropWeek, type EventResult } from '../src/core/dropWeek';
import { computeStandings, type PlayerEventRecord } from '../src/core/standings';

const ev = (week: number, points: number, category: EventResult['category'] = 'Standard Tournament'): EventResult => ({ tournamentId: week, weekNumber: week, name: `Week ${week}`, category, points });
const CFG = { enabled: true, numberToDrop: 1 };

test('spec example: 1,935 before, drop Week 5 (5 pts), 1,930 after', () => {
  const r = applyDropWeek([ev(1, 500), ev(2, 320), ev(3, 210), ev(4, 750, 'Realm Major'), ev(5, 5), ev(6, 150)], CFG);
  assert.equal(r.pointsBeforeDrop, 1935);
  assert.equal(r.droppedPoints, 5);
  assert.equal(r.adjustedPoints, 1930);
  assert.deepEqual(r.droppedEvents.map((d) => d.weekNumber), [5]);
});

test('equal lowest results: the earliest week is dropped', () => {
  const r = applyDropWeek([ev(1, 500), ev(2, 5), ev(3, 5), ev(4, 320)], CFG);
  assert.deepEqual(r.droppedEvents.map((d) => d.weekNumber), [2]);
});

test('multiple drops when configured; disabled drops nothing', () => {
  const results = [ev(1, 500), ev(2, 5), ev(3, 10), ev(4, 320)];
  const two = applyDropWeek(results, { enabled: true, numberToDrop: 2 });
  assert.deepEqual(two.droppedEvents.map((d) => d.weekNumber), [2, 3]);
  assert.equal(two.adjustedPoints, 820);
  const off = applyDropWeek(results, { enabled: false, numberToDrop: 2 });
  assert.equal(off.droppedPoints, 0);
  assert.equal(off.adjustedPoints, off.pointsBeforeDrop);
});

test('Tour Championship results are never eligible or counted', () => {
  const r = applyDropWeek([ev(1, 500), ev(2, 320), ev(12, 0, 'Tour Championship')], CFG);
  assert.equal(r.eventsCounted, 2);
  assert.deepEqual(r.droppedEvents.map((d) => d.weekNumber), [2]);
});

test('unplayed events are absent, not zero: a player with one result keeps it', () => {
  const r = applyDropWeek([ev(1, 500)], CFG);
  assert.equal(r.droppedPoints, 0);
  assert.equal(r.adjustedPoints, 500);
  const empty = applyDropWeek([], CFG);
  assert.equal(empty.adjustedPoints, 0);
});

test('a finalised DNP (explicit 0) is droppable', () => {
  const r = applyDropWeek([ev(1, 500), ev(2, 0), ev(3, 320)], CFG);
  assert.deepEqual(r.droppedEvents.map((d) => d.weekNumber), [2]);
});

const rec = (playerId: number, week: number, points: number, position: number | null, category: PlayerEventRecord['category'] = 'Standard Tournament'): PlayerEventRecord =>
  ({ playerId, ...ev(week, points, category), position });

test('standings: sorted by adjusted points, shared positions, stats', () => {
  const rows = computeStandings([1, 2, 3, 4], [
    rec(1, 1, 500, 1), rec(1, 2, 320, 2), rec(1, 3, 5, 16),
    rec(2, 1, 320, 2), rec(2, 2, 500, 1), rec(2, 3, 5, 16),
    rec(3, 1, 210, 3), rec(3, 2, 210, 3), rec(3, 3, 750, 1, 'Realm Major')
  ], CFG);
  const byId = new Map(rows.map((r) => [r.playerId, r]));
  assert.equal(byId.get(1)!.adjustedPoints, 820);
  assert.equal(byId.get(2)!.adjustedPoints, 820);
  assert.equal(byId.get(3)!.adjustedPoints, 960);
  assert.equal(rows[0]!.playerId, 3);
  assert.equal(byId.get(3)!.position, 1);
  assert.equal(byId.get(1)!.position, 2);
  assert.equal(byId.get(2)!.position, 2);
  assert.equal(byId.get(4)!.position, 4);
  assert.equal(byId.get(3)!.majorWins, 1);
  assert.equal(byId.get(4)!.adjustedPoints, 0);
  assert.equal(byId.get(4)!.averageFinish, null);
});

test('championship records passed into standings are ignored: the table cannot move', () => {
  const base = [rec(1, 1, 500, 1), rec(1, 2, 320, 2), rec(2, 1, 320, 2), rec(2, 2, 500, 1)];
  const before = computeStandings([1, 2], base, CFG);
  const after = computeStandings([1, 2], [...base, rec(1, 12, 9999, 1, 'Tour Championship'), rec(2, 12, 0, 20, 'Tour Championship')], CFG);
  assert.deepEqual(after, before);
});

test('standings scale to 500 players', () => {
  const ids = Array.from({ length: 500 }, (_, i) => i + 1);
  const records = ids.flatMap((id) => [rec(id, 1, id, id), rec(id, 2, id * 2, id)]);
  const t0 = Date.now();
  const rows = computeStandings(ids, records, CFG);
  assert.equal(rows.length, 500);
  assert.equal(rows[0]!.playerId, 500);
  assert.ok(Date.now() - t0 < 500);
});
