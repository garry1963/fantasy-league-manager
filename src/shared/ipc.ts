import type { DashboardData } from './dashboard';

/** Every IPC call resolves to this envelope; errors never throw across the bridge. */
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: { message: string; messages: string[]; validation: boolean } };

export interface AppInfo {
  appName: string;
  version: string;
  dbPath: string;
  schemaVersion: number;
}

export interface IpcApi {
  'app:info': { payload: void; result: AppInfo };
  'dashboard:get': { payload: void; result: DashboardData };
}

export type IpcChannel = keyof IpcApi;

/** Shape of window.api exposed by the preload script. */
export interface RendererApi {
  invoke<C extends IpcChannel>(channel: C, payload?: IpcApi[C]['payload']): Promise<IpcResult<IpcApi[C]['result']>>;
}
