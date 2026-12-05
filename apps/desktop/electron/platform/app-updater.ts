import { app } from "electron";
import { autoUpdater, type ProgressInfo } from "electron-updater";
import type { AppUpdateState } from "../../contracts/ipc";

export interface AppUpdaterHost {
  /** Push a new state to every window; the renderer renders it as-is. */
  readonly sendState: (state: AppUpdateState) => void;
}

export interface AppUpdater {
  getState(): AppUpdateState;
  check(): Promise<AppUpdateState>;
  download(): Promise<AppUpdateState>;
  install(): void;
}

/**
 * In-app updates through electron-updater, reading the GitHub `publish` provider
 * electron-builder writes into the packaged app. A development run and an
 * unsigned build cannot update themselves, so they report `unsupported` and the
 * renderer falls back to the check-on-GitHub flow.
 */
export function createAppUpdater(host: AppUpdaterHost): AppUpdater {
  const currentVersion = app.getVersion();
  let state: AppUpdateState = app.isPackaged
    ? { status: "idle", currentVersion }
    : { status: "unsupported", currentVersion };
  let availableVersion = "";
  let checkInFlight: Promise<AppUpdateState> | undefined;

  const set = (next: AppUpdateState): void => {
    state = next;
    host.sendState(next);
  };

  const messageOf = (error: unknown): string =>
    error instanceof Error ? error.message : String(error);

  if (app.isPackaged) {
    // Manual download: the person chooses when to spend bandwidth and restart.
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on("checking-for-update", () => set({ status: "checking", currentVersion }));
    autoUpdater.on("update-available", (info) => {
      availableVersion = info.version;
      set({ status: "available", currentVersion, version: info.version });
    });
    autoUpdater.on("update-not-available", () => {
      availableVersion = "";
      set({ status: "up-to-date", currentVersion });
    });
    autoUpdater.on("download-progress", (progress: ProgressInfo) =>
      set({
        status: "downloading",
        currentVersion,
        version: availableVersion,
        percent: Math.round(progress.percent),
      }),
    );
    autoUpdater.on("update-downloaded", (info) =>
      set({ status: "downloaded", currentVersion, version: info.version }),
    );
    autoUpdater.on("error", (error) =>
      set({ status: "error", currentVersion, message: messageOf(error) }),
    );
  }

  const check = (): Promise<AppUpdateState> => {
    if (!app.isPackaged) return Promise.resolve(state);
    if (checkInFlight) return checkInFlight;
    checkInFlight = autoUpdater
      .checkForUpdates()
      .then(() => state)
      .catch((error: unknown) => {
        set({ status: "error", currentVersion, message: messageOf(error) });
        return state;
      })
      .finally(() => {
        checkInFlight = undefined;
      });
    return checkInFlight;
  };

  const download = async (): Promise<AppUpdateState> => {
    if (!app.isPackaged) return state;
    try {
      await autoUpdater.downloadUpdate();
    } catch (error: unknown) {
      set({ status: "error", currentVersion, message: messageOf(error) });
    }
    return state;
  };

  const install = (): void => {
    if (!app.isPackaged) return;
    autoUpdater.quitAndInstall();
  };

  return { getState: () => state, check, download, install };
}
