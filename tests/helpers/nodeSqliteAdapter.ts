// Test-only adapter over Node's built-in SQLite, so the real schema, triggers and
// repositories can be exercised without native modules.
import { DatabaseSync } from 'node:sqlite';
import type { Db, RunResult, SqlValue } from '../../src/main/db/types';

export class NodeSqliteDb implements Db {
  private depth = 0;
  private constructor(private readonly raw: DatabaseSync) {}

  static open(file = ':memory:'): NodeSqliteDb {
    const raw = new DatabaseSync(file);
    raw.exec('PRAGMA foreign_keys = ON');
    return new NodeSqliteDb(raw);
  }

  exec(sql: string): void { this.raw.exec(sql); }
  run(sql: string, params: readonly SqlValue[] = []): RunResult {
    const r = this.raw.prepare(sql).run(...(params as never[]));
    return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
  }
  get<T = Record<string, unknown>>(sql: string, params: readonly SqlValue[] = []): T | undefined {
    const row = this.raw.prepare(sql).get(...(params as never[]));
    return row ? ({ ...row } as T) : undefined;
  }
  all<T = Record<string, unknown>>(sql: string, params: readonly SqlValue[] = []): T[] {
    return this.raw.prepare(sql).all(...(params as never[])).map((r) => ({ ...r }) as T);
  }
  transaction<T>(fn: () => T): T {
    const outer = this.depth === 0;
    const sp = `sp_${this.depth}`;
    this.raw.exec(outer ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${sp}`);
    this.depth++;
    try {
      const result = fn();
      this.depth--;
      this.raw.exec(outer ? 'COMMIT' : `RELEASE ${sp}`);
      return result;
    } catch (err) {
      this.depth--;
      this.raw.exec(outer ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
      throw err;
    }
  }
  backupTo(destinationPath: string): void { this.raw.prepare('VACUUM INTO ?').run(destinationPath); }
  close(): void { this.raw.close(); }
}
