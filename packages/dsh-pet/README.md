# Pet bridge (`@local/dsh-pet`)

The DeepSeek Harness side of the desktop pet. This bundle no longer renders anything in the
Web UI; it publishes a small status document that the native companion app polls.

```
~/.dsh/pet/status.json
```

## What it publishes

Every 500ms `bridge.js` snapshots the live Sessions:

```json
{
  "version": 1,
  "updatedAt": 1794215773767,
  "tasks": [
    {
      "id": "session-…",
      "title": "宝可梦宠物插件开发",
      "state": "running",
      "waiting": null,
      "since": 1794215765757,
      "finishedAt": null,
      "updatedAt": 1794212838818
    }
  ]
}
```

- `state`: `waiting` > `running` > `done` > `idle`.
- `waiting`: `question`, `approval`, `other`, or `null` (from
  `sessionController.state().pendingInput`).
- `done` tasks stay for 60 seconds after their turn stops.
- Running falls back to the Agent turn boundary when `sessionController.state` is
  unavailable. Titles come from `sessionTitle`, then the Session's working directory.
- Subagent Sessions are excluded. When no Session is active, one idle task is published so
  the pet can still name the last task.

On unload the bridge writes `{ "offline": true, "tasks": [] }`; if the Host dies the file's
`updatedAt` goes stale and the app shows `DSH 未运行` after 6 seconds.

## Install

```
plugin_manager install_bundle target=/path/to/dsh_my_pet/packages/dsh-pet
```

Display metadata lives in `locale/*.json`; the icon is `icon.svg`.

## Layout

- `bridge.js` — the Host status writer.
- `cordis.patch.yml` — inserts the `dsh-pet` row.
- `legacy/client.js` — the retired in-window Web pet. It is not exported or loaded; it is
  kept as the single source of the 20x20 sprite art used by the desktop app's build.
