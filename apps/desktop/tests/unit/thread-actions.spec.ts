import { expect, test } from "@playwright/test";
import type { SessionRecord } from "../../contracts/desktop-state";
import { translatorFor } from "../../src/i18n/translate";
import {
  buildThreadActions,
  type ThreadActionHandlers,
} from "../../src/features/threads/thread-actions";

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: "session-1",
    title: "Thread",
    updatedAt: "2026-09-23T00:00:00.000Z",
    preview: "",
    status: "idle",
    hasUnseenUpdate: false,
    ...overrides,
  };
}

function handlers(
  platform: NodeJS.Platform,
  scheduled = false,
): ThreadActionHandlers & { readonly calls: string[] } {
  const calls: string[] = [];
  const record = (name: string) => () => {
    calls.push(name);
  };
  return {
    calls,
    platform,
    t: translatorFor("en"),
    hasScheduledTask: () => scheduled,
    startRename: record("rename"),
    setPinned: (_subject, pinned) => calls.push(`pin:${pinned}`),
    archive: record("archive"),
    restore: record("restore"),
    markRead: record("mark-read"),
    openScheduledTask: record("scheduled"),
    copySessionId: record("copy"),
    deleteThread: record("delete"),
  };
}

function titles(actions: readonly { readonly title: string }[]): string[] {
  return actions.map((action) => action.title);
}

test("an open thread lists rename, pin, archive, scheduled task, copy and delete with shortcut hints", () => {
  const actions = buildThreadActions({ workspaceId: "ws", session: session() }, handlers("darwin"));
  expect(titles(actions)).toEqual([
    "Rename thread",
    "Pin thread",
    "Archive thread",
    "Add scheduled task…",
    "Copy session ID",
    "Delete thread",
  ]);
  expect(actions.find((action) => action.id === "delete-thread")?.danger).toBe(true);
  expect(actions.find((action) => action.id === "rename-thread")?.hint).toBe("⇧⌘R");
  expect(actions.find((action) => action.id === "archive-thread")?.hint).toBe("⇧⌘A");
  const linux = buildThreadActions({ workspaceId: "ws", session: session() }, handlers("linux"));
  expect(linux.find((action) => action.id === "archive-thread")?.hint).toBe("Ctrl+Shift+A");
});

test("state changes the list: pinned, unseen, scheduled and archived threads", () => {
  const recorder = handlers("linux", true);
  const actions = buildThreadActions(
    { workspaceId: "ws", session: session({ pinnedAt: "x", hasUnseenUpdate: true }) },
    recorder,
  );
  expect(titles(actions)).toEqual([
    "Rename thread",
    "Unpin thread",
    "Archive thread",
    "Mark as read",
    "Edit scheduled task…",
    "Copy session ID",
    "Delete thread",
  ]);
  actions.find((action) => action.id === "pin-thread")?.run();
  expect(recorder.calls).toEqual(["pin:false"]);

  const archived = buildThreadActions(
    { workspaceId: "ws", session: session({ archivedAt: "x" }) },
    handlers("linux"),
  );
  expect(titles(archived)).toEqual([
    "Rename thread",
    "Restore thread",
    "Add scheduled task…",
    "Copy session ID",
    "Delete thread",
  ]);
  expect(archived.some((action) => action.id === "archive-thread")).toBe(false);
});

test("the menu copy follows the active locale", () => {
  const chineseHandlers = { ...handlers("linux"), t: translatorFor("zh-CN") };
  const actions = buildThreadActions({ workspaceId: "ws", session: session() }, chineseHandlers);
  expect(titles(actions)).toContain("删除会话");
  expect(titles(actions)).not.toContain("Delete thread");
});
