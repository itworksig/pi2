import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateConfiguration } from "app-builder-lib/out/util/config/config.js";
import { DebugLogger } from "builder-util";
import { parseDocument } from "yaml";
import { assertWorkflowActionPolicy, isAction } from "../../../scripts/workflow-action-policy.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(scriptDir, "..", "..", "..");
const linuxPackageCommand = "node scripts/run-electron-builder.mjs --linux --publish never";
const linuxArm64PackageCommand =
  "node scripts/run-electron-builder.mjs --linux --arm64 --publish never";
const linuxDependencies = [
  "libgtk-3-0 | libgtk-3-0t64",
  "libnotify4",
  "libnss3",
  "libxss1",
  "libxtst6",
  "xdg-utils",
  "libatspi2.0-0 | libatspi2.0-0t64",
  "libuuid1",
  "libsecret-1-0",
  "libgbm1",
];

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function parseYaml(relativePath) {
  const filePath = path.join(repoDir, relativePath);
  const document = parseDocument(await readFile(filePath, "utf8"), { uniqueKeys: true });
  if (document.errors.length > 0) {
    throw new Error(
      `${relativePath} is invalid YAML: ${document.errors.map((error) => error.message).join("; ")}`,
    );
  }
  return document.toJS();
}

function stepNamed(job, name) {
  const step = job.steps?.find((candidate) => candidate.name === name);
  assert(step, `Missing workflow step "${name}"`);
  return step;
}

function runText(step) {
  return typeof step.run === "string" ? step.run : "";
}

function validateCiWorkflow(workflow) {
  const versionCheck = stepNamed(workflow.jobs?.typecheck, "Verify release version consistency");
  assert(
    runText(versionCheck).includes("pnpm verify:release-version"),
    "CI must reject drift between product package versions",
  );

  const linuxJob = workflow.jobs?.["desktop-package-linux"];
  assert(
    JSON.stringify(linuxJob?.strategy?.matrix?.include) ===
      JSON.stringify([
        { os: "ubuntu-24.04", platform: "linux" },
        { os: "ubuntu-24.04-arm", platform: "linux-arm64" },
      ]),
    "Linux CI must validate AMD64 and ARM64 on native runners",
  );
  assert(
    runText(stepNamed(linuxJob, "Verify Linux package configuration")).includes(
      "verify:release-config",
    ),
    "Linux package CI must validate release configuration before packaging",
  );
  assert(
    runText(stepNamed(linuxJob, "Package Linux deb and tarball")).includes("run package:linux"),
    "Linux package CI must build the configured deb and tarball targets",
  );
  assert(
    runText(stepNamed(linuxJob, "Verify Linux packages")).includes("verify-linux-release.sh") &&
      runText(stepNamed(linuxJob, "Verify Linux packages")).includes("--install"),
    "Linux package CI must run native archive and install lifecycle verification",
  );

  const packageVerification = stepNamed(linuxJob, "Verify Linux packages");
  const candidateStage = stepNamed(linuxJob, "Stage validated Linux candidate");
  assert(
    runText(candidateStage).includes("release-artifacts.mjs stage"),
    "Linux package CI must validate actual outputs through the candidate manifest helper",
  );

  const candidateUpload = stepNamed(linuxJob, "Upload immutable Linux CI candidate");
  assert(
    isAction(candidateUpload.uses, "actions/upload-artifact"),
    "Linux CI candidate must use upload-artifact",
  );
  assert(
    candidateUpload.with?.path === "apps/desktop/release-candidate/",
    "Linux CI candidate upload must use only the staged file set",
  );
  assert(
    candidateUpload.with?.["if-no-files-found"] === "error",
    "Linux CI candidate upload must fail if staging produced no files",
  );

  const windowsJob = workflow.jobs?.["desktop-package-windows"];
  assert(windowsJob?.["runs-on"] === "windows-latest", "Windows package CI must run on Windows");
  assert(
    runText(stepNamed(windowsJob, "Package Windows directory")).includes("run package:win:dir"),
    "Windows package CI must use the retrying Windows packager",
  );

  const proofUpload = stepNamed(linuxJob, "Upload Linux package proof");
  assert(
    isAction(proofUpload.uses, "actions/upload-artifact") &&
      proofUpload.with?.path === "apps/desktop/release-proof/linux/",
    "Linux CI must retain native package proof logs separately",
  );
  assert(
    Number(candidateUpload.with?.["retention-days"]) >= 14 &&
      Number(proofUpload.with?.["retention-days"]) >= 14,
    "Linux CI package proof must be retained for at least 14 days",
  );
  assert(
    linuxJob.steps.indexOf(packageVerification) < linuxJob.steps.indexOf(candidateStage) &&
      linuxJob.steps.indexOf(candidateStage) < linuxJob.steps.indexOf(candidateUpload),
    "Linux CI must complete native validation before staging and uploading a candidate",
  );
}

function validateBuilderConfig(config, desktopPackage, afterRemoveSource) {
  assert(
    JSON.stringify(config.mac?.target) ===
      JSON.stringify([
        { target: "dmg", arch: "universal" },
        { target: "zip", arch: "universal" },
      ]),
    "macOS must produce Universal DMG and ZIP",
  );
  assert(config.mac?.notarize === true, "electron-builder must notarize the macOS app");
  assert(
    config.dmg?.sign === true,
    "DMG must be signed for Gatekeeper primary-signature verification",
  );
  assert(
    config.win?.signAndEditExecutable === true,
    "Windows packaging must preserve executable icon and version metadata",
  );

  const targets = new Set((config.win?.target ?? []).map(({ target }) => target));
  assert(targets.has("nsis"), "Windows packaging must include NSIS");
  assert(targets.has("portable"), "Windows packaging must include portable");

  const setupName = "${productName}-${version}-${arch}-setup.${ext}";
  const portableName = "${productName}-${version}-${arch}-portable.${ext}";
  assert(config.nsis?.artifactName === setupName, `NSIS artifactName must be ${setupName}`);
  assert(
    config.portable?.artifactName === portableName,
    `portable artifactName must be ${portableName}`,
  );
  assert(
    config.nsis.artifactName !== config.portable.artifactName,
    "NSIS and portable artifacts must not share a filename",
  );

  assert(
    desktopPackage.homepage === "https://github.com/itworksig/pi2",
    "Desktop package metadata must provide the Debian Homepage",
  );
  assert(
    desktopPackage.scripts?.["package:linux"]?.includes(linuxPackageCommand),
    "pnpm Linux packaging must build deb and tarball",
  );
  assert(
    desktopPackage.scripts?.["package:linux-arm64"]?.includes(linuxArm64PackageCommand),
    "pnpm Linux arm64 packaging must build deb and tarball",
  );
  assert(
    desktopPackage.scripts?.["package:linux:dir"]?.includes(
      "node scripts/run-electron-builder.mjs --linux --dir --publish never",
    ),
    "pnpm Linux directory packaging must retry GitHub binary downloads",
  );
  assert(
    desktopPackage.scripts?.["package:win"]?.includes("package-windows.mjs") &&
      desktopPackage.scripts?.["package:win:dir"]?.includes("package-windows.mjs"),
    "pnpm Windows packaging must keep the canonical Windows packager",
  );

  assert(config.linux?.executableName === "pi-gui", "Linux executable name must remain pi-gui");
  assert(
    config.linux?.maintainer === "itworksig <itworksig@users.noreply.github.com>",
    "Linux package maintainer must include an email address",
  );
  assert(
    config.linux?.synopsis === "Codex-style desktop app for the pi coding agent",
    "Linux package synopsis must remain explicit",
  );
  assert(
    JSON.stringify(config.linux?.target) === JSON.stringify(["deb", "tar.gz"]),
    "Linux packaging must produce deb and tar.gz targets",
  );

  assert(
    config.deb?.artifactName === "${productName}_${version}_${arch}.${ext}",
    "Debian artifact naming must remain deterministic",
  );
  assert(config.deb?.packageName === "pi-gui", "Debian package name must remain pi-gui");
  assert(config.deb?.packageCategory === "devel", "Debian Section must remain devel");
  assert(config.deb?.priority === "optional", "Debian Priority must remain optional");
  assert(
    config.deb?.afterRemove === "resources/linux/after-remove.sh",
    "Debian packaging must use the corrected removal hook",
  );
  assert(
    JSON.stringify(config.deb?.depends) === JSON.stringify(linuxDependencies),
    "Debian dependencies must match the validated runtime dependency set",
  );
  assert(
    afterRemoveSource.includes(
      "update-alternatives --remove '${executable}' '/opt/${sanitizedProductName}/${executable}'",
    ) &&
      !afterRemoveSource.includes(
        "update-alternatives --remove '${executable}' '/usr/bin/${executable}'",
      ),
    "Debian removal must unregister the alternatives target, not the link",
  );
}

function validateGithubDownloadRetry(retrySource, packageWindowsSource, runElectronBuilderSource) {
  assert(
    retrySource.includes("cannot resolve https:") &&
      retrySource.includes("github") &&
      retrySource.includes("50[234]"),
    "GitHub download retry must match electron-builder 502/503/504 errors",
  );
  assert(
    runElectronBuilderSource.includes("withGithubDownloadRetry") &&
      runElectronBuilderSource.includes("ELECTRON_BUILDER_CACHE"),
    "electron-builder runner must retry GitHub downloads and keep a local binary cache",
  );
  assert(
    packageWindowsSource.includes('from "./run-electron-builder.mjs"') &&
      packageWindowsSource.includes("runElectronBuilder"),
    "Windows packaging must use the retrying electron-builder runner",
  );
}

function validateReleaseWorkflow(workflow) {
  assert(workflow.permissions?.contents === "read", "Release defaults must be read-only");
  const preflight = workflow.jobs?.["release-preflight"];
  assert(
    runText(stepNamed(preflight, "Verify release tag and product versions")).includes(
      '--tag "$GITHUB_REF_NAME"',
    ),
    "Tag must match product version",
  );
  const build = workflow.jobs?.build;
  assert(build?.needs === "release-preflight", "Builds must wait for preflight");
  assert(
    JSON.stringify(build.strategy?.matrix?.include) ===
      JSON.stringify([
        { platform: "macos", os: "macos-latest" },
        { platform: "linux", os: "ubuntu-24.04" },
        { platform: "linux-arm64", os: "ubuntu-24.04-arm" },
        { platform: "windows", os: "windows-latest" },
      ]),
    "Release must build all four native platform candidates",
  );
  const mac = runText(stepNamed(build, "Package macOS Universal"));
  assert(
    mac.includes("--universal") &&
      mac.includes("for arch in arm64 x86_64") &&
      mac.includes('-verify_arch "$arch"') &&
      mac.includes("test:prod:packaged-existing"),
    "macOS must verify universal binaries and packaged launch",
  );
  assert(
    runText(stepNamed(build, "Verify Windows installers")).includes("-SmokePackages"),
    "Windows must verify installers",
  );
  assert(
    runText(stepNamed(build, "Package Linux deb and tarball")).includes(
      "verify-linux-release.sh --install",
    ),
    "Linux must verify installation on each architecture",
  );
  assert(
    runText(stepNamed(build, "Stage validated artifacts")).includes("release-artifacts.mjs stage"),
    "Builds must stage validated manifests",
  );
  const publish = workflow.jobs?.publish;
  assert(publish?.needs === "build", "Publication must wait for every build");
  assert(
    runText(stepNamed(publish, "Download and verify all platform candidates")).includes(
      "--platform all",
    ),
    "Publication must verify the complete release",
  );
  const release = stepNamed(publish, "Publish complete release");
  assert(
    release.if === "startsWith(github.ref, 'refs/tags/')" &&
      release.with?.fail_on_unmatched_files === true,
    "Only tags may publish a complete file set",
  );
}

const [
  builderConfig,
  ciWorkflow,
  workflow,
  desktopPackageSource,
  afterRemoveSource,
  retrySource,
  packageWindowsSource,
  runElectronBuilderSource,
] = await Promise.all([
  parseYaml("apps/desktop/electron-builder.yml"),
  parseYaml(".github/workflows/ci.yml"),
  parseYaml(".github/workflows/dmg.yml"),
  readFile(path.join(scriptDir, "..", "package.json"), "utf8"),
  readFile(path.join(scriptDir, "..", "resources", "linux", "after-remove.sh"), "utf8"),
  readFile(path.join(scriptDir, "github-download-retry.mjs"), "utf8"),
  readFile(path.join(scriptDir, "package-windows.mjs"), "utf8"),
  readFile(path.join(scriptDir, "run-electron-builder.mjs"), "utf8"),
]);

await assertWorkflowActionPolicy(repoDir);
await validateConfiguration(builderConfig, new DebugLogger(false));
validateBuilderConfig(builderConfig, JSON.parse(desktopPackageSource), afterRemoveSource);
validateCiWorkflow(ciWorkflow);
validateReleaseWorkflow(workflow);
validateGithubDownloadRetry(retrySource, packageWindowsSource, runElectronBuilderSource);
console.log("Release package and workflow configuration are valid.");
