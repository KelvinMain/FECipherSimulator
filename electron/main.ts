import { app, BrowserWindow, ipcMain, protocol } from "electron";
import fs from "node:fs";
import path from "node:path";

protocol.registerSchemesAsPrivileged([
  { scheme: "cipher-card", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

function cardsDir(): string {
  const candidates: string[] = [];
  if (app.isPackaged) {
    const portable = process.env.PORTABLE_EXECUTABLE_DIR;
    if (portable) {
      candidates.push(path.join(portable, "cards"));
      candidates.push(path.join(portable, "..", "cards"));
    }
    candidates.push(path.join(path.dirname(app.getPath("exe")), "cards"));
  }
  candidates.push(path.join(process.cwd(), "cards"));
  return candidates.find((dir) => fs.existsSync(dir)) ?? candidates[0] ?? path.join(process.cwd(), "cards");
}

function listCardImages(root: string): string[] {
  if (!fs.existsSync(root)) return [];
  const found: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, relative);
        continue;
      }
      if (IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())) found.push(relative.replace(/\\/g, "/"));
    }
  };
  walk(root, "");
  return found.sort();
}

function resolveCardImage(root: string, relativeName: string): string | null {
  const cleaned = relativeName.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..")) return null;
  const resolvedRoot = path.resolve(root);
  const direct = path.resolve(resolvedRoot, cleaned);
  if (direct.startsWith(resolvedRoot) && fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  const wanted = path.basename(cleaned).toLowerCase();
  for (const file of listCardImages(resolvedRoot)) {
    if (path.basename(file).toLowerCase() === wanted) return path.resolve(resolvedRoot, file);
  }
  return null;
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1600,
    height: 980,
    backgroundColor: "#120c09",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (!app.isPackaged) {
    void win.loadURL("http://localhost:5173");
  } else {
    void win.loadFile(path.join(__dirname, "../dist/index.html"));
  }
}

app.whenReady().then(() => {
  protocol.registerFileProtocol("cipher-card", (request, callback) => {
    const fileName = decodeURIComponent(request.url.replace("cipher-card://", "").replace(/\/$/, ""));
    const filePath = resolveCardImage(cardsDir(), fileName);
    if (filePath) callback({ path: filePath });
    else callback({ error: -6 });
  });
  ipcMain.handle("cards-dir", () => cardsDir());
  ipcMain.handle("cards-index", () => listCardImages(cardsDir()));
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
