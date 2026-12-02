// A deliberately tiny database interface. Production uses better-sqlite3; the test
// suite runs the exact same SQL through Node's built-in SQLite via a second adapter.
export type SqlValue = string | number | bigint | null | Uint8Array;

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface Db {
  exec(sql: string): void;
  run(sql: string, params?: readonly SqlValue[]): RunResult;
  get<T = Record<string, unknown>>(sql: string, params?: readonly SqlValue[]): T | undefined;
  all<T = Record<string, unknown>>(sql: string, params?: readonly SqlValue[]): T[];
  /** Runs fn atomically; nested calls become savepoints. Any throw rolls back. */
  transaction<T>(fn: () => T): T;
  /** Writes a consistent snapshot using SQLite's VACUUM INTO (safe while the DB is in use). */
  backupTo(destinationPath: string): void;
  close(): void;
}
