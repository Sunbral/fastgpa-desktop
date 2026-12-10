const path = require("path");
const fs = require("fs");
const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  clipboard,
  desktopCapturer,
  shell,
  safeStorage,
  screen,
} = require("electron");

const ALLOWED_EXTERNAL_HOSTS = new Set([
  "fastgpa.com",
  "www.fastgpa.com",
  "checkout.stripe.com",
]);

let mainWin = null;
const storeFile = path.join(app.getPath("userData"), "fastgpa-state.json");

function readState() {
  try {
    if (!fs.existsSync(storeFile)) return {};
    const raw = JSON.parse(fs.readFileSync(storeFile, "utf8"));
    if (raw.encToken && safeStorage.isEncryptionAvailable()) {
      try {
        raw.token = safeStorage.decryptString(Buffer.from(raw.encToken, "base64"));
      } catch (_) {
        raw.token = "";
      }
    }
    return raw;
  } catch (_) {
    return {};
  }
}

function writeState(patch) {
  const current = readState();
  const next = Object.assign({}, current, patch);
  const toSave = Object.assign({}, next);
  if (typeof toSave.token === "string") {
    if (toSave.token && safeStorage.isEncryptionAvailable()) {
      toSave.encToken = safeStorage.encryptString(toSave.token).toString("base64");
      delete toSave.token;
    } else if (!toSave.token) {
      delete toSave.encToken;
      delete toSave.token;
    }
  }
  fs.mkdirSync(path.dirname(storeFile), { recursive: true });
  fs.writeFileSync(storeFile, JSON.stringify(toSave, null, 2), "utf8");
  return next;
}

function createWindow() {
  const { width: sw } = screen.getPrimaryDisplay().workAreaSize;
  mainWin = new BrowserWindow({
    width: 420,
    height: 670,
    minWidth: 360,
    minHeight: 520,
    x: Math.max(20, sw - 450),
    y: 40,
    title: "FastGPA",
    icon: path.join(__dirname, "build", "icon.png"),
    alwaysOnTop: true,
    autoHideMenuBar: true,
    backgroundColor: "#f7f8fa",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWin.loadFile(path.join(__dirname, "renderer.html"));

  // Security: block arbitrary in-app navigation and allow only trusted external URLs
  mainWin.webContents.on("will-navigate", (e) => e.preventDefault());
  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" && ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname)) {
        shell.openExternal(url);
      }
    } catch (_) {}
    return { action: "deny" };
  });

  mainWin.on("closed", () => {
    mainWin = null;
  });
}

function toggleWindowVisibility() {
  if (!mainWin) return;
  if (mainWin.isVisible()) {
    mainWin.hide();
  } else {
    mainWin.show();
    mainWin.focus();
  }
}

async function capturePrimaryScreenJpeg() {
  const wasVisible = mainWin && mainWin.isVisible();
  if (wasVisible) mainWin.hide();
  // Brief pause so the FastGPA window is out of the screenshot
  await new Promise((r) => setTimeout(r, 180));
  try {
    const primary = screen.getPrimaryDisplay();
    const scale = Math.min(2, primary.scaleFactor || 1);
    const thumbW = Math.min(1600, Math.round(primary.size.width * scale));
    const thumbH = Math.min(1000, Math.round(primary.size.height * scale));
    const sources = await desktopCapturer.getSources({
      types: ["screen"],
      thumbnailSize: { width: thumbW, height: thumbH },
    });
    if (!sources || !sources.length) {
      throw new Error("Screen capture permission denied. On macOS, allow FastGPA in System Settings -> Privacy & Security -> Screen Recording.");
    }
    const jpegBuf = sources[0].thumbnail.toJPEG(82);
    return jpegBuf.toString("base64");
  } finally {
    if (wasVisible && mainWin) {
      mainWin.show();
      mainWin.focus();
    }
  }
}

app.whenReady().then(() => {
  createWindow();

  // Global hotkeys (Alt+Shift on Windows, Option+Shift on macOS)
  globalShortcut.register("Alt+Shift+H", toggleWindowVisibility);
  globalShortcut.register("Alt+Shift+S", () => {
    if (!mainWin) return;
    mainWin.show();
    mainWin.focus();
    mainWin.webContents.send("trigger-snap");
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else if (mainWin) mainWin.show();
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// ── Secure IPC Handlers ──────────────────────────────────────────────────────
ipcMain.handle("state:get", () => readState());
ipcMain.handle("state:set", (_e, patch) => writeState(patch || {}));
ipcMain.handle("window:toggle-pin", () => {
  if (!mainWin) return true;
  const next = !mainWin.isAlwaysOnTop();
  mainWin.setAlwaysOnTop(next);
  return next;
});
ipcMain.handle("window:hide", () => {
  if (mainWin) mainWin.hide();
  return true;
});
ipcMain.handle("clipboard:write", (_e, text) => {
  clipboard.writeText(String(text || ""));
  return true;
});
ipcMain.handle("clipboard:clear", () => {
  clipboard.clear();
  return true;
});
ipcMain.handle("screen:snap", () => capturePrimaryScreenJpeg());
ipcMain.handle("external:open", (_e, url) => {
  try {
    const parsed = new URL(String(url || ""));
    if (parsed.protocol === "https:" && ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname)) {
      shell.openExternal(parsed.toString());
      return true;
    }
  } catch (_) {}
  return false;
});
