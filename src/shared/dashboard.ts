export interface DashboardData {
  totals: { players: number; activePlayers: number; seasons: number };
  season: null | {
    seasonId: number; name: string; status: string; totalWeeks: number; regularSeasonWeeks: number; championshipWeek: number;
    participants: number; finalisedEvents: number; totalEvents: number; isFinalStandings: boolean;
  };
  nextEvent: null | { name: string; category: string; weekNumber: number; startDate: string; closingDate: string; courseName: string | null };
  topFive: Array<{ position: number; displayName: string; adjustedPoints: number; pointsBeforeDrop: number }>;
  finance: { collected: number; outstanding: number; refunded: number };
  latestWinner: null | { tournamentName: string; weekNumber: number; winners: string[] };
  championship: null | { name: string; startDate: string; closingDate: string; courseName: string | null; status: string };
  announcements: Array<{ title: string; category: string; createdAt: string }>;
  recentActivity: Array<{ action: string; createdAt: string }>;
}
