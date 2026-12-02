import { useEffect, useState } from 'react';
import type { DashboardData } from '../../shared/dashboard';
import { call, ApiError } from '../lib/api';

const fmtDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const fmtVc = (n: number) => `${n.toLocaleString('en-GB')} VC`;

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="card stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    call('dashboard:get')
      .then(setData)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'The dashboard could not be loaded.'));
  }, []);

  if (error) return <div className="card error">{error}</div>;
  if (!data) return <div className="muted">Loading…</div>;

  const { season } = data;
  if (!season) {
    return (
      <div className="card empty">
        <h2>No season yet</h2>
        <p>{data.totals.players} registered player{data.totals.players === 1 ? '' : 's'}. Once a season exists, its schedule, standings and finances appear here.</p>
        <p className="muted">Player and season management arrive in development stage 3.</p>
      </div>
    );
  }

  const remaining = season.totalEvents - season.finalisedEvents;
  const leader = data.topFive[0];

  return (
    <div className="stack">
      <section className="card season-banner">
        <div>
          <div className="stat-label">Current season</div>
          <h2>{season.name}</h2>
        </div>
        <span className={`pill pill-${season.status.toLowerCase()}`}>{season.status}</span>
      </section>

      <section className="grid grid-4">
        <Stat label="Registered players" value={data.totals.players} />
        <Stat label="Season participants" value={season.participants} />
        <Stat label="Events scheduled" value={season.totalEvents} hint={`${season.regularSeasonWeeks} regular season + Tour Championship`} />
        <Stat label="Completed / remaining" value={`${season.finalisedEvents} / ${remaining}`} />
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h3>Next tournament</h3>
          {data.nextEvent ? (
            <>
              <div className="big">{data.nextEvent.name}</div>
              <div className="muted">Week {data.nextEvent.weekNumber} · {data.nextEvent.category}</div>
              <div>{fmtDate(data.nextEvent.startDate)} – {fmtDate(data.nextEvent.closingDate)}</div>
              <div className="muted">{data.nextEvent.courseName ?? 'Course not yet chosen'}</div>
            </>
          ) : <p className="muted">No upcoming tournament.</p>}
        </div>

        <div className="card">
          <h3>Tour Championship</h3>
          {data.championship ? (
            <>
              <div className="big">{data.championship.name}</div>
              <div>{fmtDate(data.championship.startDate)} – {fmtDate(data.championship.closingDate)} · {data.championship.status}</div>
              <div className="muted">{data.championship.courseName ?? 'Venue not yet chosen'}</div>
              <div className="muted">Separate final championship — awards no regular-season points.</div>
            </>
          ) : <p className="muted">Not scheduled.</p>}
        </div>
      </section>

      <section className="card">
        <div className="row-between">
          <h3>Regular season top five</h3>
          <span className={season.isFinalStandings ? 'pill pill-active' : 'pill pill-draft'}>{season.isFinalStandings ? 'Final' : 'Provisional'}</span>
        </div>
        {data.topFive.length === 0 ? (
          <p className="muted">No results have been finalised yet.</p>
        ) : (
          <>
            {leader && <p className="muted">Current leader: <strong>{leader.displayName}</strong></p>}
            <table className="table">
              <thead><tr><th>Pos</th><th>Player</th><th className="num">Before drop</th><th className="num">Adjusted</th></tr></thead>
              <tbody>
                {data.topFive.map((r) => (
                  <tr key={r.displayName} className={r.position === 1 ? 'first' : ''}>
                    <td>{r.position}</td><td>{r.displayName}</td><td className="num">{r.pointsBeforeDrop}</td><td className="num"><strong>{r.adjustedPoints}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      <section className="grid grid-3">
        <Stat label="VC collected" value={fmtVc(data.finance.collected)} />
        <Stat label="Outstanding entry fees" value={fmtVc(data.finance.outstanding)} />
        <div className="card stat">
          <div className="stat-label">Latest tournament winner</div>
          {data.latestWinner ? (
            <>
              <div className="stat-value small">{data.latestWinner.winners.length ? data.latestWinner.winners.join(', ') : '—'}</div>
              <div className="stat-hint">{data.latestWinner.tournamentName} (week {data.latestWinner.weekNumber})</div>
            </>
          ) : <div className="stat-hint">No finalised tournament yet.</div>}
        </div>
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h3>Announcements</h3>
          {data.announcements.length === 0 ? <p className="muted">No published announcements.</p> : (
            <ul className="list">{data.announcements.map((a, i) => <li key={i}><strong>{a.title}</strong> <span className="muted">· {a.category}</span></li>)}</ul>
          )}
        </div>
        <div className="card">
          <h3>Recent activity</h3>
          {data.recentActivity.length === 0 ? <p className="muted">Nothing yet.</p> : (
            <ul className="list">{data.recentActivity.map((a, i) => <li key={i}>{a.action} <span className="muted">· {a.createdAt}</span></li>)}</ul>
          )}
        </div>
      </section>
    </div>
  );
}
