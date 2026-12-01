const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Notification } = require("electron");
const { autoUpdater } = require("electron-updater");
const path = require("path");
const fs = require("fs");
const http = require("http");
const https = require("https");
const { execFile } = require("child_process");

const DB_FILE_NAME = "mr-transport-ledger.json";
const BACKUP_FILE_NAME = "mr-transport-ledger-backup.json";

function getBundledGoogleConfig() {
  try {
    const cfgPath = path.join(__dirname, "google-config.json");
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      return {
        clientId: String(parsed.clientId || process.env.GOOGLE_CLIENT_ID || "").trim(),
        clientSecret: String(parsed.clientSecret || process.env.GOOGLE_CLIENT_SECRET || "").trim(),
      };
    }
  } catch {}
  return {
    clientId: String(process.env.GOOGLE_CLIENT_ID || "").trim(),
    clientSecret: String(process.env.GOOGLE_CLIENT_SECRET || "").trim(),
  };
}

function getDbPath() {
  return path.join(app.getPath("userData"), DB_FILE_NAME);
}

let mainWindow = null;

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: "MR Transport Ledger",
    icon: path.join(__dirname, process.platform === "win32" ? "icon.ico" : "icon-source.png"),
    backgroundColor: "#0f172a",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow = win;
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });

  if (process.env.ELECTRON_DEV === "1") {
    win.loadURL("http://localhost:5173");
  } else {
    win.loadFile(path.join(__dirname, "../dist/index.html"));
  }
}

Menu.setApplicationMenu(null);

// --- Local JSON DB IPC ---
ipcMain.handle("db:read", async () => {
  const dbPath = getDbPath();
  try {
    if (!fs.existsSync(dbPath)) {
      return { ok: true, exists: false, data: null };
    }
    const raw = fs.readFileSync(dbPath, "utf8");
    const parsed = JSON.parse(raw);
    return { ok: true, exists: true, data: parsed };
  } catch (err) {
    console.error("Failed to read local DB:", err);
    return { ok: false, exists: true, error: err?.message || "Failed to read database file" };
  }
});

ipcMain.handle("db:write", async (_event, data) => {
  const dbPath = getDbPath();
  const tmpPath = dbPath + ".tmp";
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmpPath, dbPath);
    return { ok: true, path: dbPath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// --- Local File Backup / Restore ---
ipcMain.handle("backup:export", async (_event, jsonString) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: "Export MR Transport Ledger Backup",
    defaultPath: `mr-transport-backup-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: "JSON Backup", extensions: ["json"] }],
  });
  if (canceled || !filePath) return { canceled: true };
  fs.writeFileSync(filePath, jsonString, "utf8");
  return { ok: true, filePath };
});

ipcMain.handle("backup:import", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: "Import MR Transport Ledger Backup",
    filters: [{ name: "JSON Backup", extensions: ["json"] }],
    properties: ["openFile"],
  });
  if (canceled || !filePaths?.length) return { canceled: true };
  const raw = fs.readFileSync(filePaths[0], "utf8");
  return { ok: true, data: JSON.parse(raw), filePath: filePaths[0] };
});

ipcMain.handle("backup:choose-folder", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: "Choose Backup Folder",
    properties: ["openDirectory", "createDirectory"],
  });
  if (canceled || !filePaths?.length) return { canceled: true };
  return { ok: true, folderPath: filePaths[0] };
});

ipcMain.handle("backup:write-to-folder", async (_event, { folderPath, jsonString }) => {
  if (!folderPath) return { ok: false, error: "No backup folder selected" };
  try {
    fs.mkdirSync(folderPath, { recursive: true });
    const target = path.join(folderPath, BACKUP_FILE_NAME);
    const tmp = target + ".tmp";
    fs.writeFileSync(tmp, jsonString, "utf8");
    fs.renameSync(tmp, target);
    return { ok: true, filePath: target };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// --- Windows Hello (Fingerprint / PIN / Face) ---
function runPowerShell(script) {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script],
      { windowsHide: true, timeout: 30000 },
      (err, stdout) => {
        if (err) return resolve({ ok: false, output: "" });
        resolve({ ok: true, output: String(stdout || "").trim() });
      }
    );
  });
}

ipcMain.handle("auth:check-windows-hello", async () => {
  if (process.platform !== "win32") return { available: false };
  const ps = `
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
    Function Await($WinRtTask, $ResultType) {
      $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
      $netTask = $asTask.Invoke($null, @($WinRtTask))
      $netTask.Wait(-1) | Out-Null
      $netTask.Result
    }
    [Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime] | Out-Null
    $avail = Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])
    Write-Output $avail.ToString()
  `;
  const res = await runPowerShell(ps);
  return { available: res.ok && res.output === "Available", status: res.output || "Unavailable" };
});

ipcMain.handle("auth:verify-windows-hello", async (_event, { message }) => {
  if (process.platform !== "win32") return { verified: false };
  const safeMsg = String(message || "Unlock MR Transport Ledger").replace(/'/g, "''");
  const ps = `
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
    Function Await($WinRtTask, $ResultType) {
      $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
      $netTask = $asTask.Invoke($null, @($WinRtTask))
      $netTask.Wait(-1) | Out-Null
      $netTask.Result
    }
    [Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime] | Out-Null
    $res = Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync('${safeMsg}')) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])
    Write-Output $res.ToString()
  `;
  const res = await runPowerShell(ps);
  return { verified: res.ok && res.output === "Verified", result: res.output || "Canceled" };
});

// --- Helper for HTTPS requests ---
function httpsRequest(url, options = {}, body = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, options, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          const parsed = data ? JSON.parse(data) : {};
          if (res.statusCode >= 400) {
            reject(new Error(parsed.error?.message || parsed.error_description || `HTTP ${res.statusCode}`));
          } else {
            resolve(parsed);
          }
        } catch {
          if (res.statusCode >= 400) reject(new Error(`HTTP ${res.statusCode}: ${data}`));
          else resolve(data);
        }
      });
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

ipcMain.handle("gdrive:has-config", () => {
  const bundled = getBundledGoogleConfig();
  return Boolean(bundled.clientId);
});

// --- Google Drive OAuth2 Loopback ---
ipcMain.handle("gdrive:auth", async (_event, { clientId, clientSecret }) => {
  const bundled = getBundledGoogleConfig();
  const resolvedClientId = (clientId || bundled.clientId || "").trim();
  const resolvedClientSecret = (clientSecret || bundled.clientSecret || "").trim();
  if (!resolvedClientId) {
    throw new Error("Google OAuth Client ID is not configured yet.");
  }

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, "http://127.0.0.1");
        if (url.pathname !== "/callback") {
          res.writeHead(404);
          res.end();
          return;
        }
        const code = url.searchParams.get("code");
        const error = url.searchParams.get("error");
        if (error || !code) {
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end("<h2>Google Sign-In cancelled or failed.</h2><p>You can close this tab.</p>");
          server.close();
          reject(new Error(error || "No authorization code received"));
          return;
        }

        const redirectUri = `http://127.0.0.1:${server.address().port}/callback`;
        const params = new URLSearchParams({
          code,
          client_id: resolvedClientId,
          client_secret: resolvedClientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        });

        const tokenRes = await httpsRequest(
          "https://oauth2.googleapis.com/token",
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
          },
          params.toString()
        );

        let email = "";
        let name = "";
        try {
          const userInfo = await httpsRequest("https://www.googleapis.com/oauth2/v2/userinfo", {
            headers: { Authorization: `Bearer ${tokenRes.access_token}` },
          });
          email = userInfo.email || "";
          name = userInfo.name || "";
        } catch {}

        res.writeHead(200, { "Content-Type": "text/html" });
        res.end("<h2>Connected to Google Drive!</h2><p>You can close this browser tab and return to MR Transport Ledger.</p>");
        server.close();
        resolve({ ...tokenRes, email, name });
      } catch (err) {
        res.writeHead(500, { "Content-Type": "text/html" });
        res.end(`<h2>Error</h2><p>${err.message}</p>`);
        server.close();
        reject(err);
      }
    });

    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      const redirectUri = `http://127.0.0.1:${port}/callback`;
      const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      authUrl.searchParams.set("client_id", resolvedClientId);
      authUrl.searchParams.set("redirect_uri", redirectUri);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set(
        "scope",
        "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile"
      );
      authUrl.searchParams.set("access_type", "offline");
      authUrl.searchParams.set("prompt", "consent");
      shell.openExternal(authUrl.toString());
    });
  });
});

ipcMain.handle("gdrive:refresh", async (_event, { clientId, clientSecret, refreshToken }) => {
  const bundled = getBundledGoogleConfig();
  const resolvedClientId = (clientId || bundled.clientId || "").trim();
  const resolvedClientSecret = (clientSecret || bundled.clientSecret || "").trim();
  const params = new URLSearchParams({
    client_id: resolvedClientId,
    client_secret: resolvedClientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  return httpsRequest(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    },
    params.toString()
  );
});

ipcMain.handle("gdrive:check-backup", async (_event, { accessToken }) => {
  const existing = await findDriveBackupFile(accessToken);
  return existing ? { found: true, modifiedTime: existing.modifiedTime } : { found: false };
});

async function findDriveBackupFile(accessToken) {
  const q = encodeURIComponent(`name='${BACKUP_FILE_NAME}' and trashed=false`);
  const list = await httpsRequest(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  return list.files?.[0] || null;
}

ipcMain.handle("gdrive:backup", async (_event, { accessToken, jsonString }) => {
  const existing = await findDriveBackupFile(accessToken);
  const boundary = "-------mr_ledger_boundary_" + Date.now();
  const metadata = JSON.stringify({
    name: BACKUP_FILE_NAME,
    mimeType: "application/json",
  });

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${jsonString}\r\n` +
    `--${boundary}--`;

  const uploadUrl = existing
    ? `https://www.googleapis.com/upload/drive/v3/files/${existing.id}?uploadType=multipart`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;

  return httpsRequest(
    uploadUrl,
    {
      method: existing ? "PATCH" : "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
    },
    body
  );
});

ipcMain.handle("gdrive:restore", async (_event, { accessToken }) => {
  const existing = await findDriveBackupFile(accessToken);
  if (!existing) throw new Error("No backup file found in your Google Drive.");
  const raw = await httpsRequest(
    `https://www.googleapis.com/drive/v3/files/${existing.id}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const data = typeof raw === "string" ? JSON.parse(raw) : raw;
  return { ok: true, data, modifiedTime: existing.modifiedTime };
});

// --- App Version & Online Update Check ---
ipcMain.handle("app:get-version", () => app.getVersion());

ipcMain.handle("app:open-external", (_event, url) => {
  if (typeof url === "string" && /^https?:\/\//i.test(url)) {
    return shell.openExternal(url);
  }
});

ipcMain.handle("app:check-update", async (_event, { sourceUrl }) => {
  const currentVersion = app.getVersion();
  if (!sourceUrl || typeof sourceUrl !== "string") {
    return { currentVersion, hasUpdate: false };
  }

  let targetUrl = sourceUrl.trim();
  // Allow shorthand "owner/repo" for GitHub Releases
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(targetUrl)) {
    targetUrl = `https://api.github.com/repos/${targetUrl}/releases/latest`;
  }

  const data = await httpsRequest(targetUrl, {
    headers: { "User-Agent": "MR-Transport-Ledger" },
  });

  const rawTag = String(data.tag_name || data.version || "").replace(/^v/i, "");
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const exeAsset = assets.find((a) => /\.exe$/i.test(String(a?.name || "")));
  const downloadUrl =
    exeAsset?.browser_download_url ||
    data.html_url ||
    data.downloadUrl ||
    data.url ||
    "";
  const notes = String(data.body || data.notes || "");

  return {
    currentVersion,
    latestVersion: rawTag || currentVersion,
    downloadUrl,
    notes,
  };
});

// --- Electron Auto-Updater (1-click in-app download & install) ---
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;

function sendUpdateEvent(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("app:update-event", payload);
  }
}

autoUpdater.on("download-progress", (p) => {
  sendUpdateEvent({ type: "progress", percent: Math.round(p.percent || 0) });
});

autoUpdater.on("update-downloaded", (info) => {
  sendUpdateEvent({ type: "downloaded", version: info?.version || "" });
});

autoUpdater.on("error", (err) => {
  sendUpdateEvent({ type: "error", message: err?.message || "Auto-update error" });
});

ipcMain.handle("app:start-auto-update", async () => {
  if (!app.isPackaged) {
    return { fallback: true, reason: "Auto-update requires installed app." };
  }
  await autoUpdater.checkForUpdates();
  await autoUpdater.downloadUpdate();
  return { ok: true };
});

ipcMain.handle("app:install-auto-update", () => {
  autoUpdater.quitAndInstall(false, true);
});

ipcMain.handle("app:show-notification", (_event, { title, body }) => {
  if (!Notification.isSupported()) return { ok: false, reason: "Notifications not supported" };
  const n = new Notification({
    title: String(title || "MR Transport Ledger"),
    body: String(body || ""),
    icon: path.join(__dirname, process.platform === "win32" ? "icon.ico" : "icon-source.png"),
  });
  n.on("click", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  n.show();
  return { ok: true };
});

if (process.platform === "win32") {
  app.setAppUserModelId("com.mrtransport.ledger");
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
