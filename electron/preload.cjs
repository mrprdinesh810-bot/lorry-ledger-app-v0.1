const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  isElectron: true,
  dbRead: () => ipcRenderer.invoke("db:read"),
  dbWrite: (data) => ipcRenderer.invoke("db:write", data),
  exportBackup: (jsonString) => ipcRenderer.invoke("backup:export", jsonString),
  importBackup: () => ipcRenderer.invoke("backup:import"),
  chooseBackupFolder: () => ipcRenderer.invoke("backup:choose-folder"),
  writeBackupToFolder: (folderPath, jsonString) =>
    ipcRenderer.invoke("backup:write-to-folder", { folderPath, jsonString }),
  checkWindowsHello: () => ipcRenderer.invoke("auth:check-windows-hello"),
  verifyWindowsHello: (message) =>
    ipcRenderer.invoke("auth:verify-windows-hello", { message }),
  googleDriveAuth: (clientId, clientSecret) =>
    ipcRenderer.invoke("gdrive:auth", { clientId, clientSecret }),
  googleDriveHasConfig: () => ipcRenderer.invoke("gdrive:has-config"),
  googleDriveRefresh: (clientId, clientSecret, refreshToken) =>
    ipcRenderer.invoke("gdrive:refresh", { clientId, clientSecret, refreshToken }),
  googleDriveCheckBackup: (accessToken) =>
    ipcRenderer.invoke("gdrive:check-backup", { accessToken }),
  googleDriveBackup: (accessToken, jsonString) =>
    ipcRenderer.invoke("gdrive:backup", { accessToken, jsonString }),
  googleDriveRestore: (accessToken) =>
    ipcRenderer.invoke("gdrive:restore", { accessToken }),
  getAppVersion: () => ipcRenderer.invoke("app:get-version"),
  checkForUpdates: (sourceUrl) =>
    ipcRenderer.invoke("app:check-update", { sourceUrl }),
  startAutoUpdate: () => ipcRenderer.invoke("app:start-auto-update"),
  installAutoUpdate: () => ipcRenderer.invoke("app:install-auto-update"),
  onUpdateEvent: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on("app:update-event", handler);
    return () => ipcRenderer.removeListener("app:update-event", handler);
  },
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),
  showNotification: (title, body) =>
    ipcRenderer.invoke("app:show-notification", { title, body }),
});
