import test from 'node:test';
import assert from 'node:assert/strict';
import { rankByLowestScore, type RankInput } from '../src/core/ranking';
import { allocatePoints, pointsForPosition, validatePointsSystem } from '../src/core/points';
import type { ResultStatus } from '../src/shared/types';
import { MAJOR_POINTS, STANDARD_POINTS } from './helpers/defaults';

const done = (playerId: number, score: number, playoffOrder?: number): RankInput => ({ playerId, status: 'Completed', score, playoffOrder });

test('shared-rank scoring: two tie for 2nd, next player is 4th (spec example)', () => {
  const ranked = rankByLowestScore([done(1, -10), done(2, -8), done(3, -8), done(4, -5)]);
  assert.deepEqual(ranked.map((r) => r.position), [1, 2, 2, 4]);
  assert.deepEqual(ranked.map((r) => r.label), ['1', 'T2', 'T2', '4']);
  const statuses = new Map<number, ResultStatus>(ranked.map((r) => [r.playerId, 'Completed']));
  const pts = allocatePoints(ranked, statuses, STANDARD_POINTS);
  assert.deepEqual([1, 2, 3, 4].map((id) => pts.get(id)), [500, 320, 320, 150]);
});

test('DNP, DNF, Withdrawn and Disqualified get no position and zero points', () => {
  const entries: RankInput[] = [done(1, 70), { playerId: 2, status: 'DNF', score: 75 }, { playerId: 3, status: 'DNP', score: null }, { playerId: 4, status: 'Withdrawn', score: 71 }, { playerId: 5, status: 'Disqualified', score: 60 }, done(6, 72)];
  const ranked = rankByLowestScore(entries);
  const byId = new Map(ranked.map((r) => [r.playerId, r]));
  assert.equal(byId.get(1)!.position, 1);
  assert.equal(byId.get(6)!.position, 2);
  for (const id of [2, 3, 4, 5]) assert.equal(byId.get(id)!.position, null);
  const statuses = new Map<number, ResultStatus>(entries.map((e) => [e.playerId, e.status]));
  const pts = allocatePoints(ranked, statuses, STANDARD_POINTS);
  for (const id of [2, 3, 4, 5]) assert.equal(pts.get(id), 0);
});

test('admin-entered playoff order separates a tie; it is never invented', () => {
  const sep = rankByLowestScore([done(1, -5, 2), done(2, -5, 1), done(3, -2)]);
  assert.deepEqual(sep.map((r) => r.position), [2, 1, 3]);
  const none = rankByLowestScore([done(1, -5), done(2, -5)]);
  assert.deepEqual(none.map((r) => r.position), [1, 1]);
});

test('default Standard and Major points tables match the spec, including 16th onwards', () => {
  const std = [500, 320, 210, 150, 115, 90, 75, 60, 50, 40, 30, 25, 20, 15, 10, 5];
  const maj = [750, 480, 315, 225, 175, 135, 110, 90, 75, 60, 45, 35, 30, 20, 15, 10];
  std.forEach((p, i) => assert.equal(pointsForPosition(STANDARD_POINTS, i + 1), p));
  maj.forEach((p, i) => assert.equal(pointsForPosition(MAJOR_POINTS, i + 1), p));
  for (const pos of [16, 17, 50, 500]) {
    assert.equal(pointsForPosition(STANDARD_POINTS, pos), 5);
    assert.equal(pointsForPosition(MAJOR_POINTS, pos), 10);
  }
});

test('points tables are configurable: custom tiers, default value, validation', () => {
  const custom = { defaultPoints: 1, tiers: [{ positionStart: 1, positionEnd: 1, points: 100 }, { positionStart: 2, positionEnd: 3, points: 60 }] };
  assert.equal(pointsForPosition(custom, 3), 60);
  assert.equal(pointsForPosition(custom, 4), 1);
  assert.deepEqual(validatePointsSystem(custom), []);
  assert.ok(validatePointsSystem({ defaultPoints: 0, tiers: [{ positionStart: 1, positionEnd: 3, points: 1 }, { positionStart: 3, positionEnd: 4, points: 1 }] }).length);
  assert.ok(validatePointsSystem({ defaultPoints: 0, tiers: [{ positionStart: 1, positionEnd: null, points: 1 }, { positionStart: 5, positionEnd: null, points: 1 }] }).length);
  assert.ok(validatePointsSystem({ defaultPoints: 0, tiers: [{ positionStart: 1, positionEnd: 1, points: -5 }] }).length);
});

test('ranking scales to 500 players', () => {
  const entries = Array.from({ length: 500 }, (_, i) => done(i + 1, i % 50));
  const ranked = rankByLowestScore(entries);
  assert.equal(ranked.filter((r) => r.position === 1).length, 10);
  assert.equal(Math.max(...ranked.map((r) => r.position!)), 491);
});
