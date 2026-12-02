import type { Db } from './types';
import { MIGRATIONS, type Migration } from './migrations';

export interface MigrationReport {
  applied: number[];
  currentVersion: number;
}

/**
 * Applies pending migrations in order, each in its own transaction, and records
 * them in database_migrations. Refuses to open a database written by a newer
 * version of the application rather than risk corrupting it.
 */
export function runMigrations(db: Db, migrations: readonly Migration[] = MIGRATIONS): MigrationReport {
  db.exec(`CREATE TABLE IF NOT EXISTS database_migrations (
    migration_id INTEGER PRIMARY KEY AUTOINCREMENT,
    version INTEGER NOT NULL UNIQUE,
    description TEXT NOT NULL,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  const versions = migrations.map((m) => m.version);
  if (versions.some((v, i) => i > 0 && v <= versions[i - 1]!)) throw new Error('Migration versions must be strictly increasing.');

  const row = db.get<{ v: number | null }>('SELECT MAX(version) AS v FROM database_migrations');
  const current = row?.v ?? 0;
  const latestKnown = versions.length ? versions[versions.length - 1]! : 0;
  if (current > latestKnown) {
    throw new Error(`This database is at schema version ${current}, newer than this application supports (${latestKnown}). Please update the application.`);
  }

  const applied: number[] = [];
  for (const m of migrations) {
    if (m.version <= current) continue;
    db.transaction(() => {
      m.up(db);
      db.run('INSERT INTO database_migrations (version, description) VALUES (?, ?)', [m.version, m.description]);
    });
    applied.push(m.version);
  }
  return { applied, currentVersion: Math.max(current, applied.length ? applied[applied.length - 1]! : 0) };
}
