import type { Db } from '../types';
import { up as schema } from './001_schema';
import { up as seed } from './002_defaults';

export interface Migration {
  version: number;
  description: string;
  up(db: Db): void;
}

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, description: 'Initial schema: players, seasons, tournaments, scoring, points, championship, finance, history', up: schema },
  { version: 2, description: 'Default points systems, championship bonuses, payout scheme and application settings', up: seed }
];
