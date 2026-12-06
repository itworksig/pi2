# pi2

pi2 是面向 [pi](https://github.com/earendil-works/pi) 编码智能体的桌面应用：在多个会话中并行运行智能体，审阅每一处改动，并在同一个窗口内完成终端操作与交付。

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Latest release](https://img.shields.io/github/v/release/itworksig/pi2?include_prereleases&label=release)](https://github.com/itworksig/pi2/releases)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey.svg)](#安装)

pi2 是 [`@earendil-works/pi-coding-agent`](https://www.npmjs.com/package/@earendil-works/pi-coding-agent) 的桌面外壳，而非另一套智能体：会话、模型、认证与工具全部经由 pi 本身运行。你在 pi CLI 中配置的一切——凭据、技能、扩展、会话记录——都会被 pi2 直接沿用。

## 特性

**并行会话。** 每个任务拥有独立的会话，可在当前检出目录或新的 git 工作树中启动；一个任务运行时可继续开始下一个。侧栏呈现每个会话的状态，并支持置顶、按时间或工作区分组、归档与删除。

**改动审阅。** 审阅面板展示智能体的每一处改动：与未提交状态、分支基线或单轮结果对比，并按文件暂存或取消暂存。

**终端与文件。** 对话旁的工作台提供终端、文件浏览与编辑、审阅面板以及各任务独立的工作树，每个任务保留自己的布局。

**命令面板。** 通过键盘即可搜索会话、工作区与操作，跳转到任意文件，或切换终端与审阅视图。

**按需扩展。** 定时任务让 pi 按计划重跑提示词（应用运行期间在本机执行）；pi 的技能与扩展可在设置中统一管理，桌面扩展可接入自己的工作台标签页。

**自由选择模型。** 支持 OAuth 登录、API 密钥或自定义端点，并可针对每个会话选择模型与推理强度。

**派生与回溯。** 从任意一条消息派生会话，并借助 `/tree` 在会话树中导航。

**系统集成。** 后台任务完成、失败或需要输入时发送通知；提供浅色、深色主题与多种配色预设。

## 安装

前往 [Releases](https://github.com/itworksig/pi2/releases) 下载对应平台的安装包：

当前版本：**1.1.1**。

| 平台    | 架构                             | 下载文件                                                 |
| ------- | -------------------------------- | -------------------------------------------------------- |
| macOS   | Universal：Apple Silicon + Intel | `pi2-1.1.1-universal.dmg` / `.zip`                       |
| Linux   | AMD64（x64）                     | `pi2_1.1.1_amd64.deb` / `pi2-1.1.1-x64.tar.gz`           |
| Linux   | ARM64                            | `pi2_1.1.1_arm64.deb` / `pi2-1.1.1-arm64.tar.gz`         |
| Windows | x64                              | `pi2-1.1.1-x64-setup.exe` / `pi2-1.1.1-x64-portable.exe` |

- **macOS**：打开 `.dmg`，将 `pi2.app` 拖入「应用程序」。当前构建未签名、未公证，首次打开可能需要在「系统设置 → 隐私与安全性」中允许打开。
- **Linux**：使用 `sudo apt install ./pi2_1.1.1_amd64.deb` 安装（ARM64 请替换文件名）；或解压 `.tar.gz` 后运行其中的 `pi-gui`。Linux 暂不提供 AppImage，升级需下载并安装新版。
- **Windows**：运行 `-setup.exe` 安装，或直接运行 `-portable.exe`。当前构建未签名，首次运行可能出现 SmartScreen 提示。

## 快速开始

1. 打开 pi2。
2. 在 **设置 → 提供商** 中连接模型提供方（OAuth 或 API 密钥），无需先打开文件夹。
3. 添加工作区：点击「打开文件夹」，或将文件夹拖入窗口。
4. 点击 **新会话**，选择 **本地** 或 **工作树**，发送第一条提示词。

pi2 读写 pi 自身的会话文件与设置，因此会话、凭据与技能都与 pi CLI 共享。

## 架构

pi2 基于 Electron 构建，主进程、preload 与渲染进程边界清晰，运行于 pi 之上：

- **渲染进程**（`apps/desktop/src`）：React 界面（时间线、输入框、工作台、设置），仅通过类型化的 IPC 与主进程通信。
- **Preload**（`apps/desktop/electron/preload.ts`）：暴露 IPC 的窄桥接层，渲染进程不具备宽泛的 Node 访问能力。
- **主进程**（`apps/desktop/electron`）：窗口、会话监管、工作树、终端 PTY、定时任务、通知与持久化。
- **`packages/pi-sdk-driver`**：对 `@earendil-works/pi-coding-agent` 的薄适配层，平滑跟进上游 pi。
- **会话文件为唯一事实来源**：pi 以 JSONL 记录每个会话，pi2 直接读取。

## 开发

需要 Node 22.19+ 以及由 `corepack` 提供的 pnpm。

```bash
corepack enable
pnpm install
pnpm dev        # 以热重载运行桌面应用
```

常用命令：

```bash
pnpm build      # 构建桌面应用
pnpm typecheck  # 全工作区类型检查
pnpm test       # 各工作区测试（桌面端运行 core E2E）
pnpm check      # 本地与 CI 基线：格式、lint、边界、类型、守卫与驱动测试
```

构建 macOS 安装包：

```bash
pnpm --filter @pi-gui/desktop run package
```

桌面端端到端测试由 Playwright 驱动真实 Electron，并按 lane 划分：`pnpm test` 运行 `core`，`pnpm --filter @pi-gui/desktop run test:e2e:all` 运行 core + live + native。各 lane 与打包流程见 [`apps/desktop/README.md`](./apps/desktop/README.md)。

发布：同步更新根目录和桌面端 `package.json` 的版本号，推送匹配的标签（如 `v1.1.1`）会触发 **Build Release** 工作流。它在原生 runner 上构建 macOS Universal、Linux AMD64/ARM64 和 Windows x64，验证安装包及产物校验和，全部成功后统一发布到 GitHub Release。手动触发只生成 Actions 下载产物，不创建 Release。

## 目录结构

| 路径                      | 说明                                        |
| ------------------------- | ------------------------------------------- |
| `apps/desktop`            | Electron 应用（渲染进程、主进程与 preload） |
| `packages/pi-sdk-driver`  | pi 运行时适配层                             |
| `packages/session-driver` | 会话驱动类型                                |
| `packages/catalogs`       | 工作区与会话目录状态                        |
| `packages/extension-ui`   | 桌面扩展视图辅助工具                        |
| `patches`                 | 打包依赖补丁                                |
| `scripts`                 | 守卫、校验与本地化脚本                      |

## 许可证

[MIT](./LICENSE) © itworksig
