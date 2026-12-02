// Runs in an isolated context. It exposes ONE narrow function; the renderer gets no
// Node.js, filesystem or database access. Only channels registered in ipc.ts respond.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  invoke: (channel: string, payload?: unknown) => {
    if (typeof channel !== 'string' || !/^[a-z]+:[a-zA-Z]+$/.test(channel)) {
      return Promise.reject(new Error('Invalid IPC channel'));
    }
    return ipcRenderer.invoke(channel, payload);
  }
});
