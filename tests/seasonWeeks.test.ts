import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSeasonStructure, generateSeasonSlots, suggestMajorWeeks, validateMajorWeeks, validateTotalWeeks } from '../src/core/seasonWeeks';
import { dayOfWeek } from '../src/core/dates';

test('final week is always the Tour Championship for 8, 10, 12, 16, 20 and custom lengths', () => {
  for (const total of [2, 3, 8, 10, 12, 13, 16, 20, 24, 37]) {
    const s = computeSeasonStructure(total);
    assert.equal(s.regularSeasonWeeks, total - 1);
    assert.equal(s.championshipWeek, total);
    const slots = generateSeasonSlots({ startDate: '2026-01-05', totalWeeks: total, majorWeeks: suggestMajorWeeks(total) });
    assert.equal(slots.length, total);
    assert.equal(slots.filter((x) => x.category === 'Tour Championship').length, 1);
    assert.equal(slots[total - 1]!.category, 'Tour Championship');
  }
});

test('invalid durations are rejected', () => {
  for (const bad of [1, 0, -4, 2.5, NaN]) assert.ok(validateTotalWeeks(bad).length > 0, String(bad));
  assert.throws(() => computeSeasonStructure(1));
});

test('12-week template reproduces the spec example schedule', () => {
  const slots = generateSeasonSlots({ startDate: '2026-01-05', totalWeeks: 12, majorWeeks: [4, 8] });
  assert.deepEqual(suggestMajorWeeks(12), [4, 8]);
  assert.equal(slots[0]!.name, 'Adventure Tour Event 1');
  assert.equal(slots[3]!.name, 'Realm Major 1');
  assert.equal(slots[4]!.name, 'Adventure Tour Event 5');
  assert.equal(slots[7]!.name, 'Realm Major 2');
  assert.equal(slots[11]!.name, 'Tour Championship');
});

test('any number of Majors, in any regular-season weeks', () => {
  const none = generateSeasonSlots({ startDate: '2026-01-05', totalWeeks: 10, majorWeeks: [] });
  assert.equal(none.filter((s) => s.category === 'Realm Major').length, 0);
  const four = generateSeasonSlots({ startDate: '2026-01-05', totalWeeks: 20, majorWeeks: [2, 7, 12, 17], majorNames: { 7: 'The Fableands Open' } });
  assert.equal(four.filter((s) => s.category === 'Realm Major').length, 4);
  assert.equal(four[6]!.name, 'The Fableands Open');
});

test('a Major can never occupy the championship week or fall outside the season', () => {
  const st = computeSeasonStructure(12);
  assert.match(validateMajorWeeks([12], st)[0]!, /Tour Championship week/);
  assert.ok(validateMajorWeeks([13], st).length > 0);
  assert.ok(validateMajorWeeks([4, 4], st).length > 0);
  assert.throws(() => generateSeasonSlots({ startDate: '2026-01-05', totalWeeks: 12, majorWeeks: [12] }));
});

test('events default to Monday open / Sunday close and are calculated from the start date', () => {
  const slots = generateSeasonSlots({ startDate: '2026-01-05', totalWeeks: 3, majorWeeks: [] });
  assert.equal(dayOfWeek(slots[0]!.startDate), 1);
  assert.equal(dayOfWeek(slots[0]!.closingDate), 0);
  assert.equal(slots[0]!.startDate, '2026-01-05');
  assert.equal(slots[0]!.closingDate, '2026-01-11');
  assert.equal(slots[1]!.startDate, '2026-01-12');
});

test('a start date that is not a Monday rolls forward to the first configured start day; days are configurable', () => {
  const rolled = generateSeasonSlots({ startDate: '2026-01-07', totalWeeks: 2, majorWeeks: [] });
  assert.equal(rolled[0]!.startDate, '2026-01-12');
  const fri = generateSeasonSlots({ startDate: '2026-01-05', totalWeeks: 2, majorWeeks: [], weeklyStartDay: 5, weeklyCloseDay: 4 });
  assert.equal(dayOfWeek(fri[0]!.startDate), 5);
  assert.equal(dayOfWeek(fri[0]!.closingDate), 4);
  assert.throws(() => generateSeasonSlots({ startDate: '2026-01-05', totalWeeks: 2, majorWeeks: [], weeklyStartDay: 1, weeklyCloseDay: 1 }));
});

test('dates cross month, year and leap-day boundaries correctly', () => {
  const s = generateSeasonSlots({ startDate: '2027-12-27', totalWeeks: 3, majorWeeks: [] });
  assert.equal(s[1]!.startDate, '2028-01-03');
  const leap = generateSeasonSlots({ startDate: '2028-02-21', totalWeeks: 2, majorWeeks: [] });
  assert.equal(leap[0]!.closingDate, '2028-02-27');
  assert.equal(leap[1]!.startDate, '2028-02-28');
});
