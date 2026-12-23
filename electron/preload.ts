import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("cipher", {
  imageUrl: (fileName: string) => `cipher-card://${encodeURIComponent(fileName)}`,
  cardsDir: () => ipcRenderer.invoke("cards-dir"),
  listImages: () => ipcRenderer.invoke("cards-index"),
});
