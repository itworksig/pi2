import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(scriptDir, "..");
const outputDir = path.join(desktopDir, "build", "native");
const helpers = [
  {
    sourcePath: path.join(desktopDir, "resources", "notification-status-helper.swift"),
    outputPath: path.join(outputDir, "pi-gui-notification-status-helper"),
  },
];

if (process.platform !== "darwin") {
  console.log("Skipping notification status helper build outside macOS.");
  process.exit(0);
}

await mkdir(outputDir, { recursive: true });
for (const helper of helpers) {
  const slices = [];
  for (const arch of ["arm64", "x86_64"]) {
    const output = `${helper.outputPath}-${arch}`;
    await execFileAsync(
      "xcrun",
      ["swiftc", helper.sourcePath, "-target", `${arch}-apple-macos11.0`, "-O", "-o", output],
      { cwd: desktopDir },
    );
    slices.push(output);
  }
  await execFileAsync("xcrun", ["lipo", "-create", ...slices, "-output", helper.outputPath]);
  console.log(`Built native helper at ${helper.outputPath}`);
}
