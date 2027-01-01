# AGENTS.md

项目说明、结构、环境与命令见 [README.md](README.md)。本文件只写协作规则。

- 单人项目：直接在 `main` 提交并推送；不建分支、不走 PR、不 force push。
- 每完成一个可验证的改动就立即提交并 `git push origin main`，不要积攒；不要创建定时自动提交/推送任务。
- 行为改动后在 `packages/dsh-pet-win` 运行 `npm test`；界面改动用 README 里的 `--selftest` 检查截图。
- 提交前检查 `git status`，只提交本次预期文件；严禁提交密钥、token、日志、本机状态或临时文件。
- 用户可见行为变化同步更新 `README.md`（及 `docs/` 预览图，如适用）。
- 不随意新增依赖或更换 Electron 运行时；确需变更时说明理由并更新 README。
- Commit message 用 `feat:` / `fix:` / `docs:` / `chore:` 前缀，一次提交聚焦一件事。
- 推送失败要明确报告，不要静默失败。
- 保持 `AGENTS.md` 简短：长期细节放 README 或代码注释，不要重复。
