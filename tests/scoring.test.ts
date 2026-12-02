import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRelativeToPar, summariseRound, summariseTournament, validateHoleScore, type HoleScoreInput } from '../src/core/scoring';

const pars = [4, 5, 3, 4, 4, 3, 5, 4, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4]; // par 72
const round = (offset: number): HoleScoreInput[] => pars.map((par, i) => ({ holeNumber: i + 1, par, strokes: par + (i === 0 ? offset : 0) }));

test('round totals, front/back nine and relative to par', () => {
  const r = summariseRound(round(0));
  assert.equal(r.complete, true);
  assert.equal(r.parTotal, 72);
  assert.equal(r.totalStrokes, 72);
  assert.equal(r.front9Strokes + r.back9Strokes, 72);
  assert.equal(r.front9Strokes, 36);
  assert.equal(r.relativeToPar, 0);
  assert.equal(summariseRound(round(-2)).relativeToPar, -2);
});

test('partial rounds are not complete', () => {
  const r = summariseRound(round(0).slice(0, 17));
  assert.equal(r.complete, false);
  assert.equal(r.holesEntered, 17);
});

test('invalid hole scores are rejected, never silently fixed', () => {
  assert.ok(validateHoleScore({ holeNumber: 0, par: 4, strokes: 4 }).length);
  assert.ok(validateHoleScore({ holeNumber: 19, par: 4, strokes: 4 }).length);
  assert.ok(validateHoleScore({ holeNumber: 1, par: 4, strokes: -1 }).length);
  assert.ok(validateHoleScore({ holeNumber: 1, par: 4, strokes: 0 }).length);
  assert.ok(validateHoleScore({ holeNumber: 1, par: 4, strokes: 4.5 }).length);
  assert.throws(() => summariseRound([{ holeNumber: 1, par: 4, strokes: 4 }, { holeNumber: 1, par: 4, strokes: 5 }]));
});

test('36, 54 and 72-hole tournaments accumulate and report completeness', () => {
  for (const rounds of [2, 3, 4]) {
    const done = Array.from({ length: rounds }, (_, i) => summariseRound(round(i - 1)));
    const t = summariseTournament(done, rounds);
    assert.equal(t.complete, true);
    assert.equal(t.parTotal, 72 * rounds);
    assert.equal(t.relativeToPar, done.reduce((a, r) => a + r.relativeToPar, 0));
    assert.equal(t.cumulativeRelativeToPar.length, rounds);
  }
  assert.equal(summariseTournament([summariseRound(round(0))], 2).complete, false);
});

test('golf notation', () => {
  assert.equal(formatRelativeToPar(0), 'E');
  assert.equal(formatRelativeToPar(3), '+3');
  assert.equal(formatRelativeToPar(-10), '-10');
});
