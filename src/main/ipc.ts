import { app, ipcMain } from 'electron';
import { todayIso } from '../core/dates';
import { ValidationError } from '../shared/errors';
import type { AppInfo, IpcApi, IpcChannel, IpcResult } from '../shared/ipc';
import type { Db } from './db/types';
import { getDashboard } from './repositories/dashboard';

type Handlers = { [C in IpcChannel]: (payload: IpcApi[C]['payload']) => IpcApi[C]['result'] };

export function registerIpc(db: Db, dbPath: string): void {
  const handlers: Handlers = {
    'app:info': (): AppInfo => ({
      appName: app.getName(),
      version: app.getVersion(),
      dbPath,
      schemaVersion: db.get<{ v: number }>('SELECT MAX(version) AS v FROM database_migrations')?.v ?? 0
    }),
    'dashboard:get': () => getDashboard(db, todayIso())
  };

  for (const channel of Object.keys(handlers) as IpcChannel[]) {
    ipcMain.handle(channel, (_event, payload): IpcResult<unknown> => {
      try {
        return { ok: true, data: (handlers[channel] as (p: unknown) => unknown)(payload) };
      } catch (err) {
        if (err instanceof ValidationError) return { ok: false, error: { message: err.message, messages: err.messages, validation: true } };
        console.error(`[ipc] ${channel} failed`, err);
        return { ok: false, error: { message: 'An unexpected error occurred. Details have been written to the application log.', messages: [], validation: false } };
      }
    });
  }
}
