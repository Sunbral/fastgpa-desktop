const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("fastgpaDesktop", {
  platform: process.platform,
  getState: () => ipcRenderer.invoke("state:get"),
  setState: (patch) => ipcRenderer.invoke("state:set", patch),
  getPin: () => ipcRenderer.invoke("window:get-pin"),
  togglePin: () => ipcRenderer.invoke("window:toggle-pin"),
  hideWindow: () => ipcRenderer.invoke("window:hide"),
  setHotkeysEnabled: (enabled) => ipcRenderer.invoke("hotkeys:set", enabled),
  copyText: (text) => ipcRenderer.invoke("clipboard:write", text),
  clearClipboard: () => ipcRenderer.invoke("clipboard:clear"),
  snapScreen: () => ipcRenderer.invoke("screen:snap"),
  openExternal: (url) => ipcRenderer.invoke("external:open", url),
  onTriggerSnap: (cb) => ipcRenderer.on("trigger-snap", () => cb()),
  onToggleCurtain: (cb) => ipcRenderer.on("toggle-curtain", () => cb()),
});
