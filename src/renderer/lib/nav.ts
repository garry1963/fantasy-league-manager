export interface NavItem {
  id: string;
  label: string;
  /** Development stage in which the page is built (see the build plan). */
  stage: number | null;
}

// The 15 sections specified for the left-hand navigation, in order.
export const NAV: readonly NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', stage: null },
  { id: 'players', label: 'Players', stage: 3 },
  { id: 'seasons', label: 'Seasons', stage: 3 },
  { id: 'schedule', label: 'Tournament Schedule', stage: 4 },
  { id: 'courses', label: 'Golf Course Library', stage: 4 },
  { id: 'scores', label: 'Score Entry', stage: 5 },
  { id: 'leaderboard', label: 'Regular Season Leaderboard', stage: 7 },
  { id: 'championship', label: 'Tour Championship', stage: 8 },
  { id: 'finance', label: 'Financial Management', stage: 9 },
  { id: 'stats', label: 'Statistics & Records', stage: 10 },
  { id: 'awards', label: 'Awards & Hall of Fame', stage: 10 },
  { id: 'announcements', label: 'Announcements', stage: 10 },
  { id: 'reports', label: 'Reports', stage: 11 },
  { id: 'settings', label: 'Settings', stage: 11 },
  { id: 'backup', label: 'Backup & Restore', stage: 11 }
];
