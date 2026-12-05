import { useEffect, useState } from "react";
import type { AppUpdateState, PiDesktopApi } from "../../../contracts/ipc";
import { useTranslation } from "../../i18n";
import { SettingsGroup, SettingsRow } from "./settings-utils";

/**
 * In-app updates. Packaged builds download and install through electron-updater;
 * a development run reports `unsupported` and points at the GitHub releases.
 */
export function SettingsUpdatesSection({ api }: { readonly api: PiDesktopApi }) {
  const { t } = useTranslation();
  const [state, setState] = useState<AppUpdateState | undefined>(undefined);

  useEffect(() => {
    let active = true;
    void api
      .getUpdateState()
      .then((next) => {
        if (active) setState(next);
      })
      .catch((error: unknown) => {
        console.error("[renderer] getUpdateState failed", error);
      });
    const unsubscribe = api.onUpdateStateChanged((next) => setState(next));
    return () => {
      active = false;
      unsubscribe();
    };
  }, [api]);

  const busy = state?.status === "checking" || state?.status === "downloading";
  const description = (() => {
    switch (state?.status) {
      case "unsupported":
        return t("settings.updates.unsupported");
      case "checking":
        return t("settings.updates.checking");
      case "up-to-date":
        return t("settings.updates.upToDate");
      case "available":
        return t("settings.updates.available", { version: state.version });
      case "downloading":
        return t("settings.updates.downloading", { percent: state.percent });
      case "downloaded":
        return t("settings.updates.downloaded", { version: state.version });
      case "error":
        return t("settings.updates.error", { message: state.message });
      default:
        return t("settings.updates.description");
    }
  })();

  return (
    <SettingsGroup title={t("settings.updates.title")}>
      <SettingsRow
        title={
          state
            ? t("settings.updates.current", { version: state.currentVersion })
            : t("settings.updates.title")
        }
        description={description}
      >
        {state?.status === "downloaded" ? (
          <button
            className="button button--primary"
            data-testid="update-install"
            type="button"
            onClick={() =>
              void api.installUpdate().catch((error: unknown) => {
                console.error("[renderer] installUpdate failed", error);
              })
            }
          >
            {t("settings.updates.install")}
          </button>
        ) : state?.status === "available" ? (
          <button
            className="button button--primary"
            data-testid="update-download"
            type="button"
            onClick={() =>
              void api.downloadUpdate().catch((error: unknown) => {
                console.error("[renderer] downloadUpdate failed", error);
              })
            }
          >
            {t("settings.updates.download")}
          </button>
        ) : (
          <button
            className="button button--secondary"
            data-testid="update-check"
            type="button"
            disabled={busy || state?.status === "unsupported"}
            onClick={() =>
              void api.checkForUpdates().catch((error: unknown) => {
                console.error("[renderer] checkForUpdates failed", error);
              })
            }
          >
            {state?.status === "checking"
              ? t("settings.updates.checking")
              : t("settings.updates.check")}
          </button>
        )}
      </SettingsRow>
    </SettingsGroup>
  );
}
