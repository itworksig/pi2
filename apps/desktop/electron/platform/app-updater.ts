import { app } from "electron";
import type { autoUpdater as AutoUpdaterType, ProgressInfo } from "electron-updater";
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

type AutoUpdater = typeof AutoUpdaterType;

/**
 * In-app updates through electron-updater, reading the GitHub `publish` provider
 * electron-builder writes into the packaged app. A development run and an
 * unsigned build cannot update themselves, so they report `unsupported` and the
 * renderer falls back to the check-on-GitHub flow.
 *
 * electron-updater is imported lazily: an unpackaged run never loads it, and a
 * packaging mistake surfaces as an error state instead of a startup crash.
 */
export function createAppUpdater(host: AppUpdaterHost): AppUpdater {
  const currentVersion = app.getVersion();
  let state: AppUpdateState = app.isPackaged
    ? { status: "idle", currentVersion }
    : { status: "unsupported", currentVersion };
  let availableVersion = "";
  let checkInFlight: Promise<AppUpdateState> | undefined;
  let updaterPromise: Promise<AutoUpdater> | undefined;

  const set = (next: AppUpdateState): void => {
    state = next;
    host.sendState(next);
  };

  const messageOf = (error: unknown): string =>
    error instanceof Error ? error.message : String(error);

  const loadUpdater = (): Promise<AutoUpdater> => {
    updaterPromise ??= import("electron-updater").then((module) => {
      // Under the bundled CJS build the namespace may hold the module on `default`.
      const updater =
        (module as { autoUpdater?: AutoUpdater }).autoUpdater ??
        (module as { default?: { autoUpdater?: AutoUpdater } }).default?.autoUpdater;
      if (!updater) {
        throw new Error("electron-updater did not expose autoUpdater");
      }
      // Manual download: the person chooses when to spend bandwidth and restart.
      updater.autoDownload = false;
      updater.autoInstallOnAppQuit = true;
      updater.on("checking-for-update", () => set({ status: "checking", currentVersion }));
      updater.on("update-available", (info) => {
        availableVersion = info.version;
        set({ status: "available", currentVersion, version: info.version });
      });
      updater.on("update-not-available", () => {
        availableVersion = "";
        set({ status: "up-to-date", currentVersion });
      });
      updater.on("download-progress", (progress: ProgressInfo) =>
        set({
          status: "downloading",
          currentVersion,
          version: availableVersion,
          percent: Math.round(progress.percent),
        }),
      );
      updater.on("update-downloaded", (info) =>
        set({ status: "downloaded", currentVersion, version: info.version }),
      );
      updater.on("error", (error) =>
        set({ status: "error", currentVersion, message: messageOf(error) }),
      );
      return updater;
    });
    return updaterPromise;
  };

  const check = (): Promise<AppUpdateState> => {
    if (!app.isPackaged) return Promise.resolve(state);
    if (checkInFlight) return checkInFlight;
    checkInFlight = loadUpdater()
      .then((updater) => updater.checkForUpdates())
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
      const updater = await loadUpdater();
      await updater.downloadUpdate();
    } catch (error: unknown) {
      set({ status: "error", currentVersion, message: messageOf(error) });
    }
    return state;
  };

  const install = (): void => {
    if (!app.isPackaged) return;
    void loadUpdater()
      .then((updater) => updater.quitAndInstall())
      .catch((error: unknown) => {
        set({ status: "error", currentVersion, message: messageOf(error) });
      });
  };

  return { getState: () => state, check, download, install };
}
