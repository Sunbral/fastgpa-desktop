const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("fastgpaDesktop", {
  platform: process.platform,
  getState: () => ipcRenderer.invoke("state:get"),
  setState: (patch) => ipcRenderer.invoke("state:set", patch),
  togglePin: () => ipcRenderer.invoke("window:toggle-pin"),
  hideWindow: () => ipcRenderer.invoke("window:hide"),
  copyText: (text) => ipcRenderer.invoke("clipboard:write", text),
  clearClipboard: () => ipcRenderer.invoke("clipboard:clear"),
  snapScreen: () => ipcRenderer.invoke("screen:snap"),
  openExternal: (url) => ipcRenderer.invoke("external:open", url),
  onTriggerSnap: (cb) => ipcRenderer.on("trigger-snap", () => cb()),
});
