import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FileIcon,
  FolderIcon,
  PlusIcon,
  RefreshIcon,
} from "../../ui/icons";
import { useTranslation } from "../../i18n";
import { ancestorDirectoryPaths } from "./file-workbench-state";
import { buildFileTree, filterWorkspaceFiles, type FileTreeNode } from "./file-tree";

/** What a context-menu action applies to: the tree background, a file, or a folder. */
type TreeTarget =
  | { readonly kind: "root" }
  | { readonly kind: "file" | "directory"; readonly path: string; readonly name: string };

interface FileExplorerProps {
  readonly files: readonly string[] | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly selectedPath: string | null;
  readonly onSelect: (path: string) => void;
  readonly onRefresh: () => void;
  readonly onRename: (path: string, nextName: string) => Promise<void>;
  readonly onDelete: (path: string) => Promise<void>;
  readonly onCreate: (
    parentPath: string,
    name: string,
    kind: "file" | "directory",
  ) => Promise<void>;
}

interface ContextMenuState {
  readonly x: number;
  readonly y: number;
  readonly target: TreeTarget;
}

interface RenameState {
  readonly path: string;
  draft: string;
}

interface CreateState {
  readonly parentPath: string;
  readonly kind: "file" | "directory";
  draft: string;
}

export function FileExplorer({
  files,
  loading,
  error,
  selectedPath,
  onSelect,
  onRefresh,
  onRename,
  onDelete,
  onCreate,
}: FileExplorerProps) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [renaming, setRenaming] = useState<RenameState | null>(null);
  const [creating, setCreating] = useState<CreateState | null>(null);
  const filterActive = filter.trim().length > 0;
  const visibleFiles = useMemo(
    () => (files ? filterWorkspaceFiles(files, filter) : []),
    [files, filter],
  );
  const tree = useMemo(() => buildFileTree(visibleFiles), [visibleFiles]);

  useEffect(() => {
    if (!selectedPath) {
      return;
    }
    setExpanded((current) => {
      const next = new Set(current);
      let changed = false;
      for (const directory of ancestorDirectoryPaths(selectedPath)) {
        if (!next.has(directory)) {
          next.add(directory);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [selectedPath]);

  useEffect(() => {
    if (!menu) {
      return undefined;
    }
    const close = () => setMenu(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menu]);

  const openMenu = (event: React.MouseEvent, target: TreeTarget) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, target });
  };
  const toggleDirectory = (path: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };
  const startCreate = (parentPath: string, kind: "file" | "directory") => {
    setMenu(null);
    if (parentPath) setExpanded((current) => new Set(current).add(parentPath));
    setCreating({ parentPath, kind, draft: "" });
  };
  const commitCreate = async () => {
    if (!creating) return;
    const name = creating.draft.trim();
    const { parentPath, kind } = creating;
    setCreating(null);
    if (!name) return;
    await onCreate(parentPath, name, kind);
    if (kind === "file") onSelect(parentPath ? `${parentPath}/${name}` : name);
  };

  const emptyCopy = error
    ? error
    : files === null
      ? "Loading files..."
      : files.length === 0
        ? "No indexed files"
        : visibleFiles.length === 0
          ? "No matching files"
          : null;

  return (
    <section
      className="file-explorer"
      data-testid="file-explorer"
      aria-label="File explorer"
      onContextMenu={(event) => openMenu(event, { kind: "root" })}
    >
      <div className="file-explorer__toolbar">
        <input
          aria-label="Filter files"
          className="file-explorer__filter"
          data-testid="file-workbench-filter"
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter files…"
          type="search"
          value={filter}
        />
        <button
          aria-label={t("fileEditor.newFile")}
          className="icon-button"
          title={t("fileEditor.newFile")}
          type="button"
          onClick={() => startCreate("", "file")}
        >
          <PlusIcon />
        </button>
        <button
          aria-label={t("fileEditor.newFolder")}
          className="icon-button"
          title={t("fileEditor.newFolder")}
          type="button"
          onClick={() => startCreate("", "directory")}
        >
          <FolderIcon />
        </button>
        <button
          aria-label="Refresh"
          className="icon-button"
          disabled={loading}
          onClick={onRefresh}
          type="button"
        >
          <RefreshIcon />
        </button>
      </div>
      {emptyCopy && !creating ? (
        <div className="diff-panel__empty">{emptyCopy}</div>
      ) : (
        <div className="file-workbench__tree" data-testid="file-workbench-tree">
          {creating && creating.parentPath === "" ? (
            <NameInput
              kind={creating.kind}
              value={creating.draft}
              onChange={(draft) =>
                setCreating((current) => (current ? { ...current, draft } : null))
              }
              onCommit={() => {
                commitCreate().catch(() => undefined);
              }}
              onCancel={() => setCreating(null)}
            />
          ) : null}
          {tree.map((node) => (
            <FileTreeRow
              key={node.path || node.name}
              expandAll={filterActive}
              expanded={expanded}
              node={node}
              selectedPath={selectedPath}
              creating={creating}
              renaming={renaming}
              setRenaming={setRenaming}
              onSelect={onSelect}
              onToggleDirectory={toggleDirectory}
              onContextMenu={openMenu}
              onCommitCreate={() => {
                commitCreate().catch(() => undefined);
              }}
              onCancelCreate={() => setCreating(null)}
              onCommitRename={async (path, nextName) => {
                setRenaming(null);
                if (nextName) await onRename(path, nextName);
              }}
              onDraftCreate={(draft) =>
                setCreating((current) => (current ? { ...current, draft } : null))
              }
            />
          ))}
        </div>
      )}
      {menu ? (
        <ContextMenu
          menu={menu}
          onClose={() => setMenu(null)}
          onRename={() => {
            if (menu.target.kind === "root") return;
            setRenaming({ path: menu.target.path, draft: menu.target.name });
            setMenu(null);
          }}
          onDelete={() => {
            if (menu.target.kind === "root") return;
            const { path, name } = menu.target;
            setMenu(null);
            if (window.confirm(t("fileEditor.deleteConfirm", { name }))) {
              onDelete(path).catch(() => undefined);
            }
          }}
          onNewFile={() => startCreate(menu.target.kind === "root" ? "" : menu.target.path, "file")}
          onNewFolder={() =>
            startCreate(menu.target.kind === "root" ? "" : menu.target.path, "directory")
          }
        />
      ) : null}
    </section>
  );
}

function ContextMenu({
  menu,
  onClose,
  onRename,
  onDelete,
  onNewFile,
  onNewFolder,
}: {
  readonly menu: ContextMenuState;
  readonly onClose: () => void;
  readonly onRename: () => void;
  readonly onDelete: () => void;
  readonly onNewFile: () => void;
  readonly onNewFolder: () => void;
}) {
  const { t } = useTranslation();
  const isRoot = menu.target.kind === "root";
  return (
    <div
      className="workspace-menu file-explorer__menu"
      data-testid="file-explorer-menu"
      role="menu"
      style={{ left: menu.x, top: menu.y }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {isRoot || menu.target.kind === "directory" ? (
        <>
          <button className="workspace-menu__item" type="button" onClick={onNewFile}>
            {t("fileEditor.newFile")}
          </button>
          <button className="workspace-menu__item" type="button" onClick={onNewFolder}>
            {t("fileEditor.newFolder")}
          </button>
        </>
      ) : null}
      {isRoot ? null : (
        <>
          <button className="workspace-menu__item" type="button" onClick={onRename}>
            {t("fileEditor.rename")}
          </button>
          <button
            className="workspace-menu__item workspace-menu__item--danger"
            type="button"
            onClick={onDelete}
          >
            {t("fileEditor.delete")}
          </button>
        </>
      )}
      <button className="workspace-menu__item" type="button" onClick={onClose}>
        {t("settings.common.cancel")}
      </button>
    </div>
  );
}

function NameInput({
  kind,
  value,
  onChange,
  onCommit,
  onCancel,
  depth,
}: {
  readonly kind: "file" | "directory";
  readonly value: string;
  readonly onChange: (draft: string) => void;
  readonly onCommit: () => void;
  readonly onCancel: () => void;
  readonly depth?: number;
}) {
  return (
    <input
      autoFocus
      aria-label={kind === "directory" ? "New folder name" : "New file name"}
      className="file-explorer__name-input"
      data-testid="file-explorer-name-input"
      spellCheck={false}
      style={{ "--depth": depth ?? 0 } as CSSProperties}
      value={value}
      onBlur={onCommit}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onCommit();
        } else if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    />
  );
}

function FileTreeRow({
  node,
  expandAll,
  expanded,
  selectedPath,
  creating,
  renaming,
  setRenaming,
  onSelect,
  onToggleDirectory,
  onContextMenu,
  onCommitCreate,
  onCancelCreate,
  onCommitRename,
  onDraftCreate,
}: {
  readonly node: FileTreeNode;
  readonly expandAll: boolean;
  readonly expanded: ReadonlySet<string>;
  readonly selectedPath: string | null;
  readonly creating: CreateState | null;
  readonly renaming: RenameState | null;
  readonly setRenaming: (state: RenameState | null) => void;
  readonly onSelect: (path: string) => void;
  readonly onToggleDirectory: (path: string) => void;
  readonly onContextMenu: (event: React.MouseEvent, target: TreeTarget) => void;
  readonly onCommitCreate: () => void;
  readonly onCancelCreate: () => void;
  readonly onCommitRename: (path: string, nextName: string) => Promise<void>;
  readonly onDraftCreate: (draft: string) => void;
}) {
  const depth = depthFromPath(node.path);
  if (node.kind === "directory") {
    const isExpanded = expandAll || expanded.has(node.path);
    const isCreatingHere = creating?.parentPath === node.path;
    return (
      <div>
        {renaming?.path === node.path ? (
          <NameInput
            depth={depth}
            kind="directory"
            value={renaming.draft}
            onChange={(draft) => setRenaming({ path: node.path, draft })}
            onCommit={() => {
              onCommitRename(node.path, renaming.draft.trim()).catch(() => undefined);
            }}
            onCancel={() => setRenaming(null)}
          />
        ) : (
          <button
            aria-expanded={isExpanded}
            className="file-workbench__tree-row file-workbench__tree-row--dir"
            style={{ "--depth": depth } as CSSProperties}
            type="button"
            onClick={() => onToggleDirectory(node.path)}
            onContextMenu={(event) =>
              onContextMenu(event, { kind: "directory", path: node.path, name: node.name })
            }
          >
            <span className="file-workbench__tree-icon">
              {isExpanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
            </span>
            <span className="file-workbench__tree-icon">
              <FolderIcon />
            </span>
            <span>{node.name}</span>
          </button>
        )}
        {isExpanded || isCreatingHere ? (
          <div>
            {isCreatingHere ? (
              <NameInput
                depth={depth + 1}
                kind={creating.kind}
                value={creating.draft}
                onChange={onDraftCreate}
                onCommit={onCommitCreate}
                onCancel={onCancelCreate}
              />
            ) : null}
            {node.children.map((child) => (
              <FileTreeRow
                key={child.path || child.name}
                expandAll={expandAll}
                expanded={expanded}
                node={child}
                selectedPath={selectedPath}
                creating={creating}
                renaming={renaming}
                setRenaming={setRenaming}
                onSelect={onSelect}
                onToggleDirectory={onToggleDirectory}
                onContextMenu={onContextMenu}
                onCommitCreate={onCommitCreate}
                onCancelCreate={onCancelCreate}
                onCommitRename={onCommitRename}
                onDraftCreate={onDraftCreate}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <FileTreeFileRow
      name={node.name}
      path={node.path}
      selected={selectedPath === node.path}
      renaming={renaming?.path === node.path ? renaming : null}
      setRenaming={setRenaming}
      onSelect={onSelect}
      onContextMenu={onContextMenu}
      onCommitRename={onCommitRename}
    />
  );
}

function FileTreeFileRow({
  name,
  path,
  selected,
  renaming,
  setRenaming,
  onSelect,
  onContextMenu,
  onCommitRename,
}: {
  readonly name: string;
  readonly path: string;
  readonly selected: boolean;
  readonly renaming: RenameState | null;
  readonly setRenaming: (state: RenameState | null) => void;
  readonly onSelect: (path: string) => void;
  readonly onContextMenu: (event: React.MouseEvent, target: TreeTarget) => void;
  readonly onCommitRename: (path: string, nextName: string) => Promise<void>;
}) {
  const rowRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (selected && rowRef.current) {
      scrollIntoContainer(rowRef.current, ".file-workbench__tree");
    }
  }, [selected]);
  if (renaming) {
    return (
      <NameInput
        depth={depthFromPath(path)}
        kind="file"
        value={renaming.draft}
        onChange={(draft) => setRenaming({ path, draft })}
        onCommit={() => {
          onCommitRename(path, renaming.draft.trim()).catch(() => undefined);
        }}
        onCancel={() => setRenaming(null)}
      />
    );
  }
  return (
    <button
      className={`file-workbench__tree-row file-workbench__tree-row--file ${selected ? "file-workbench__tree-row--selected" : ""}`}
      data-file-path={path}
      ref={rowRef}
      style={{ "--depth": depthFromPath(path) } as CSSProperties}
      type="button"
      onClick={() => onSelect(path)}
      onContextMenu={(event) => onContextMenu(event, { kind: "file", path, name })}
    >
      <span className="file-workbench__tree-icon">
        <FileIcon />
      </span>
      <span>{name}</span>
    </button>
  );
}

function depthFromPath(path: string): number {
  return path.split("/").filter(Boolean).length - 1;
}

function scrollIntoContainer(element: HTMLElement, containerSelector: string): void {
  const container = element.closest(containerSelector);
  if (!(container instanceof HTMLElement)) {
    return;
  }
  const elementRect = element.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  if (elementRect.top >= containerRect.top && elementRect.bottom <= containerRect.bottom) {
    return;
  }
  container.scrollTop =
    container.scrollTop + (elementRect.top - containerRect.top) - container.clientHeight / 2;
}
