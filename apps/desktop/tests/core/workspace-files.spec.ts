import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  createNamedThread,
  launchDesktop,
  selectSidePanel,
  makeUserDataDir,
  makeWorkspace,
  TINY_PNG_BASE64,
} from "../helpers/electron-app";

async function expectConversationFileExplorerSplit(window: Page): Promise<void> {
  const conversation = window.locator(".canvas--thread");
  const editor = window.getByTestId("file-editor");
  const explorer = window.getByTestId("file-explorer");
  await expect(conversation).toBeVisible();
  await expect(editor).toBeVisible();
  await expect(explorer).toBeVisible();

  const conversationBox = await conversation.boundingBox();
  const editorBox = await editor.boundingBox();
  const explorerBox = await explorer.boundingBox();
  expect(conversationBox).not.toBeNull();
  expect(editorBox).not.toBeNull();
  expect(explorerBox).not.toBeNull();
  if (!conversationBox || !editorBox || !explorerBox) {
    throw new Error("Expected conversation, editor, and explorer boxes");
  }

  expect(conversationBox.x + conversationBox.width).toBeLessThanOrEqual(editorBox.x + 2);
  expect(editorBox.x + editorBox.width).toBeLessThanOrEqual(explorerBox.x + 2);
  expect(Math.abs(editorBox.y - explorerBox.y)).toBeLessThan(8);
  await expect(window.locator(".diff-panel")).toHaveCount(0);
}

test("Files workbench puts the explorer to the right of an open file pane", async () => {
  test.setTimeout(45_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("plain-files-workspace");
  await mkdir(join(workspacePath, "src"), { recursive: true });
  await writeFile(join(workspacePath, "src", "app.ts"), "export const ready = true;\n", "utf8");

  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Plain folder files");
    await selectSidePanel(window, "Files");

    const workbench = window.getByTestId("file-workbench");
    await expect(workbench).toBeVisible();
    await expect(window.locator(".diff-panel")).toHaveCount(0);
    await expect(window.getByTestId("file-workbench-filter")).toHaveAttribute(
      "placeholder",
      "Filter files…",
    );
    await expectConversationFileExplorerSplit(window);

    const tree = window.getByTestId("file-workbench-tree");
    await expect(
      tree.locator('.file-workbench__tree-row--file[data-file-path="README.md"]'),
    ).toBeVisible();
    await expect(
      tree.locator('.file-workbench__tree-row--file[data-file-path="src/app.ts"]'),
    ).toHaveCount(0);

    await tree.locator(".file-workbench__tree-row--dir", { hasText: "src" }).click();
    await expect(
      tree.locator('.file-workbench__tree-row--file[data-file-path="src/app.ts"]'),
    ).toBeVisible();
    await tree.locator('.file-workbench__tree-row--file[data-file-path="src/app.ts"]').click();

    const editor = window.getByTestId("file-editor");
    await expect(editor.getByTestId("file-workbench-tab")).toContainText("app.ts");
    await expect(editor.getByTestId("file-editor-breadcrumb")).toContainText("src");
    await expect(editor.getByTestId("file-workbench-preview")).toContainText("export const ready");
    await expect(
      window.getByTestId("file-explorer").getByTestId("file-workbench-preview"),
    ).toHaveCount(0);

    await window.getByTestId("file-workbench-filter").fill("app.ts");
    await expect(
      tree.locator('.file-workbench__tree-row--file[data-file-path="README.md"]'),
    ).toHaveCount(0);
    await expect(
      tree.locator('.file-workbench__tree-row--file[data-file-path="src/app.ts"]'),
    ).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("Files explorer drops the previous workspace tree after a folder switch", async () => {
  test.setTimeout(45_000);
  const userDataDir = await makeUserDataDir();
  const alphaPath = await makeWorkspace("alpha-files-workspace");
  const bravoPath = await makeWorkspace("bravo-files-workspace");
  await writeFile(join(alphaPath, "alpha-only.md"), "# alpha\n", "utf8");
  await writeFile(join(bravoPath, "bravo-only.md"), "# bravo\n", "utf8");

  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [alphaPath, bravoPath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Alpha files", { workspaceName: "alpha-files-workspace" });
    await createNamedThread(window, "Bravo files", { workspaceName: "bravo-files-workspace" });
    await window.locator(".session-row__select", { hasText: "Alpha files" }).click();
    await selectSidePanel(window, "Files");
    const tree = window.getByTestId("file-workbench-tree");
    await expect(
      tree.locator('.file-workbench__tree-row--file[data-file-path="alpha-only.md"]'),
    ).toBeVisible();
    await expect(
      tree.locator('.file-workbench__tree-row--file[data-file-path="bravo-only.md"]'),
    ).toHaveCount(0);

    await window.locator(".session-row__select", { hasText: "Bravo files" }).click();
    const workbench = window.getByTestId("file-workbench");
    if ((await workbench.count()) === 0) {
      await selectSidePanel(window, "Files");
    }
    await expect(workbench).toBeVisible();
    await expect(
      workbench.locator('.file-workbench__tree-row--file[data-file-path="bravo-only.md"]'),
    ).toBeVisible();
    await expect(
      workbench.locator('.file-workbench__tree-row--file[data-file-path="alpha-only.md"]'),
    ).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("Files previews images and video instead of showing them as binary", async () => {
  test.setTimeout(45_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("media-preview-workspace");
  await writeFile(join(workspacePath, "pic.png"), Buffer.from(TINY_PNG_BASE64, "base64"));
  await writeFile(join(workspacePath, "clip.mp4"), Buffer.from([0, 0, 0, 24, 102, 116, 121, 112]));

  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Media preview");
    await selectSidePanel(window, "Files");

    const tree = window.getByTestId("file-workbench-tree");
    await tree.locator('.file-workbench__tree-row--file[data-file-path="pic.png"]').click();
    const media = window.getByTestId("file-editor-media");
    await expect(media).toHaveAttribute("data-media-kind", "image");
    // The image streams over pi-gui-file:// and actually decodes.
    await expect
      .poll(() =>
        media.locator("img").evaluate((element) => {
          const image = element as HTMLImageElement;
          return image.complete && image.naturalWidth > 0;
        }),
      )
      .toBe(true);

    await tree.locator('.file-workbench__tree-row--file[data-file-path="clip.mp4"]').click();
    await expect(window.getByTestId("file-editor-media")).toHaveAttribute(
      "data-media-kind",
      "video",
    );
    await expect(window.getByTestId("file-editor-media").locator("video")).toHaveCount(1);
  } finally {
    await harness.close();
  }
});

test("file tree context menu renames, creates and trashes entries", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("file-tree-ops-workspace");
  await mkdir(join(workspacePath, "src"), { recursive: true });
  await writeFile(join(workspacePath, "src", "app.ts"), "export const ready = true;\n", "utf8");

  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "File tree ops");
    await selectSidePanel(window, "Files");
    const tree = window.getByTestId("file-workbench-tree");
    await tree.locator(".file-workbench__tree-row--dir", { hasText: "src" }).click();

    // Rename src/app.ts -> src/main.ts.
    await tree.locator('.file-workbench__tree-row--file[data-file-path="src/app.ts"]').click({
      button: "right",
    });
    await window.getByTestId("file-explorer-menu").getByRole("button", { name: "Rename" }).click();
    const renameInput = window.getByTestId("file-explorer-name-input");
    await renameInput.fill("main.ts");
    await renameInput.press("Enter");
    await expect(
      tree.locator('.file-workbench__tree-row--file[data-file-path="src/main.ts"]'),
    ).toBeVisible();

    // New file at the workspace root, from the toolbar button.
    await window.getByRole("button", { name: "New file", exact: true }).click();
    const createInput = window.getByTestId("file-explorer-name-input");
    await createInput.fill("notes.md");
    await createInput.press("Enter");
    await expect(
      tree.locator('.file-workbench__tree-row--file[data-file-path="notes.md"]'),
    ).toBeVisible();

    // Delete it (moved to the trash after the confirm).
    await tree.locator('.file-workbench__tree-row--file[data-file-path="notes.md"]').click({
      button: "right",
    });
    const accept = window.waitForEvent("dialog").then((dialog) => dialog.accept());
    await Promise.all([
      window.getByTestId("file-explorer-menu").getByRole("button", { name: "Delete" }).click(),
      accept,
    ]);
    await expect(
      tree.locator('.file-workbench__tree-row--file[data-file-path="notes.md"]'),
    ).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
