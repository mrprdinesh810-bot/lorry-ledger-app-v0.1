export type PlatformType = "electron" | "android" | "web";

export interface PlatformBackupFile {
  name: string;
  content: string;
}

export interface PlatformPickedFile {
  name: string;
  mimeType?: string;
  /** UTF-8 text for .csv/.txt or base64/ArrayBuffer for .xlsx/.xls */
  data: ArrayBuffer;
}

export interface NotificationScheduleItem {
  id: number;
  title: string;
  body: string;
  /** Local ISO date/time when the notification should fire */
  at: Date;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  downloadUrl: string;
  sha256Url?: string;
  notes: string;
  hasUpdate: boolean;
}

export interface UpdateProgressEvent {
  type: "progress" | "downloaded" | "error";
  percent?: number;
  version?: string;
  message?: string;
}

export interface PlatformAdapter {
  readonly type: PlatformType;

  storage: {
    /**
     * Reads the persisted database.
     * Returns `null` ONLY when no database file exists yet (first launch).
     * Throws an Error if the existing database cannot be read or parsed.
     */
    readDb(): Promise<unknown | null>;
    /**
     * Atomically writes the database. Throws on failure.
     */
    writeDb(data: unknown): Promise<void>;
  };

  files: {
    exportJsonBackup(jsonString: string, filename: string): Promise<{ canceled?: boolean; path?: string }>;
    importJsonBackup(): Promise<{ canceled?: boolean; text?: string; name?: string }>;
    saveAndShareXlsx(bytes: Uint8Array, filename: string): Promise<{ shared?: boolean; path?: string }>;
    pickLedgerFile(): Promise<PlatformPickedFile | null>;
    chooseBackupFolder?(): Promise<{ canceled?: boolean; folderPath?: string }>;
    writeBackupToFolder?(folderPath: string, filename: string, jsonString: string): Promise<{ path?: string }>;
  };

  biometrics: {
    isAvailable(): Promise<boolean>;
    verify(reason: string): Promise<boolean>;
  };

  secureStorage: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    remove(key: string): Promise<void>;
  };

  notifications: {
    requestPermission(): Promise<boolean>;
    showNow(title: string, body: string): Promise<void>;
    schedule(items: NotificationScheduleItem[]): Promise<void>;
    cancelAll(): Promise<void>;
  };

  privacy: {
    setScreenPrivacy(enabled: boolean): Promise<void>;
  };

  updates: {
    getAppVersion(): Promise<string>;
    checkForUpdates(sourceUrl: string): Promise<UpdateCheckResult | null>;
    startAutoUpdate?(downloadUrl?: string, sha256Url?: string): Promise<{ fallback?: boolean; reason?: string; ok?: boolean }>;
    installAutoUpdate?(): Promise<void>;
    onUpdateEvent?(cb: (ev: UpdateProgressEvent) => void): () => void;
    openExternal(url: string): Promise<void>;
  };

  lifecycle: {
    onBackground(cb: () => void): () => void;
    onBackButton(cb: () => boolean): () => void;
  };
}
