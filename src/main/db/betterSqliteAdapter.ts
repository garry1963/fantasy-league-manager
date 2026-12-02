import Database from 'better-sqlite3';
import type { Db, RunResult, SqlValue } from './types';

export class BetterSqliteDb implements Db {
  private constructor(private readonly raw: Database.Database) {}

  static open(file: string): BetterSqliteDb {
    const raw = new Database(file);
    raw.pragma('journal_mode = WAL');
    raw.pragma('foreign_keys = ON');
    raw.pragma('busy_timeout = 5000');
    return new BetterSqliteDb(raw);
  }

  exec(sql: string): void {
    this.raw.exec(sql);
  }
  run(sql: string, params: readonly SqlValue[] = []): RunResult {
    const r = this.raw.prepare(sql).run(...params);
    return { changes: r.changes, lastInsertRowid: Number(r.lastInsertRowid) };
  }
  get<T = Record<string, unknown>>(sql: string, params: readonly SqlValue[] = []): T | undefined {
    return this.raw.prepare(sql).get(...params) as T | undefined;
  }
  all<T = Record<string, unknown>>(sql: string, params: readonly SqlValue[] = []): T[] {
    return this.raw.prepare(sql).all(...params) as T[];
  }
  transaction<T>(fn: () => T): T {
    return this.raw.transaction(fn)();
  }
  backupTo(destinationPath: string): void {
    this.raw.prepare('VACUUM INTO ?').run(destinationPath);
  }
  close(): void {
    this.raw.close();
  }
}
