/**
 * Preload bridge (T040). Exposes only what the UI needs: where the API is, the session token,
 * and two file dialogs. The page itself has no Node access.
 */
import { contextBridge, ipcRenderer } from 'electron';

const config = ipcRenderer.sendSync('langapp:config') as { apiBase: string; token: string } | null;

contextBridge.exposeInMainWorld('langapp', {
  apiBase: config?.apiBase ?? '',
  token: config?.token ?? '',
  pickModelFile: (): Promise<string | null> => ipcRenderer.invoke('langapp:pick-model-file'),
  saveFile: (suggestedName: string, content: string): Promise<boolean> =>
    ipcRenderer.invoke('langapp:save-file', suggestedName, content),
});
