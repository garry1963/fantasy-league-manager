import type { TournamentCategory } from '../shared/types';
import { addDays, isValidIsoDate, nextOnOrAfter } from './dates';

/** A season needs at least one regular-season week plus the championship week. */
export const MIN_SEASON_WEEKS = 2;

export interface SeasonStructure {
  totalWeeks: number;
  regularSeasonWeeks: number;
  championshipWeek: number;
}

export function validateTotalWeeks(totalWeeks: number): string[] {
  if (!Number.isInteger(totalWeeks)) return ['Total season weeks must be a whole number.'];
  if (totalWeeks < MIN_SEASON_WEEKS) {
    return [`A season needs at least ${MIN_SEASON_WEEKS} weeks: one regular-season week and the final Tour Championship week.`];
  }
  return [];
}

/** Regular-season weeks = total weeks − 1; the final week is always the Tour Championship. */
export function computeSeasonStructure(totalWeeks: number): SeasonStructure {
  const errors = validateTotalWeeks(totalWeeks);
  if (errors.length) throw new Error(errors.join(' '));
  return { totalWeeks, regularSeasonWeeks: totalWeeks - 1, championshipWeek: totalWeeks };
}

export function validateMajorWeeks(majorWeeks: readonly number[], structure: SeasonStructure): string[] {
  const errors: string[] = [];
  const seen = new Set<number>();
  for (const w of majorWeeks) {
    if (!Number.isInteger(w) || w < 1) {
      errors.push(`Major week "${w}" is not a valid week number.`);
    } else if (w === structure.championshipWeek) {
      errors.push(`Week ${w} is the Tour Championship week and cannot also hold a Realm Major.`);
    } else if (w > structure.regularSeasonWeeks) {
      errors.push(`Major week ${w} is outside the regular season (weeks 1–${structure.regularSeasonWeeks}).`);
    } else if (seen.has(w)) {
      errors.push(`Week ${w} has been chosen for more than one Major.`);
    }
    seen.add(w);
  }
  return errors;
}

/**
 * Suggested Major placement: two Majors at roughly one-third and two-thirds of the
 * regular season. For a 12-week season this gives weeks 4 and 8. It is only a
 * starting suggestion; the administrator can choose any count and any weeks.
 */
export function suggestMajorWeeks(totalWeeks: number): number[] {
  const { regularSeasonWeeks: r } = computeSeasonStructure(totalWeeks);
  if (r < 2) return [];
  const a = Math.ceil(r / 3);
  const b = Math.ceil((2 * r) / 3);
  return a === b ? [a] : [a, b];
}

export const SEASON_TEMPLATES = [
  { id: '8', label: '8-week season', totalWeeks: 8 },
  { id: '10', label: '10-week season', totalWeeks: 10 },
  { id: '12', label: '12-week season', totalWeeks: 12 },
  { id: '16', label: '16-week season', totalWeeks: 16 },
  { id: '20', label: '20-week season', totalWeeks: 20 },
  { id: 'custom', label: 'Custom season', totalWeeks: null }
] as const;

export interface WeekSlot {
  weekNumber: number;
  startDate: string;
  closingDate: string;
  category: TournamentCategory;
  name: string;
}

export interface SlotOptions {
  startDate: string;
  totalWeeks: number;
  /** 0 = Sunday … 6 = Saturday. Default Monday. */
  weeklyStartDay?: number;
  /** 0 = Sunday … 6 = Saturday. Default Sunday. */
  weeklyCloseDay?: number;
  majorWeeks: readonly number[];
  majorNames?: Readonly<Record<number, string>>;
}

export function validateWeeklyDays(startDay: number, closeDay: number): string[] {
  const errors: string[] = [];
  for (const [label, d] of [['start', startDay], ['closing', closeDay]] as const) {
    if (!Number.isInteger(d) || d < 0 || d > 6) errors.push(`The weekly ${label} day must be 0 (Sunday) to 6 (Saturday).`);
  }
  if (errors.length === 0 && startDay === closeDay) errors.push('The weekly closing day must differ from the weekly start day.');
  return errors;
}

/**
 * Builds one slot per season week. Week 1 opens on the first `weeklyStartDay` on or
 * after the season start date; each later week opens seven days after the previous.
 * An event closes on the first `weeklyCloseDay` after it opens. The last week is
 * always the Tour Championship.
 */
export function generateSeasonSlots(opts: SlotOptions): WeekSlot[] {
  const startDay = opts.weeklyStartDay ?? 1;
  const closeDay = opts.weeklyCloseDay ?? 0;
  const structure = computeSeasonStructure(opts.totalWeeks);
  const errors = [
    ...(isValidIsoDate(opts.startDate) ? [] : ['Season start date must be a valid date (YYYY-MM-DD).']),
    ...validateWeeklyDays(startDay, closeDay),
    ...validateMajorWeeks(opts.majorWeeks, structure)
  ];
  if (errors.length) throw new Error(errors.join(' '));

  const majors = [...opts.majorWeeks].sort((a, b) => a - b);
  const closeOffset = (closeDay - startDay + 7) % 7;
  const firstStart = nextOnOrAfter(opts.startDate, startDay);

  const slots: WeekSlot[] = [];
  for (let week = 1; week <= structure.totalWeeks; week++) {
    const startDate = addDays(firstStart, 7 * (week - 1));
    const closingDate = addDays(startDate, closeOffset);
    if (week === structure.championshipWeek) {
      slots.push({ weekNumber: week, startDate, closingDate, category: 'Tour Championship', name: 'Tour Championship' });
      continue;
    }
    const majorIndex = majors.indexOf(week);
    if (majorIndex >= 0) {
      const name = opts.majorNames?.[week]?.trim() || `Realm Major ${majorIndex + 1}`;
      slots.push({ weekNumber: week, startDate, closingDate, category: 'Realm Major', name });
    } else {
      slots.push({ weekNumber: week, startDate, closingDate, category: 'Standard Tournament', name: `Adventure Tour Event ${week}` });
    }
  }
  return slots;
}
