import { promises as fs, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Host bridge for the desktop pet companion.
 *
 * Every POLL_MS this service snapshots the live Sessions and writes a small
 * JSON document the native pet window polls:
 *
 *   ~/.dsh/pet/status.json
 *
 * Running is read from sessionController.state (the same authority the Web
 * client uses) and falls back to the Agent turn boundary. Titles come from the
 * sessionTitle service. The pet window is a separate process; no port, token,
 * or HTTP surface is involved.
 */
const POLL_MS = 500;
const DONE_HOLD_MS = 60_000;
const MAX_TASKS = 6;
const STATE_TIMEOUT_MS = 350;

export function apply(ctx) {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const dir = path.join(home, 'pet');
  const target = path.join(dir, 'status.json');
  const temp = target + '.tmp';

  const runningSince = new Map();
  const finishedAt = new Map();
  const previousRunning = new Map();
  let lastTasks = '';
  let lastWriteAt = 0;
  let busy = false;
  let disposed = false;

  function fallbackRunning(agents, session) {
    try {
      const boundary = agents?.turnBoundaryOf?.(session);
      return boundary !== undefined && boundary.openTurnStartSeq !== null && boundary.openTurnStartSeq !== undefined;
    } catch (error) {
      return false;
    }
  }

  async function readState(controller, agents, session) {
    if (controller === undefined) return { running: fallbackRunning(session), waiting: null };
    try {
      const state = await controller.state({ sessionId: session.id }, AbortSignal.timeout(STATE_TIMEOUT_MS));
      const input = Array.isArray(state.pendingInput) ? state.pendingInput : [];
      const waiting = input.includes('question')
        ? 'question'
        : input.includes('approval')
          ? 'approval'
          : input.includes('other')
            ? 'other'
            : null;
      return { running: state.running === true, waiting: waiting };
    } catch (error) {
      return { running: fallbackRunning(session), waiting: null };
    }
  }

  function titleOf(titles, session) {
    const titled = titles?.get?.(session);
    if (titled !== undefined && typeof titled.title === 'string' && titled.title !== '') return titled.title;
    const cwd = session.header?.cwd;
    if (typeof cwd === 'string' && cwd !== '') {
      const base = path.basename(cwd);
      if (base !== '' && base !== '.' && base !== '/') return base;
    }
    return '未命名任务';
  }

  async function writeStatus(payload) {
    const tasksJson = JSON.stringify(payload.tasks);
    const now = Date.now();
    if (tasksJson === lastTasks && now - lastWriteAt < 2000) return;
    lastTasks = tasksJson;
    lastWriteAt = now;
    const text = JSON.stringify(payload);
    try {
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(temp, text, 'utf8');
      await fs.rename(temp, target);
    } catch (error) {
      /* The pet window simply keeps the previous snapshot. */
    }
  }

  async function tick() {
    if (busy || disposed) return;
    busy = true;
    try {
      const now = Date.now();
      /* Resolve per tick: on a fresh Host boot the plugin can activate before
         these services exist, and a captured `undefined` would stay empty. */
      const sessions = ctx.get('sessions');
      const controller = ctx.get('sessionController');
      const titles = ctx.get('sessionTitle');
      const agents = ctx.get('agents');
      const list = typeof sessions?.list === 'function' ? sessions.list() : [];
      const rows = list.filter((session) => session?.header?.origin !== 'subagent');
      const states = await Promise.all(rows.map((session) => readState(controller, agents, session)));
      const tasks = [];

      for (let index = 0; index < rows.length; index += 1) {
        const session = rows[index];
        const state = states[index];
        const id = session.id;
        const wasRunning = previousRunning.get(id);
        if (state.running === true) {
          if (wasRunning !== true) runningSince.set(id, now);
          finishedAt.delete(id);
        } else if (wasRunning === true) {
          runningSince.delete(id);
          finishedAt.set(id, now);
        }
        previousRunning.set(id, state.running);

        const done = finishedAt.get(id);
        const finished = done !== undefined && now - done < DONE_HOLD_MS;
        if (!finished) finishedAt.delete(id);

        let status = 'idle';
        if (state.waiting !== null) status = 'waiting';
        else if (state.running) status = 'running';
        else if (finished) status = 'done';

        if (status === 'idle' && rows.length > 1) continue;
        tasks.push({
          id: id,
          title: titleOf(titles, session),
          state: status,
          waiting: state.waiting,
          since: status === 'running' ? (runningSince.get(id) ?? now) : null,
          finishedAt: status === 'done' ? (done ?? now) : null,
          updatedAt: session.header?.createdAt ?? 0,
        });
      }

      const rank = { waiting: 0, running: 1, done: 2, idle: 3 };
      tasks.sort((left, right) => {
        const delta = rank[left.state] - rank[right.state];
        if (delta !== 0) return delta;
        return (right.finishedAt ?? right.since ?? right.updatedAt ?? 0) - (left.finishedAt ?? left.since ?? left.updatedAt ?? 0);
      });

      await writeStatus({
        version: 1,
        updatedAt: now,
        tasks: tasks.slice(0, MAX_TASKS),
      });
    } catch (error) {
      /* A Host hiccup must not take the bridge down. */
    } finally {
      busy = false;
    }
  }

  ctx.effect(() => {
    const timer = setInterval(() => {
      void tick();
    }, POLL_MS);
    void tick();
    return () => {
      disposed = true;
      clearInterval(timer);
      try {
        mkdirSync(dir, { recursive: true });
        writeFileSync(target, JSON.stringify({ version: 1, updatedAt: Date.now(), offline: true, tasks: [] }), 'utf8');
      } catch (error) {
        /* Nothing to clean up. */
      }
    };
  }, 'dsh-pet: status bridge');
}
