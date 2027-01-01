'use strict';

const fs = require('node:fs');

/**
 * Task state machine mirrored from the original macOS companion
 * (`packages/dsh-pet-desktop/Sources/main.swift`).
 *
 * The bridge writes ~/.dsh/pet/status.json every 500 ms.  This module keeps
 * the retained "done" rows, the dismissed keys and the celebration trigger,
 * and is deliberately free of Electron so it can be unit-tested with Node.
 */

const CELEBRATE_MS = 1800;
const STALE_MS = 6000;
const MAX_VISIBLE_ACTIVE = 5;
const MAX_RECENT_DONE = 4;
const DISMISSED_LIMIT = 200;
const RETAINED_LIMIT = 20;
const STATE_RANK = { waiting: 0, running: 1, done: 2, idle: 3 };
const VALID_STATES = new Set(Object.keys(STATE_RANK));
const PET_IDS = Object.freeze(['pikachu', 'bulbasaur', 'charmander', 'squirtle', 'jigglypuff', 'snorlax']);

function taskKey(task) {
  return `${task.id}|${task.finishedAt ?? 0}`;
}

function truncate(value, limit = 20) {
  const chars = Array.from(String(value ?? ''));
  return chars.length > limit ? `${chars.slice(0, limit).join('')}…` : chars.join('');
}

function finiteOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function sanitizeTask(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || raw.id === '') return null;
  if (typeof raw.title !== 'string') return null;
  return {
    id: raw.id,
    title: raw.title,
    state: VALID_STATES.has(raw.state) ? raw.state : 'idle',
    waiting: typeof raw.waiting === 'string' && raw.waiting !== '' ? raw.waiting : null,
    since: finiteOrNull(raw.since),
    finishedAt: finiteOrNull(raw.finishedAt),
    updatedAt: finiteOrNull(raw.updatedAt) ?? 0,
  };
}

function formatElapsed(seconds) {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

function stateText(task, visualState, now = Date.now()) {
  switch (visualState) {
    case 'offline': return 'DSH 未运行';
    case 'idle': return '待机中';
    case 'working': {
      if (task && typeof task.since === 'number') {
        const seconds = Math.max(0, Math.floor((now - task.since) / 1000));
        return `进行中 ${formatElapsed(seconds)}`;
      }
      return '进行中';
    }
    case 'done': return '已完成';
    case 'waiting': {
      if (task?.waiting === 'question') return '等你回答';
      if (task?.waiting === 'approval') return '等你批准';
      return '等你处理';
    }
    default: return '待机中';
  }
}

function markFor(visualState) {
  switch (visualState) {
    case 'done': return '✓';
    case 'waiting': return '!';
    case 'working': return '●';
    default: return '·';
  }
}

/** The bridge says "running"; the pet view (like the macOS one) calls it "working". */
function rowStateFor(task) {
  if (task.state === 'running') return 'working';
  return VALID_STATES.has(task.state) ? task.state : 'idle';
}

function rowView(task, now = Date.now()) {
  const state = rowStateFor(task);
  const done = task.state === 'done';
  return {
    key: taskKey(task),
    id: task.id,
    title: task.title,
    state,
    mark: markFor(state),
    label: done ? '已完成 ✕' : stateText(task, state, now),
    done,
  };
}

function computePetState(model, now = Date.now()) {
  if (model.status === null) return 'offline';
  if (model.visibleTasks.some((task) => task.state === 'waiting')) return 'waiting';
  if (model.visibleTasks.some((task) => task.state === 'running')) return 'working';
  if (model.celebrateStart > 0 && now < model.celebrateStart + CELEBRATE_MS) return 'done';
  return 'idle';
}

class PetState {
  constructor(options = {}) {
    this.dismissed = new Set(
      Array.isArray(options.dismissed)
        ? options.dismissed.filter((key) => typeof key === 'string')
        : [],
    );
    this.retained = new Map();
    for (const raw of Array.isArray(options.retained) ? options.retained : []) {
      const task = sanitizeTask(raw);
      if (task && task.state === 'done') this.retained.set(task.id, task);
    }
    this.previousStates = new Map();
    this.hasPolled = false;
    this.status = null;
    this.visibleTasks = [];
    this.celebrateStart = 0;
    this.dirty = false;
  }

  /** No fresh status document: drop retained rows, forget previous states. */
  acceptOffline() {
    this.status = null;
    if (this.retained.size > 0) {
      this.retained.clear();
      this.dirty = true;
    }
    this.previousStates.clear();
    this.hasPolled = false;
    this.visibleTasks = [];
  }

  accept(decoded, now = Date.now()) {
    this.status = decoded;
    const tasks = (Array.isArray(decoded.tasks) ? decoded.tasks : [])
      .map(sanitizeTask)
      .filter(Boolean);

    for (const task of tasks) {
      if (task.state === 'running' || task.state === 'waiting') {
        if (this.retained.delete(task.id)) this.dirty = true;
      } else if (task.state === 'done' && !this.dismissed.has(taskKey(task))) {
        if (!this.retained.has(task.id)) this.dirty = true;
        this.retained.set(task.id, task);
      }
    }

    let merged = tasks.filter((task) => task.state !== 'idle');
    for (const task of this.retained.values()) {
      if (!merged.some((candidate) => candidate.id === task.id)) merged.push(task);
    }
    merged = merged.filter((task) => !this.dismissed.has(taskKey(task)));

    if (merged.length > MAX_VISIBLE_ACTIVE) {
      const active = merged.filter((task) => task.state === 'waiting' || task.state === 'running');
      const recentDone = merged
        .filter((task) => task.state === 'done')
        .sort((left, right) => (right.finishedAt ?? 0) - (left.finishedAt ?? 0))
        .slice(0, MAX_RECENT_DONE);
      merged = active.concat(recentDone);
    }

    if (merged.length === 0) {
      const idle = tasks.find((task) => task.state === 'idle');
      if (idle) merged = [idle];
    }

    merged.sort((left, right) => {
      const delta = (STATE_RANK[left.state] ?? 3) - (STATE_RANK[right.state] ?? 3);
      if (delta !== 0) return delta;
      return (right.finishedAt ?? right.since ?? 0) - (left.finishedAt ?? left.since ?? 0);
    });

    if (!this.hasPolled) {
      this.hasPolled = true;
    } else {
      for (const task of merged) {
        if (task.state === 'done' && this.previousStates.get(task.id) !== 'done') {
          this.celebrateStart = now;
        }
      }
    }
    this.previousStates = new Map(merged.map((task) => [task.id, task.state]));
    this.visibleTasks = merged;
  }

  /** @returns {boolean} true when the status file was fresh and accepted */
  pollStatusFile(file, now = Date.now()) {
    let decoded = null;
    try {
      decoded = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      decoded = null;
    }
    if (
      !decoded ||
      typeof decoded !== 'object' ||
      decoded.offline === true ||
      typeof decoded.updatedAt !== 'number' ||
      now - decoded.updatedAt > STALE_MS
    ) {
      this.acceptOffline();
      return false;
    }
    this.accept(decoded, now);
    return true;
  }

  dismiss(key) {
    const matched = this.visibleTasks.filter((task) => task.state === 'done' && taskKey(task) === key);
    if (matched.length === 0) return false;
    for (const task of matched) {
      this.dismissed.add(taskKey(task));
      this.retained.delete(task.id);
    }
    this.visibleTasks = this.visibleTasks.filter(
      (task) => !(task.state === 'done' && taskKey(task) === key),
    );
    this.dirty = true;
    return true;
  }

  dismissCompleted() {
    const done = this.visibleTasks.filter((task) => task.state === 'done');
    if (done.length === 0) return 0;
    for (const task of done) {
      this.dismissed.add(taskKey(task));
      this.retained.delete(task.id);
    }
    this.visibleTasks = this.visibleTasks.filter((task) => task.state !== 'done');
    this.dirty = true;
    return done.length;
  }

  /** Serialisable slice of the UI state that belongs to the model. */
  persistence() {
    return {
      dismissed: Array.from(this.dismissed).slice(-DISMISSED_LIMIT),
      retained: Array.from(this.retained.values()).slice(0, RETAINED_LIMIT),
    };
  }
}

module.exports = {
  CELEBRATE_MS,
  STALE_MS,
  PET_IDS,
  taskKey,
  truncate,
  sanitizeTask,
  formatElapsed,
  stateText,
  markFor,
  rowStateFor,
  rowView,
  computePetState,
  PetState,
};
