# AGENTS.md

给在本仓库工作的 AI coding agent 的说明。动手前先读 [README.md](README.md) 和本文件。

## 项目概况

- **项目**：DSH Pet · Windows 复刻版 —— 给 DeepSeek Harness 配的桌面悬浮像素宠物。
- **上游**：[qiankuncode/dsh_my_pet](https://github.com/qiankuncode/dsh_my_pet)（MIT）。Host 桥接插件和 20×20 像素素材来自上游；Windows 桌面端是本仓库的 Electron 实现。
- **两个包**：
  - `packages/dsh-pet/`：Host 侧桥接插件 `@local/dsh-pet`，把活跃会话状态写到 `~/.dsh/pet/status.json`（`DSH_HOME` 可覆盖）。`bridge.js` 的状态字段与语义和上游保持一致，不要随意更改。
  - `packages/dsh-pet-win/`：Electron 桌面端。`main.js`（主进程/窗口/托盘/热键/系统监控/菜单）、`preload.js`、`renderer/`（宠物 Canvas 与任务面板 DOM）、`lib/model.js`（可单测的任务状态机）、`lib/metrics.js`（系统探针）、`tools/`、`test/`。
- **通信方式**：Host 与桌面端只通过一个本地 `status.json` 通信。不要引入端口、HTTP 接口或额外的常驻服务。
- 仓库根目录就是 `dsh-pet-win/`；本地文件夹名带连字符，GitHub 仓库名是 `dsh_win_pet`。

## 环境要求

- Windows 10/11；PowerShell；Node.js 18+（本机 24）；Python 3 + Pillow（仅重新生成素材、图标、预览图时需要）。
- Electron 复用 DeepSeek Harness 自带的运行时：优先环境变量 `DSH_ELECTRON`，否则 `%USERPROFILE%\.dsh\electron\electron.exe`。**不需要 `npm install`**，不要为此引入新的依赖包。
- DSH 的工具终端可能注入 `ELECTRON_RUN_AS_NODE=1`。启动 Electron GUI 时要清掉这个变量；仓库里的 `start-pet.cmd` / `tools/launch.js` 已处理，直接调用 `electron.exe` 时记得先清掉。
- Git 远程 `origin` 使用 SSH：`git@github.com:qiankuncode/dsh_win_pet.git`，`main` 是默认分支。

## 常用命令

在 `packages/dsh-pet-win/` 下执行：

```powershell
npm test                       # 15 项单元测试；等价于 node --test
node tools\probe.js            # 磁盘 / 内存 / CPU 原始采样
node tools\probe.js --cpu-probe

# 真实页面离屏渲染（可在桌宠运行时执行，使用独立 userData）
& "$env:USERPROFILE\.dsh\electron\electron.exe" . --selftest "$env:TEMP\dsh-pet-selftest"
# 用自检截图重新合成 docs 下的预览图
python tools\make_previews.py "$env:TEMP\dsh-pet-selftest"
```

重新生成素材（会完整重写 `assets/sprites.json`，手工改过请先备份）：

```powershell
python tools\gen_sprites.py ..\dsh-pet\legacy\client.js assets\sprites.json
python tools\make_icons.py
```

启动桌宠：项目根目录的 `start-pet.vbs`（静默）或 `start-pet.cmd`；也可以设置 `DSH_ELECTRON` 后运行 `npm start`。

安装桥接插件（在 Harness 的会话里用 `plugin_manager` 工具）：

```
plugin_manager install_bundle target=<项目绝对路径>\packages\dsh-pet
```

调试：设置 `DSH_PET_DEBUG=1` 后启动，日志在 `%TEMP%\dsh-pet-win-debug.log`（或由 `DSH_PET_DEBUG_FILE` 指定）。

## 改动规则

- 先读后改，改动聚焦；不要顺手重构无关代码。
- **必须运行测试**：状态机、渲染、阈值、菜单、持久化或桥接改动后，在 `packages/dsh-pet-win/` 下运行 `npm test`，全部通过后再提交。
- 可感知的 UI / 外观改动要跑一次 `--selftest`，检查 `panel-normal`、`panel-dark` 和对应宠物状态图；必要时重新生成 `docs/` 预览图。`--selftest` 只渲染真实页面并截图，不创建托盘、不注册热键、不碰线上状态文件。
- `lib/model.js` 的行为要与原版 `main.swift` 对齐：保留完成项（retained）、已确认记录（dismissed）、排序规则、1.8 秒庆祝窗口、6 秒离线阈值。改这里必须同步改/补 `test/model.test.js`。
- **不要删除** `main.js` 的 `showPetMenu()` 中 Windows 原生的“临时 `setFocusable(true)` + `focus()`，关闭后恢复”的逻辑。宠物窗口默认不可聚焦（`WS_EX_NOACTIVATE`），缺了这段，Win32 原生菜单将无法被点击外部或 Esc 关闭。
- 不要提交机密或本机数据：`.env`、token、私钥、`*.log`、`%APPDATA%\DSH Pet Win\state.json`、自检临时目录等。`.gitignore` 已排除常见项；提交前看 `git status`。
- 不要把本机用户名或绝对路径写死进文档和脚本（当前启动脚本都是相对/动态解析路径的）。新增脚本要保持同样做法。
- 不要擅自更换 Electron 运行时或添加需要 `npm install` 的依赖；如果确实需要，先说明理由并更新 README 与安装步骤。
- 如果改动桥接状态字段或语义，必须同时更新桌面端、`README.md`、相关测试，并实际验证 `~/.dsh/pet/status.json`。
- 新增/重命名宠物形象时，需要同步更新 `lib/model.js` 的 `PET_IDS`、`main.js` 的 `PET_CATALOG`、`packages/dsh-pet/legacy/client.js` 素材，然后重新生成 `sprites.json` 并跑自检。
- 用户可见的功能/阈值/操作变化要更新 `README.md`；不要留在代码里不说。
- 本项目是单人项目，**直接在 `main` 上提交和推送**（见下节），不建功能分支，不走 PR 流程。

## 提交与推送（直接推 main）

推送时机：**每完成一个可验证的改动，就立即提交并推送**（功能、修复、文档或素材）。不要等到下一次会话，也不要交给定时任务去推断哪些改动算完成——只有改动者知道它是否经过验证。

每次完成工作后按顺序执行：

```powershell
# 1. 验证（在 packages\dsh-pet-win 下）
npm test

# 2. 检查并提交（在仓库根目录）
git status --short
git add -A
git commit -m "fix: 简明描述改了什么"

# 3. 推送
git push origin main
```

规则：

- Commit message 用清晰前缀：`feat:`、`fix:`、`docs:`、`chore:`、`test:`、`refactor:`；一次提交聚焦一件事。
- 提交前确认 `git status` 里没有意外文件（调试日志、自检截图、凭据、本地状态）。
- 如果只是只读分析或回答一个问题，没有修改文件，不需要提交/推送。
- 如果远程出现了你没有的提交，先 `git pull --rebase origin main` 再推送（单人开发通常不会遇到）。
- **不要** `git push --force`、`git reset --hard origin/main` 或重写已推送的历史；除非用户明确要求并且你已确认后果。
- 推送失败（SSH、网络、权限等）时不要静默忽略；把错误和本地未推送的状态明确告诉用户。
- 推送完成后用 `git status -sb` 确认显示 `## main...origin/main` 且工作区干净。
- 不要创建任何定时自动提交/推送任务（Windows 计划任务、cron、DSH 定时任务等）；推送由完成改动的主体负责。

## 推送前检查清单

- [ ] `npm test` 全部通过
- [ ] 改了 UI 时 `--selftest` 成功并检查过截图；必要时更新了 `docs/` 预览图
- [ ] 改了桥接时确认 `~/.dsh/pet/status.json` 正常更新、桌面端能显示
- [ ] `README.md` / 本文件与实际行为一致
- [ ] `git status` 只包含预期文件，无敏感信息
- [ ] 已提交并推送 `origin main`

## 已知限制与注意点

- 桌面端仅支持 Windows；`packages/dsh-pet` 本身是跨平台的，但当前只随 Windows 桌面端交付。
- 依赖 DSH 缓存里的 Electron，不是独立 `.exe`/安装包；DSH 升级若移除了该运行时，需要设置 `DSH_ELECTRON`。
- 桥接插件以目录链接（Junction）方式装进 DSH profile；移动项目目录后要在 Harness 里重新执行 `install_bundle`。
- 磁盘只监控启动盘；磁盘/内存/CPU 都只有实时值，不保存历史；详尽的阈值与行为见 `README.md`。
- `--selftest` 使用独立的 `%TEMP%\dsh-pet-selftest-userdata`，可以与正在运行的桌宠同时执行。
- 参考上游：`qiankuncode/dsh_my_pet`（MIT）。像素形象是同人风格原创像素图，仅用于个人桌宠；与 Nintendo、Game Freak、The Pokémon Company 无关。
