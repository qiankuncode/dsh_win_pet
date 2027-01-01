# DSH Pet · Windows 复刻版

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 配一只悬浮在 Windows 桌面上的像素宠物。它不画在 Harness 窗口里，而是长期置顶的透明小窗口，实时显示会话任务、完成状态，以及 CPU、内存和磁盘占用。

本项目是对 [qiankuncode/dsh_my_pet](https://github.com/qiankuncode/dsh_my_pet)（MIT）的 **Windows 复刻**：Host 侧桥接插件 `@local/dsh-pet` 与 20×20 像素素材原样沿用自原项目，桌面端从 Swift/AppKit 改写为 Electron，并直接复用本机 DeepSeek Harness 自带的 Electron 运行时，不额外下载依赖。

仓库地址：<https://github.com/qiankuncode/dsh_win_pet>

![DSH Pet Windows 预览](docs/preview.png)

## 功能

- **任务面板**：宠物上方常驻任务列表，每行是「状态标记 + 会话标题 + 状态」。
  - `●` 进行中（带 `分:秒` 计时）、`!` 等你回答/批准、`✓` 已完成、`·` 待机。
  - 已完成的会话保留在列表里，点击该行（或菜单里的「清除已完成」）才算浏览过。
- **动画**：进行中切换到第二帧并上下浮动；完成时连续弹跳两次并冒星星；磁盘、内存或 CPU 告警升级时也会跳一下。等待交互时左右轻晃，待机/离线时轻微呼吸。
- **系统监控**：面板底部三行，从上到下依次是磁盘、内存、CPU。
  - 磁盘：启动盘的「已用百分比 / 剩余 / 总量」，每 30 秒刷新；剩余低于 20 GiB 变橙色「空间不足」，低于 8 GiB 变红色「空间严重不足」。
  - 内存：物理内存的「已用百分比 / 已用 / 总量」，每 10 秒刷新；已用 ≥ 80% 变橙色「内存偏高」，≥ 90% 变红色「内存紧张」。已用量取 `总物理内存 - 可用物理内存`，口径接近任务管理器「使用中」。
  - CPU：全核平均的「使用率 / 核数」，每 5 秒刷新；使用率 ≥ 80% 变橙色「CPU 偏高」，≥ 90% 变红色「CPU 紧张」。第一个采样只用于建立基线，约 0.7 秒后补采一次让数据尽快出现。
- **形象**：皮卡丘、妙蛙种子、小火龙、杰尼龟、胖丁、卡比兽六款手绘 20×20 像素形象。点击宠物打开原生菜单，选「宠物形象」切换。
- **可拖动**：按住宠物拖到任意位置，跨显示器也可以，位置会记住；「回到右下角」恢复默认位置。
- **随时找回**：全局快捷键 `Ctrl+Alt+P` 显示/隐藏；系统托盘爪印图标提供显示、隐藏、清除已完成、回到右下角、退出。
- **浮窗可单独收起**：右键任务浮窗选择「隐藏浮窗」只收起上方任务面板、保留宠物；在宠物菜单或托盘菜单点「显示浮窗」即可恢复（该状态会持久化）。
- **截图标注**：默认全局快捷键 `Ctrl+Shift+A`（可在「截图快捷键…」录制修改或禁用），也可从宠物或托盘菜单点「截图」进入；截图时自动临时隐藏桌宠与任务浮窗，结束后恢复。
  - 在鼠标所在显示器全屏遮罩，拖拽框选（拖动八向手柄调整、用「移动」工具拖动选区、方向键微调）；松开鼠标即进入标注编辑。
  - 标注工具：矩形、椭圆、箭头、画笔、文字、马赛克（7 种颜色、3 档粗细/字号/马赛克块大小，`Ctrl+Z` 撤销、`Ctrl+Y` 重做）。
  - **双击选区**（或按 `Enter` / 点「✓ 复制」）完成编辑，并把裁剪结果复制到剪贴板；「保存」另存 PNG（默认目录 `图片\DSH Pet`，保存后仍可继续编辑或复制）；`Esc` 取消。
  - 「截图快捷键…」小窗：点击录制框按下新组合键即生效，支持恢复默认（`Ctrl+Shift+A`）与禁用；与显示/隐藏宠物快捷键冲突或已被占用时会提示并保留原快捷键。
- **深色主题**：面板跟随 Windows 深浅色模式，强调色跟随系统。这是相对原版 macOS 端的额外增强。
- **状态记忆**：未确认的完成项、已确认记录、位置、宠物形象都持久化；DSH 离线时清空滞留的完成任务，但保留已确认记录。收起窗口或重启桌宠后已确认的完成项不会回来。
- **DSH 未运行**：状态文件超过 6 秒未更新或桥接明确写入 `offline` 时，面板显示「DSH 未运行」。

![宠物各状态](docs/pet-states.png)

![任务面板各状态](docs/panel-states.png)

![截图标注与快捷键设置](docs/screenshot-flow.png)

> 上面四张图由 Electron 对真实页面做离屏渲染得到（`--selftest`），不是手绘示意图。

## 与原版 macOS 端的对应关系

| 能力 | 原版 macOS（Swift / AppKit） | Windows 复刻（Electron） |
| --- | --- | --- |
| Host 桥接 | `@local/dsh-pet`，写 `~/.dsh/pet/status.json` | **原样沿用**（仅更新了插件描述文字） |
| 宠物窗口 | 108×108 无边框 `NSPanel`，20×20 像素图放大 5 倍 | 108×108 透明 `BrowserWindow`，Canvas 绘制，`devicePixelRatio` 适配 |
| 任务面板 | 独立无边框面板，置于宠物上方并右对齐 | 独立透明 `BrowserWindow`，布局算法一致（上方放不下自动翻到下方） |
| 动画 | 根号式弹跳、正弦浮动、星星闪烁 | 同一组公式移植到 `requestAnimationFrame` |
| 菜单 | 点击/右键弹出 `NSMenu` | 点击/右键弹出 Electron 原生菜单；Windows 下弹出期间临时让宠物窗口可聚焦，关闭后恢复，避免原生菜单无法被点击外部/Esc 关闭 |
| 状态栏 / 托盘 | `NSStatusItem` 爪印 | `Tray` + 自绘爪印多尺寸 `.ico` |
| 全局快捷键 | `⌥⌘P` | `Ctrl+Alt+P` |
| 持久化 | `UserDefaults` | `%APPDATA%\DSH Pet Win\state.json` |
| 磁盘 / 内存 / CPU | Mach API | Node 标准库：`fs.statfsSync`、`os.totalmem/freemem`、`os.cpus()` 差分 |
| 自检渲染 | `--render`、`--render-list`、`--*-probe` | `--selftest <目录>`；`tools/probe.js` 提供同样的采样探针 |
| 任务状态机 | `main.swift` 中的 retention / dismissed / 排序 / 庆祝逻辑 | 1:1 移植到 `lib/model.js`，可独立单元测试 |

任务面板打开的尺寸也与原版一致：宽度在 150–360 px 之间按内容测量，高度 `16 + 最大(1, 行数)×22 + 底部行数×20`。底部三行的视觉顺序是磁盘、内存、CPU。

## 架构与目录

```
DeepSeek Harness Host                        Windows 桌面
┌──────────────────────────┐                ┌──────────────────────────────┐
│ @local/dsh-pet           │   每 500ms 写   │ DSH Pet Win (Electron)       │
│  bridge.js               │ ─────────────▶ │  main.js  状态机/窗口/托盘     │
│  sessions/sessionTitle   │ ~/.dsh/pet/    │  renderer/pet   像素宠物      │
│  sessionController.state │  status.json   │  renderer/panel 任务与监控     │
└──────────────────────────┘   每 500ms 读   │  lib/metrics.js 系统探针      │
                                             └──────────────────────────────┘
```

两边只通过一个本地 JSON 文件通信：没有端口、没有 token、没有额外网络接口。

```
dsh-pet-win/
├─ README.md
├─ AGENTS.md                       给 coding agent 的项目规则与推送约定
├─ LICENSE                        原项目 MIT 许可
├─ start-pet.vbs                  无窗口启动器（桌面快捷方式指向它）
├─ start-pet.cmd                  cmd 启动器（调试用）
├─ scripts/
│  └─ install-shortcut.ps1        创建桌面快捷方式；-Startup 可加入开机启动
├─ docs/
│  ├─ preview.png
│  ├─ pet-states.png
│  ├─ panel-states.png
│  └─ screenshot-flow.png
└─ packages/
   ├─ dsh-pet/                    Harness 侧桥接插件（Host）
   │  ├─ bridge.js                读取会话状态并写 status.json
   │  ├─ cordis.patch.yml         插入插件行
   │  ├─ package.json             插件清单
   │  ├─ locale/                  插件管理里的标题与描述（中/英）
   │  ├─ icon.svg                 插件图标
   │  └─ legacy/client.js         原版窗口内宠物；仅作像素素材来源
   └─ dsh-pet-win/                Windows 桌面宠物（Electron）
      ├─ main.js                  主进程：桥接轮询、状态机驱动、窗口、托盘、热键、截图、IPC
      ├─ preload.js               contextBridge 安全桥
      ├─ package.json
      ├─ lib/
      │  ├─ model.js              任务状态机（与 Electron 解耦，可单测）
      │  ├─ metrics.js            磁盘/内存/CPU 探针与字节格式化
      │  └─ shot-utils.js         快捷键校验/格式化与选区几何（可单测）
      ├─ renderer/
      │  ├─ pet.html / pet.js     像素宠物 Canvas 渲染与拖拽
      │  ├─ panel.html / panel.js 任务面板 DOM 渲染与尺寸自测
      │  ├─ style.css             面板样式与主题变量
      │  ├─ screenshot.html / screenshot.js  截图框选与标注编辑器
      │  ├─ shot-settings.html / shot-settings.js  截图快捷键录制小窗
      │  └─ shot.css              截图编辑器与设置窗口样式
      ├─ assets/
      │  ├─ sprites.json          从 legacy/client.js 生成的 6+6 帧像素数据
      │  ├─ paw.ico / paw.png     托盘与快捷方式图标
      ├─ tools/
      │  ├─ gen_sprites.py        从 legacy/client.js 抽取精灵图
      │  ├─ make_icons.py         绘制爪印图标
      │  ├─ make_previews.py      把自检截图合成 README 预览图
      │  ├─ probe.js              --disk-probe / --memory-probe / --cpu-probe
      │  └─ launch.js             `npm start` 使用的启动器
      └─ test/
         ├─ model.test.js         状态机测试
         ├─ metrics.test.js       系统探针与格式化测试
         └─ shot-utils.test.js    截图快捷键与选区几何测试
```

## 安装与启动

### 0. 环境要求

- Windows 10/11（在 Windows 11、1920×1080、100% 缩放下验证）
- Node.js 18+（仅运行测试、探针和生成脚本时需要；桌宠本身不需要额外 npm 包）
- Python 3 + Pillow（仅重新生成素材/图标/预览图时需要）
- Electron 运行时：优先读取环境变量 `DSH_ELECTRON`，否则使用 `%USERPROFILE%\.dsh\electron\electron.exe`（DeepSeek Harness 自带缓存，本机为 45.5.0）。不需要 `npm install`。

### 1. 安装 Harness 桥接插件

在 Harness 里用插件管理器安装本目录下的 `packages/dsh-pet`，把路径换成你克隆/复制后的实际位置：

```
plugin_manager install_bundle target=/path/to/dsh-pet-win/packages/dsh-pet
```

Windows 路径示例：

```
plugin_manager install_bundle target=C:\Users\<你>\Documents\deepseek-harness\default-workspace\dsh-pet-win\packages\dsh-pet
```

安装后 Harness 会开始写 `~/.dsh/pet/status.json`，在插件列表里显示为「桌面宠物桥接」。插件是纯 Host 侧，没有 Web UI 注入。

> 安装是按目录路径引用工作区包的。移动项目目录后，请重新执行一次安装，让 profile 指向新路径。

### 2. 启动桌面宠物

双击项目根目录的 **`start-pet.vbs`**（无控制台窗口）。也可以双击 `start-pet.cmd`，或者在 `packages\dsh-pet-win` 下执行 `npm start`。

启动器会自动做两件事：

- 清掉 DSH 工具终端会注入的 `ELECTRON_RUN_AS_NODE=1`（否则 Electron 会以 Node 模式启动）；
- 找到 Electron 运行时并用它打开应用目录。

如果 Electron 不在默认位置，先设置环境变量 `DSH_ELECTRON` 指向 `electron.exe`。

### 3. 创建快捷方式（可选）

在项目根目录执行：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
```

会在桌面创建「DSH Pet」快捷方式（图标为爪印）。想开机自启：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1 -Startup
```

后者会把快捷方式放进当前用户的「启动」文件夹，而不是桌面。删除对应快捷方式即可取消。

## 使用

| 操作 | 效果 |
| --- | --- |
| 按住拖动宠物 | 移动悬浮窗口，跨显示器、跨盘符均可；位置持久化 |
| 左键单击 / 右键宠物 | 菜单：宠物形象、清除已完成、截图、截图快捷键…、回到右下角、隐藏浮窗/显示浮窗、隐藏宠物、退出桌面宠物 |
| 右键任务浮窗 | 菜单「隐藏浮窗」：只隐藏任务面板，保留宠物；宠物菜单或托盘菜单的「显示浮窗」可恢复 |
| 点击任务面板里的「已完成 ✕」行 | 确认并收起该完成项 |
| `Ctrl+Alt+P` | 全局显示/隐藏宠物（不依赖托盘图标） |
| `Ctrl+Shift+A`（默认，可改）或菜单「截图」 | 进入截图：先临时隐藏桌宠与任务浮窗，再框选并标注 |
| 截图窗口内拖拽 / 松开 | 拖拽框选区域，松开即进入标注编辑；可拖动选区或八向手柄调整 |
| 双击选区 / `Enter` / 「✓ 复制」 | 完成标注并把裁剪后的图片复制到剪贴板，退出截图 |
| 截图窗口内「保存」 | 另存 PNG（默认 `图片\DSH Pet`），保存后仍可继续编辑或复制 |
| 截图窗口内 `Esc` | 取消截图并恢复桌宠与任务浮窗 |
| 菜单「截图快捷键…」 | 打开录制小窗：按下新组合键即生效，可恢复默认或禁用 |
| 左键点击托盘爪印 | 切换显示/隐藏（右键或悬停后右键打开菜单） |
| 托盘菜单 | 显示宠物、隐藏宠物、隐藏浮窗/显示浮窗、截图、清除已完成、回到右下角、截图快捷键…、退出桌面宠物 |

小提示：Windows 11 默认会把新托盘图标收进「^」溢出区，可在「任务栏设置 → 其他系统托盘图标」里把 DSH Pet 设为常显；`Ctrl+Alt+P` 是更可靠的入口。

## 状态文件与持久化

- Host 桥接：`~/.dsh/pet/status.json`（`DSH_HOME` 覆盖 home 时随之变化），每 500ms 更新一次。
- 桌面端读取优先级：`DSH_PET_STATUS`（完整文件路径）→ `DSH_HOME/pet/status.json` → `~/.dsh/pet/status.json`。
  如果 Harness 使用了自定义 `DSH_HOME`，请给桌宠进程也设置同样的 `DSH_HOME` 或直接设置 `DSH_PET_STATUS`，否则桌宠会一直显示「DSH 未运行」。
- 桌面端 UI 状态：`%APPDATA%\DSH Pet Win\state.json`（`petId`、窗口位置、`panelHidden`、`screenshotHotkey`、`dismissed`、`retained`）。
- 调试日志：设置 `DSH_PET_DEBUG=1` 后写入 `%TEMP%\dsh-pet-win-debug.log`（或由 `DSH_PET_DEBUG_FILE` 指定）。

`status.json` 示例：

```json
{
  "version": 1,
  "updatedAt": 1794215773767,
  "tasks": [
    {
      "id": "session-…",
      "title": "复刻 Windows 版桌宠",
      "state": "running",
      "waiting": null,
      "since": 1794215765757,
      "finishedAt": null,
      "updatedAt": 1794212838818
    }
  ]
}
```

- `state`：`waiting` > `running` > `done` > `idle`。
- `waiting`：`question`、`approval`、`other` 或 `null`。
- `done` 在桥接侧保留 60 秒；桌面端会把完成项继续留在面板里，直到你点击确认或 DSH 离线。
- 子会话（subagent）不上报；没有活跃会话时保留一条 idle 任务。

## 自检与开发

在 `packages/dsh-pet-win` 下：

```powershell
# 22 项单元测试：任务状态机 + 系统探针/格式化 + 截图快捷键与选区几何
npm test
# 或 node --test

# 原始采样值（磁盘 / 内存 / CPU）
node tools\probe.js
node tools\probe.js --cpu-probe

# 若在 DSH 终端内运行，先清掉注入的 ELECTRON_RUN_AS_NODE=1（否则 Electron 会以 Node 模式启动）
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
# 用真实页面离屏渲染所有状态（可在桌宠运行时执行，使用独立 userData）
Start-Process -FilePath "$env:USERPROFILE\.dsh\electron\electron.exe" `
  -ArgumentList @('.', '--selftest', "$env:TEMP\dsh-pet-selftest") -Wait

# 用自检截图重新合成 docs 下的预览图
python tools\make_previews.py "$env:TEMP\dsh-pet-selftest"
```

`--selftest` 会输出 9 张宠物图（6 个待机形象 + 进行中 + 等待交互 + 完成动画）、5 张面板图（正常、橙色告警、红色告警、DSH 未运行、深色主题）、2 张截图编辑器状态图（`shot-select` 未框选、`shot-annotate` 标注中）、1 张双击导出的裁剪图（`shot-output`）和 1 张快捷键设置图（`shot-settings`），共 18 张 PNG，外加 `manifest.json`。其中截图部分使用合成桌面图与真实鼠标事件驱动页面，验证框选、标注、撤销/重做及双击导出流程；不会创建托盘、注册热键或触碰线上状态文件。

重新生成素材：

```powershell
python tools\gen_sprites.py ..\dsh-pet\legacy\client.js assets\sprites.json
python tools\make_icons.py
```

> 注意：`gen_sprites.py` 会把 `assets/sprites.json` 完全重写，手工改过精灵数据的话先备份。

### 自定义

- **形象与配色**：`packages/dsh-pet/legacy/client.js` 里的 `SPRITES` / `SPRITES_WORKING` / `PALETTES`，改完重跑 `gen_sprites.py`；或在 `assets/sprites.json` 里直接调整。新增宠物时需要同步修改 `lib/model.js` 的 `PET_IDS` 与 `main.js` 的 `PET_CATALOG`（菜单名称）。
- **阈值**：`main.js` 的 `refreshDisk()`（`freeGB < 8` / `< 20`）、`refreshMemory()`、`refreshCPU()`（`>= 80` / `>= 90`）。
- **刷新频率**：桥接 `POLL_MS`（500ms）；桌面端轮询 500ms、磁盘 30s、内存 10s、CPU 5s；动画约 30fps。
- **面板配色**：`renderer/style.css` 顶部的 CSS 变量（`:root` 与 `:root.dark`）。
- **截图**：默认保存目录在 `main.js` 的 `saveScreenshot()`（`图片\DSH Pet`）；颜色、线宽/字号/马赛克档位在 `renderer/screenshot.js` 顶部的 `COLORS` / `LINE_WIDTHS` / `FONT_SIZES`。
- **自检示例文案**：`main.js` 的 `runSelfTest()`，与线上阈值逻辑无关。

## 已知限制

- 桌面端复用 DSH 自带的 Electron 运行时，不是单文件 `.exe`，也没有打包安装器。DSH 升级/卸载若移除了 `%USERPROFILE%\.dsh\electron\electron.exe`，需要设置 `DSH_ELECTRON` 指向其他 Electron。桥接仍要求 Harness 运行。
- Electron 版比原版原生 AppKit 占用更多内存（本机约 5 个 Electron 进程：浏览器、GPU、网络服务与两个渲染进程），对桌宠场景属于正常取舍。
- 桥接只上报当前 Host 进程里活跃的会话；Harness 重启后，已归档/未打开的会话不会出现在面板里（与原版一致）。
- 磁盘监控只覆盖启动盘，不扫描目录、不统计各目录占用；三项监控都只显示当前实时值，不保存历史趋势。
- 完成项/已确认记录保存在本机 `%APPDATA%`，换用户或清理该目录会丢失。
- 高 DPI 与混合 DPI 多屏已按逻辑像素/物理像素分离实现，但未在所有缩放组合下逐一验证；如遇位置或尺寸偏差，请提供显示器缩放比例以便修正。
- 截图为鼠标所在显示器内的单屏框选，不含跨屏拼接、滚动长截图、OCR、贴图或 GIF 录制；保存格式为 PNG。
- 截图通过 Electron `desktopCapturer` 获取屏幕画面，受保护/DRM 窗口可能无法捕获；高 DPI 与多屏截图的物理像素捕获逻辑已实现，但本机仅在 1920×1080、100% 缩放下验证。
- 托盘图标创建与全局热键**注册**已在本机验证通过；宠物右键菜单、浮窗右键菜单与设置窗录制流程已通过 CUA 后台窗口消息实测；全局热键实际按键与托盘菜单点按未做自动化测试（会抢占用户输入）。核心逻辑由 22 项单元测试覆盖。

## 协作与推送

单人项目，直接在 `main` 上提交并推送：每完成一个可验证的改动（测试通过）就 `git commit` + `git push origin main`。不建功能分支，不使用定时任务自动提交/推送；具体规则、验证清单和注意事项见 [AGENTS.md](AGENTS.md)。

## 许可与致谢

MIT，见 [LICENSE](LICENSE)。Copyright (c) 2026 qiankuncode（原项目）。

- 原项目：[qiankuncode/dsh_my_pet](https://github.com/qiankuncode/dsh_my_pet)
- Host 桥接插件、6 款 20×20 像素形象、托盘爪印概念与整体交互均来自原项目。
- 像素形象为手工绘制的同人风格原创像素图，仅用于个人桌宠；与 Nintendo、Game Freak、The Pokémon Company 无关，也未使用任何官方素材。
