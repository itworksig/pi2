import { copyFile, rename } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);

export default async function prepareMacosPackage(context) {
  if (context.electronPlatformName !== "darwin") return;
  const arch = { 1: "x64", 3: "arm64" }[context.arch];
  if (!arch) throw new Error(`Unsupported macOS package architecture: ${context.arch}`);

  // esbuild's install script replaces its CLI with the host binary. Like node-pty's
  // rebuild, prepare the matching slice before each input app is archived.
  const esbuildDir = path.dirname(require.resolve("esbuild/package.json"));
  const binary = require.resolve(`@esbuild/darwin-${arch}/bin/esbuild`);
  const target = path.join(esbuildDir, "bin", "esbuild");
  const temporary = `${target}.package-${process.pid}`;
  await copyFile(binary, temporary);
  // Break the install-time hard link without overwriting the original prebuild.
  await rename(temporary, target);
}
