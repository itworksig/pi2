# pi2

面向 [pi](https://github.com/earendil-works/pi) 编码智能体的桌面应用。基于 [pi-gui](https://github.com/minghinmatthewlam/pi-gui) 精简并定制，应用显示名为 **pi2**。

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Latest release](https://img.shields.io/github/v/release/itworksig/pi2?include_prereleases&label=release)](https://github.com/itworksig/pi2/releases)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey.svg)](#安装)

让智能体并行地在多个会话中工作，每个会话都可以拥有自己的 git 工作树。在一个窗口里就能审阅每一处改动、在真实终端里跑测试并完成交付。pi2 是 [`@earendil-works/pi-coding-agent`](https://www.npmjs.com/package/@earendil-works/pi-coding-agent) 的桌面外壳，而不是另一套智能体：会话、模型、认证和工具全部经由 pi 本身运行，你在 pi CLI 里的任何配置都会直接沿用。

## 定制内容

相比上游 pi-gui，本分支做了这些改动：

- **应用更名为 pi2**：应用名、Dock 名称、图标、包名、发布源统一为 pi2（开发模式也不再显示 Electron 或闪烁）。
- **侧栏重排**：顶部只保留工作入口（会话、定时任务），设置移到底部，技能与扩展并入设置页。
- **删除会话**：右键任意会话可彻底删除（连同磁盘记录），归档只负责隐藏。
- **中文界面**：设置、侧栏与会话菜单、主界面、技能与扩展、定时任务、命令面板等均已提供简体中文，跟随系统语言或在「设置 → 外观 → 语言」中切换。
- **无需打开文件夹即可配置提供商**：首次运行可直接在「设置 → 提供商」连接模型（OAuth / API 密钥 / 自定义端点）。
- **应用内自动更新**：打包版本通过 electron-updater 检查、下载并重启安装新版本。
- **拖拽打开工作区**：把文件夹拖进窗口即可打开为工作区。
- **精简仓库**：移除了网站、展示视频、示例扩展、营销素材等与本应用运行无关的资源。

## 功能

### 让智能体并行工作

每个任务都有自己的会话，可在当前目录或新建的 git 工作树中启动，上一个还在跑时就能开始下一个。侧栏显示哪些在运行、已完成或需要你处理；可置顶、按时间或工作区分组、归档或删除。

### 落地之前审阅每一处改动

「审阅」标签页精确显示智能体改动了什么：比较未提交的改动、分支与基线、或单独一轮，并按文件暂存或取消暂存。

### 终端与文件同窗并排

对话旁的工作台提供真实终端、文件浏览器与编辑器、审阅标签页和你的工作树，每个任务保留自己的布局。

### 一切都在指尖

| 快捷键（macOS；Linux/Windows 用 Ctrl） | 作用                   |
| -------------------------------------- | ---------------------- |
| <kbd>⌘</kbd> <kbd>K</kbd>              | 搜索会话、工作区与操作 |
| <kbd>⌘</kbd> <kbd>P</kbd>              | 打开当前目录中的文件   |
| <kbd>Ctrl</kbd> <kbd>Tab</kbd>         | 在最近会话间切换       |
| <kbd>⌘</kbd> <kbd>J</kbd>              | 切换终端               |
| <kbd>⌘</kbd> <kbd>R</kbd>              | 切换审阅标签页         |

### 还有更多

- **定时任务**：让 pi 按计划重跑提示词，应用打开期间在本机运行。
- **技能与扩展**：在设置里开关 pi 的技能与扩展，并让桌面扩展拥有自己的工作台标签页。
- **任意提供方**：OAuth、API 密钥或自定义端点；按会话选择模型与推理强度。
- **派生与回溯**：从任意消息派生会话，并用 `/tree` 在会话树中移动。
- **通知、主题**：后台完成/失败/需要输入时提醒；浅色、深色与多种配色预设。

## 安装

从 [Releases 页面](https://github.com/itworksig/pi2/releases) 下载最新的 `.dmg`（macOS）、`.AppImage` 或 `.deb`（Linux）、`.exe`（Windows）。

- **macOS**：打开 `.dmg`，把 `pi2.app` 拖入「应用程序」。未签名的构建首次打开需在「系统设置 → 隐私与安全性」中点「仍要打开」。
- **Linux**：给 AppImage 加可执行权限后运行，或安装 `.deb`。
- **Windows**：运行安装 `.exe`，或使用便携版。

推送 `v*` 标签或手动触发 `Build DMG` 工作流即可构建 macOS 安装包（见下）。

## 快速开始

1. 打开 pi2。
2. 打开 **设置 → 提供商**，连接一个模型提供方（OAuth 或 API 密钥）——无需先打开文件夹。
3. 添加工作区（点「打开文件夹」，或直接把文件夹拖进窗口）。
4. 点 **新会话**，选择 **本地** 或 **工作树**，发送第一条提示词。

pi2 读写 pi 自己的会话文件和设置，因此会话、凭据与技能都与 pi CLI 共享。

## 架构

Electron 应用，主进程 / preload / 渲染进程边界清晰，构建于 pi 运行时之上：

- **渲染进程**（`apps/desktop/src`）：React UI（时间线、输入框、工作台、设置），只通过有类型的 IPC 与主进程通信。
- **Preload**（`apps/desktop/electron/preload.ts`）：暴露 IPC 的窄桥接层，渲染进程没有宽泛的 Node 访问。
- **主进程**（`apps/desktop/electron`）：窗口、会话监管、工作树、终端 PTY、定时任务、通知与持久化。
- **`packages/pi-sdk-driver`**：对 `@earendil-works/pi-coding-agent` 的薄适配层。
- **会话文件是唯一事实来源**：pi 以 JSONL 记录每个会话，pi2 直接读取。

## 开发

需要 Node 22.19+（CI 用 Node 22）以及 `corepack` 提供的 pnpm。

```bash
corepack enable
pnpm install
pnpm dev            # 热重载运行桌面应用
pnpm check          # 本地与 CI 基线：格式、lint、边界、类型、守卫与驱动测试
pnpm build          # 构建桌面应用
pnpm typecheck      # 全工作区类型检查
pnpm test           # 各工作区测试（桌面端运行 core E2E 流水线）
```

打包 macOS 安装包：

```bash
pnpm --filter @pi-gui/desktop run package
```

桌面端 E2E 用 Playwright 驱动真实 Electron，按 lane 划分：`pnpm test` 跑 `core`，`pnpm --filter @pi-gui/desktop run test:e2e:all` 跑 core + live + native。详见 [`apps/desktop/README.md`](./apps/desktop/README.md)。

## 仓库结构

- `apps/desktop`：Electron 应用（渲染进程、主进程与 preload）。
- `packages/pi-sdk-driver`：对 pi 运行时的适配层。
- `packages/session-driver`：共享会话驱动类型。
- `packages/catalogs`：工作区与会话目录状态。
- `packages/extension-ui`：桌面扩展视图的辅助工具。
- `patches`：打包用的依赖补丁。
- `scripts`：守卫、校验与本地化脚本。

## 许可证

[MIT](./LICENSE) © itworksig
