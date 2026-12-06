import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { WorkspaceRecord, WorktreeRecord } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { FileEditorPane } from "./file-editor-pane";
import { FileExplorer } from "./file-explorer";
import { activateFile, closeFile, openFile, type FileWorkbenchTabs } from "./file-workbench-state";

/** Moves an open tab (and everything under a renamed folder) to its new path. */
function remapTabs(tabs: FileWorkbenchTabs, from: string, to: string): FileWorkbenchTabs {
  const map = (path: string) =>
    path === from ? to : path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : path;
  return {
    ...tabs,
    tabs: tabs.tabs.map(map),
    active: tabs.active ? map(tabs.active) : tabs.active,
    retained: tabs.retained.map(map),
  };
}

/** Drops every open tab at or under a deleted path. */
function removeTabsUnder(tabs: FileWorkbenchTabs, path: string): FileWorkbenchTabs {
  const under = (candidate: string) => candidate === path || candidate.startsWith(`${path}/`);
  const nextTabs = tabs.tabs.filter((candidate) => !under(candidate));
  return {
    ...tabs,
    tabs: nextTabs,
    active: tabs.active && under(tabs.active) ? (nextTabs.at(-1) ?? null) : tabs.active,
    retained: tabs.retained.filter((candidate) => !under(candidate)),
  };
}

interface FileWorkbenchProps {
  readonly api: PiDesktopApi;
  readonly workspace: WorkspaceRecord;
  readonly worktree: WorktreeRecord | undefined;
  readonly sessionStatus: string | undefined;
  readonly tabs: FileWorkbenchTabs;
  readonly onTabsChange: Dispatch<SetStateAction<FileWorkbenchTabs>>;
}

export function FileWorkbench({
  api,
  workspace,
  worktree,
  sessionStatus,
  tabs,
  onTabsChange,
}: FileWorkbenchProps) {
  const [files, setFiles] = useState<readonly string[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const refresh = useCallback(
    (options: { readonly force?: boolean } = {}) => {
      const requestId = ++requestIdRef.current;
      setLoading(true);
      setListError(null);
      void api
        .listWorkspaceFiles(workspace.id, { force: options.force ?? false })
        .then((listed) => {
          if (requestIdRef.current !== requestId) {
            return;
          }
          setFiles(listed);
        })
        .catch((error: unknown) => {
          if (requestIdRef.current !== requestId) {
            return;
          }
          console.error("[renderer] listWorkspaceFiles failed", error);
          setListError("Couldn't load files");
        })
        .finally(() => {
          if (requestIdRef.current !== requestId) {
            return;
          }
          setLoading(false);
        });
    },
    [api, workspace.id],
  );

  const prevStatusRef = useRef(sessionStatus);
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = sessionStatus;
    if (prev === "running" && sessionStatus !== "running") {
      refresh({ force: true });
    }
  }, [refresh, sessionStatus]);

  useEffect(() => {
    setFiles(null);
    setListError(null);
    refresh();
    return () => {
      requestIdRef.current += 1;
    };
  }, [refresh]);

  return (
    <section
      className="side-panel file-workbench file-workbench--split"
      data-testid="file-workbench"
    >
      <FileEditorPane
        api={api}
        tabs={tabs}
        worktree={worktree}
        workspace={workspace}
        onActivate={(path) => onTabsChange((current) => activateFile(current, path))}
        onClose={(path) => onTabsChange((current) => closeFile(current, path))}
      />
      <FileExplorer
        error={listError}
        files={files}
        loading={loading}
        selectedPath={tabs.active}
        onRefresh={() => refresh({ force: true })}
        onSelect={(path) => onTabsChange((current) => openFile(current, path))}
        onRename={async (path, nextName) => {
          try {
            await api.renameWorkspaceEntry(workspace.id, path, nextName);
            const nextPath = path.includes("/")
              ? `${path.slice(0, path.lastIndexOf("/") + 1)}${nextName}`
              : nextName;
            onTabsChange((current) => remapTabs(current, path, nextPath));
            refresh({ force: true });
          } catch (error: unknown) {
            setListError(error instanceof Error ? error.message : "Rename failed");
          }
        }}
        onDelete={async (path) => {
          try {
            await api.deleteWorkspaceEntry(workspace.id, path);
            onTabsChange((current) => removeTabsUnder(current, path));
            refresh({ force: true });
          } catch (error: unknown) {
            setListError(error instanceof Error ? error.message : "Delete failed");
          }
        }}
        onCreate={async (parentPath, name, kind) => {
          try {
            await api.createWorkspaceEntry(workspace.id, parentPath, name, kind);
            refresh({ force: true });
          } catch (error: unknown) {
            setListError(error instanceof Error ? error.message : "Create failed");
          }
        }}
      />
    </section>
  );
}
