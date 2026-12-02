import { runMigrations } from '../../src/main/db/migrate';
import { NodeSqliteDb } from './nodeSqliteAdapter';

export function freshDb(file = ':memory:'): NodeSqliteDb {
  const db = NodeSqliteDb.open(file);
  runMigrations(db);
  return db;
}
