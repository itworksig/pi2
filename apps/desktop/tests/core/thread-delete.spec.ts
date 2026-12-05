import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
} from "../helpers/electron-app";
import { sessionFilePathFromCatalog } from "../helpers/session-file";

/**
 * Deletion is the only thread action that removes history from disk, so prove
 * both the confirmed path (row, catalog entry and transcript file all go) and
 * the cancelled path (nothing changes) on the real Electron surface.
 */
test("deleting a thread from the row menu removes the thread and its transcript", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("thread-delete-workspace");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Thread one");
    await createNamedThread(window, "Thread two");
    await expect(window.locator(".chat-header__title")).toHaveText("Thread two");

    const state = await getDesktopState(window);
    const target = state.workspaces
      .flatMap((workspace) =>
        workspace.sessions.map((session) => ({ workspaceId: workspace.id, session })),
      )
      .find((entry) => entry.session.title === "Thread one");
    expect(target).toBeDefined();
    const sessionRef = { workspaceId: target!.workspaceId, sessionId: target!.session.id };
    const sessionFile = await sessionFilePathFromCatalog(userDataDir, sessionRef);
    expect(existsSync(sessionFile)).toBe(true);

    const row = window.locator(".session-row").filter({ hasText: "Thread one" }).first();
    await row.click({ button: "right" });
    const accept = window.waitForEvent("dialog").then((dialog) => dialog.accept());
    await Promise.all([
      row.getByRole("menu").locator('[data-thread-action="delete-thread"]').click(),
      accept,
    ]);

    await expect(window.locator(".session-row").filter({ hasText: "Thread one" })).toHaveCount(0);
    // Deleting a background thread leaves the open thread where it was.
    await expect(window.locator(".chat-header__title")).toHaveText("Thread two");

    await expect
      .poll(async () => {
        const latest = await getDesktopState(window);
        return latest.workspaces.some((workspace) =>
          workspace.sessions.some((session) => session.id === sessionRef.sessionId),
        );
      })
      .toBe(false);
    await expect.poll(() => existsSync(sessionFile)).toBe(false);
  } finally {
    await harness.close();
  }
});

test("cancelling the delete confirmation keeps the thread and its transcript", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("thread-delete-cancel-workspace");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Thread one");
    await createNamedThread(window, "Thread two");

    const state = await getDesktopState(window);
    const target = state.workspaces
      .flatMap((workspace) =>
        workspace.sessions.map((session) => ({ workspaceId: workspace.id, session })),
      )
      .find((entry) => entry.session.title === "Thread one");
    expect(target).toBeDefined();
    const sessionRef = { workspaceId: target!.workspaceId, sessionId: target!.session.id };
    const sessionFile = await sessionFilePathFromCatalog(userDataDir, sessionRef);

    const row = window.locator(".session-row").filter({ hasText: "Thread one" }).first();
    await row.click({ button: "right" });
    const dismiss = window.waitForEvent("dialog").then((dialog) => dialog.dismiss());
    await Promise.all([
      row.getByRole("menu").locator('[data-thread-action="delete-thread"]').click(),
      dismiss,
    ]);

    await expect(window.locator(".session-row").filter({ hasText: "Thread one" })).toHaveCount(1);
    expect(existsSync(sessionFile)).toBe(true);
    const latest = await getDesktopState(window);
    expect(
      latest.workspaces.some((workspace) =>
        workspace.sessions.some((session) => session.id === sessionRef.sessionId),
      ),
    ).toBe(true);
  } finally {
    await harness.close();
  }
});
