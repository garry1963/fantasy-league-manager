import { useEffect, useState } from 'react';
import { NAV } from './lib/nav';
import { call } from './lib/api';
import type { AppInfo } from '../shared/ipc';
import { Dashboard } from './pages/Dashboard';
import { NotBuiltYet } from './pages/NotBuiltYet';

export function App() {
  const [page, setPage] = useState('dashboard');
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    call('app:info').then(setInfo).catch(() => setInfo(null));
  }, []);

  const current = NAV.find((n) => n.id === page) ?? NAV[0]!;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden>⛳</div>
          <div>
            <div className="brand-title">Tour League Manager</div>
            <div className="brand-sub">2K25 Adventure &amp; Fantasy</div>
          </div>
        </div>
        <nav aria-label="Main navigation">
          {NAV.map((n, i) => (
            <button key={n.id} className={n.id === page ? 'nav-item active' : 'nav-item'} onClick={() => setPage(n.id)}>
              <span className="nav-num">{i + 1}</span>
              {n.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          {info ? <>v{info.version} · database schema {info.schemaVersion}</> : 'Connecting…'}
        </div>
      </aside>
      <main className="content">
        <header className="page-head"><h1>{current.label}</h1></header>
        {current.id === 'dashboard' ? <Dashboard /> : <NotBuiltYet label={current.label} stage={current.stage} />}
      </main>
    </div>
  );
}
