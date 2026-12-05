import { useEffect, type Dispatch, type SetStateAction } from "react";
import type { DesktopAppState } from "../../contracts/desktop-state";
import type { PiDesktopApi } from "../../contracts/ipc";
import { updateSnapshot } from "./desktop-app-state";

/**
 * Dropping a folder anywhere outside the composer opens it as a workspace. The
 * composer keeps its own drop handling, where drops become attachments.
 */
export function useWorkspaceFolderDrop(
  api: PiDesktopApi | undefined,
  setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>,
): void {
  useEffect(() => {
    if (!api) return undefined;
    const handleDragOver = (event: globalThis.DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    const handleDrop = (event: globalThis.DragEvent) => {
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length === 0) return;
      if ((event.target as HTMLElement | null)?.closest(".composer")) return;
      const first = files[0];
      if (!first) return;
      event.preventDefault();
      const path = api.getPathForFile(first);
      if (!path) return;
      void updateSnapshot(setSnapshot, () => api.addWorkspacePath(path)).catch((error: unknown) => {
        console.error("[renderer] addWorkspacePath failed", error);
      });
    };
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("drop", handleDrop);
    return () => {
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("drop", handleDrop);
    };
  }, [api, setSnapshot]);
}
