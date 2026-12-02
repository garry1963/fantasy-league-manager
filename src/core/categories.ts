import type { TournamentCategory } from '../shared/types';

/** The Tour Championship is a separate competition; every other category is regular season. */
export function isRegularSeasonCategory(category: TournamentCategory): boolean {
  return category !== 'Tour Championship';
}

export const HOLES_PER_ROUND = 18;
