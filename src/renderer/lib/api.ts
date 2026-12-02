import type { IpcApi, IpcChannel, RendererApi } from '../../shared/ipc';

declare global {
  interface Window { api: RendererApi }
}

export class ApiError extends Error {
  constructor(message: string, public readonly messages: string[], public readonly validation: boolean) { super(message); }
}

/** Calls the main process and unwraps the result, throwing ApiError on failure. */
export async function call<C extends IpcChannel>(channel: C, payload?: IpcApi[C]['payload']): Promise<IpcApi[C]['result']> {
  const res = await window.api.invoke(channel, payload);
  if (!res.ok) throw new ApiError(res.error.message, res.error.messages, res.error.validation);
  return res.data;
}
