import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(desktopDir, "..", "..");

const PLIST_BUDDY = "/usr/libexec/PlistBuddy";
const LSRESISTER =
  "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
const BRAND = "pi2";
const BRAND_BUNDLE_ID = "com.pi2.dev";
const BRANDED_EXECUTABLE = `${BRAND}.app/Contents/MacOS/Electron`;

function readPlistValue(plist, key) {
  try {
    return execFileSync(PLIST_BUDDY, ["-c", `Print :${key}`, plist], { encoding: "utf8" }).trim();
  } catch {
    return undefined;
  }
}

function setPlistValue(plist, key, value) {
  try {
    execFileSync(PLIST_BUDDY, ["-c", `Set :${key} ${value}`, plist]);
  } catch {
    execFileSync(PLIST_BUDDY, ["-c", `Add :${key} string ${value}`, plist]);
  }
}

/**
 * Dev-only: give the Electron binary a branded macOS bundle so the dock shows
 * "pi2" and this app's icon from launch, instead of the generic Electron name
 * and icon (and the flash between them).
 *
 * A renamed bundle with its own identifier is required: macOS caches an app's
 * dock name/icon under its bundle id, so editing the shared `Electron.app`
 * in place never takes effect. Rewrites `node_modules`, which a reinstall
 * resets; the dev script re-applies it every run.
 *
 * Returns true when it (re)branded the bundle, false when already done or N/A.
 */
export function brandDevElectron() {
  if (process.platform !== "darwin") {
    return false;
  }
  const distDir = path.join(repoRoot, "node_modules", "electron", "dist");
  const sourceApp = path.join(distDir, "Electron.app");
  const brandedApp = path.join(distDir, `${BRAND}.app`);
  const pathFile = path.join(repoRoot, "node_modules", "electron", "path.txt");
  const sourceIcon = path.join(desktopDir, "resources", "icon.icns");
  if (!existsSync(sourceApp) || !existsSync(sourceIcon)) {
    return false;
  }
  if (
    existsSync(brandedApp) &&
    existsSync(pathFile) &&
    readFileSync(pathFile, "utf8").trim() === BRANDED_EXECUTABLE
  ) {
    return false;
  }

  cpSync(sourceApp, brandedApp, { recursive: true, verbatimSymlinks: true });
  const plist = path.join(brandedApp, "Contents", "Info.plist");
  setPlistValue(plist, "CFBundleName", BRAND);
  setPlistValue(plist, "CFBundleDisplayName", BRAND);
  setPlistValue(plist, "CFBundleIdentifier", BRAND_BUNDLE_ID);
  cpSync(sourceIcon, path.join(brandedApp, "Contents", "Resources", "electron.icns"));

  // Point the `electron` package at the branded bundle.
  writeFileSync(pathFile, BRANDED_EXECUTABLE);

  // Editing the bundle invalidates its signature; re-sign ad-hoc so macOS still
  // launches it, and clear quarantine so Gatekeeper does not block dev runs.
  try {
    execFileSync("xattr", ["-cr", brandedApp], { stdio: "ignore" });
  } catch {
    // Ignore: no extended attributes is fine.
  }
  try {
    execFileSync("codesign", ["--force", "--deep", "--sign", "-", brandedApp], { stdio: "ignore" });
  } catch {
    // Ignore: a failure only affects dev cosmetics.
  }
  // Re-register with LaunchServices so the dock picks up the new name and icon.
  try {
    execFileSync(LSRESISTER, ["-f", brandedApp], { stdio: "ignore" });
  } catch {
    // Ignore: registration is a cache hint.
  }
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const branded = brandDevElectron();
  process.stdout.write(
    branded ? `Branded the dev Electron bundle as ${BRAND}.\n` : "Skipped dev Electron branding.\n",
  );
}
