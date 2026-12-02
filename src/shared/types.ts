// Single source of truth for enumerations. The SQL CHECK constraints in the
// migrations are generated from these arrays so the two can never drift apart.

export const TOURNAMENT_CATEGORIES = ['Standard Tournament', 'Realm Major', 'Special Event', 'Tour Championship'] as const;
export type TournamentCategory = (typeof TOURNAMENT_CATEGORIES)[number];

export const RESULT_STATUSES = ['Completed', 'DNP', 'DNF', 'Withdrawn', 'Disqualified'] as const;
export type ResultStatus = (typeof RESULT_STATUSES)[number];

export const PAYMENT_STATUSES = ['Paid', 'Unpaid', 'Waived', 'Refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PLAYER_STATUSES = ['Active', 'Inactive', 'Suspended'] as const;
export type PlayerStatus = (typeof PLAYER_STATUSES)[number];

export const SEASON_STATUSES = ['Draft', 'Scheduled', 'Active', 'Completed', 'Archived'] as const;
export type SeasonStatus = (typeof SEASON_STATUSES)[number];

export const TOURNAMENT_STATUSES = ['Scheduled', 'In Progress', 'Under Review', 'Finalised', 'Cancelled'] as const;
export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];

export const PARTICIPATION_STATUSES = ['Active', 'Inactive', 'Withdrawn'] as const;
export type ParticipationStatus = (typeof PARTICIPATION_STATUSES)[number];

export const PAYOUT_STATUSES = ['Pending', 'Paid'] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export const ANNOUNCEMENT_CATEGORIES = ['Season', 'Tournament', 'Rule Change', 'Event Reminder', 'Results', 'Awards'] as const;
export const ANNOUNCEMENT_STATUSES = ['Draft', 'Published', 'Archived'] as const;

/** Day of week, 0 = Sunday … 6 = Saturday (matches JavaScript Date#getUTCDay). */
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;
