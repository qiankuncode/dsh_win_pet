'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  PetState,
  computePetState,
  rowView,
  taskKey,
  truncate,
  stateText,
  markFor,
  formatElapsed,
  CELEBRATE_MS,
} = require('../lib/model');

function makeTask(overrides = {}) {
  return {
    id: 's1',
    title: '任务一',
    state: 'running',
    waiting: null,
    since: 1000,
    finishedAt: null,
    updatedAt: 1,
    ...overrides,
  };
}

function makeStatus(tasks, now, extra = {}) {
  return { version: 1, updatedAt: now, tasks, ...extra };
}

test('starts offline and formats labels like the macOS app', () => {
  const model = new PetState();
  assert.equal(model.status, null);
  assert.equal(computePetState(model, 2000), 'offline');
  assert.deepEqual(rowView(makeTask(), 125000), {
    key: 's1|0',
    id: 's1',
    title: '任务一',
    state: 'working',
    mark: '●',
    label: '进行中 2:04',
    done: false,
  });
  assert.equal(formatElapsed(65), '1:05');
  assert.equal(formatElapsed(0), '0:00');
  assert.equal(stateText(makeTask({ waiting: 'question', state: 'waiting' }), 'waiting'), '等你回答');
  assert.equal(stateText(makeTask({ waiting: 'approval', state: 'waiting' }), 'waiting'), '等你批准');
  assert.equal(stateText(makeTask({ waiting: 'other', state: 'waiting' }), 'waiting'), '等你处理');
  assert.equal(markFor('done'), '✓');
  assert.equal(markFor('waiting'), '!');
  assert.equal(markFor('idle'), '·');
  assert.equal(truncate('一二三四五六七八九十一二三四五六七八九十多余', 20), '一二三四五六七八九十一二三四五六七八九十…');
  assert.equal(truncate('短标题', 20), '短标题');
});

test('a running task puts the pet in the working frame', () => {
  const model = new PetState();
  model.accept(makeStatus([makeTask()], 1000), 1000);
  assert.equal(model.visibleTasks.length, 1);
  assert.equal(computePetState(model, 1000), 'working');
});

test('waiting takes precedence over running and the waiting kind picks the label', () => {
  const model = new PetState();
  model.accept(
    makeStatus(
      [
        makeTask({ id: 'run', title: '运行中的' }),
        makeTask({ id: 'ask', title: '要批准', state: 'waiting', waiting: 'approval', since: null }),
      ],
      1000,
    ),
    1000,
  );
  assert.equal(computePetState(model, 1000), 'waiting');
  assert.equal(model.visibleTasks[0].id, 'ask');
  assert.equal(rowView(model.visibleTasks[0], 1000).label, '等你批准');
});

test('completion triggers one celebration window and keeps the done row', () => {
  const model = new PetState();
  model.accept(makeStatus([makeTask()], 1000), 1000);
  const finishedAt = 5000;
  model.accept(
    makeStatus([makeTask({ state: 'done', finishedAt, since: null })], 5000),
    5000,
  );
  assert.equal(model.celebrateStart, 5000);
  assert.equal(computePetState(model, 5000), 'done');
  assert.equal(rowView(model.visibleTasks[0], 5000).label, '已完成 ✕');
  assert.equal(computePetState(model, 5000 + CELEBRATE_MS - 1), 'done');
  assert.equal(computePetState(model, 5000 + CELEBRATE_MS), 'idle');

  // Polling the same done state again must not re-trigger the celebration.
  model.accept(
    makeStatus([makeTask({ state: 'done', finishedAt, since: null })], 5600),
    5600,
  );
  assert.equal(model.celebrateStart, 5000);
});

test('done rows are retained after the bridge stops reporting them', () => {
  const model = new PetState();
  model.accept(makeStatus([makeTask()], 1000), 1000);
  const done = makeTask({ state: 'done', finishedAt: 5000, since: null });
  model.accept(makeStatus([done], 5000), 5000);
  // 60 seconds later the bridge no longer includes the completed task.
  model.accept(makeStatus([], 65000), 65000);
  assert.equal(model.visibleTasks.length, 1);
  assert.equal(model.visibleTasks[0].id, 's1');
  assert.equal(model.visibleTasks[0].state, 'done');
  assert.equal(computePetState(model, 65000), 'idle');
});

test('dismissed completions stay hidden and a new finish shows up again', () => {
  const model = new PetState();
  model.accept(makeStatus([makeTask()], 1000), 1000);
  const first = makeTask({ state: 'done', finishedAt: 5000, since: null });
  model.accept(makeStatus([first], 5000), 5000);
  assert.equal(model.dismiss(taskKey(first)), true);
  assert.equal(model.dismiss(taskKey(first)), false);

  // The bridge is still holding the done row for 60 s.
  model.accept(makeStatus([first], 7000), 7000);
  assert.equal(model.visibleTasks.length, 0);
  assert.equal(computePetState(model, 7000), 'idle');

  // The same session runs again and finishes later: new key, shown again.
  const second = makeTask({ state: 'running', since: 7000 });
  model.accept(makeStatus([second], 7000), 7000);
  model.accept(makeStatus([makeTask({ state: 'done', finishedAt: 9000, since: null })], 9000), 9000);
  assert.equal(model.visibleTasks.length, 1);
  assert.equal(model.celebrateStart, 9000);
  assert.equal(model.visibleTasks[0].finishedAt, 9000);
});

test('dismissCompleted removes done rows but keeps active ones', () => {
  const model = new PetState();
  model.accept(
    makeStatus(
      [
        makeTask({ id: 'run' }),
        makeTask({ id: 'done1', state: 'done', finishedAt: 2000, since: null }),
        makeTask({ id: 'done2', state: 'done', finishedAt: 3000, since: null }),
      ],
      3000,
    ),
    3000,
  );
  assert.equal(model.dismissCompleted(), 2);
  model.accept(
    makeStatus(
      [
        makeTask({ id: 'run' }),
        makeTask({ id: 'done1', state: 'done', finishedAt: 2000, since: null }),
        makeTask({ id: 'done2', state: 'done', finishedAt: 3000, since: null }),
      ],
      3600,
    ),
    3600,
  );
  assert.deepEqual(model.visibleTasks.map((task) => task.id), ['run']);
});

test('more than five visible rows collapses to active plus the four newest done', () => {
  const tasks = [
    makeTask({ id: 'wait', state: 'waiting', waiting: 'question', since: null }),
    makeTask({ id: 'run', since: 1000 }),
  ];
  for (let index = 0; index < 6; index += 1) {
    tasks.push(makeTask({ id: `done${index}`, state: 'done', finishedAt: 2000 + index * 100, since: null }));
  }
  const model = new PetState();
  model.accept(makeStatus(tasks, 5000), 5000);
  const ids = model.visibleTasks.map((task) => task.id);
  assert.deepEqual(ids, ['wait', 'run', 'done5', 'done4', 'done3', 'done2']);
});

test('an idle task is shown only when nothing else is visible', () => {
  const model = new PetState();
  model.accept(makeStatus([makeTask({ state: 'idle', since: null })], 1000), 1000);
  assert.equal(model.visibleTasks.length, 1);
  assert.equal(rowView(model.visibleTasks[0], 1000).mark, '·');
  assert.equal(stateText(model.visibleTasks[0], 'idle'), '待机中');
  model.accept(makeStatus([makeTask({ state: 'running' }), makeTask({ id: 'idle', state: 'idle', since: null })], 1000), 1000);
  assert.deepEqual(model.visibleTasks.map((task) => task.id), ['s1']);
});

test('status file staleness and the offline flag clear retained rows', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-pet-test-'));
  const file = path.join(dir, 'status.json');
  try {
    const model = new PetState();
    fs.writeFileSync(file, JSON.stringify(makeStatus([makeTask({ state: 'done', finishedAt: 5000, since: null })], 10000)), 'utf8');
    assert.equal(model.pollStatusFile(file, 10500), true);
    assert.equal(model.visibleTasks.length, 1);

    // Stale: updatedAt is more than 6 s old.
    assert.equal(model.pollStatusFile(file, 16001), false);
    assert.equal(model.status, null);
    assert.equal(model.retained.size, 0);
    assert.equal(model.visibleTasks.length, 0);
    assert.equal(computePetState(model, 16001), 'offline');

    // Explicitly offline.
    fs.writeFileSync(file, JSON.stringify({ version: 1, updatedAt: 20000, offline: true, tasks: [] }), 'utf8');
    assert.equal(model.pollStatusFile(file, 20000), false);

    // Missing file.
    assert.equal(model.pollStatusFile(path.join(dir, 'nope.json'), 20000), false);

    // Fresh again after coming back online.
    fs.writeFileSync(file, JSON.stringify(makeStatus([makeTask()], 30000)), 'utf8');
    assert.equal(model.pollStatusFile(file, 30000), true);
    assert.equal(computePetState(model, 30000), 'working');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('persistence keeps dismissed keys and retained done tasks', () => {
  const model = new PetState();
  model.accept(
    makeStatus(
      [
        makeTask({ id: 'a', state: 'done', finishedAt: 500, since: null }),
        makeTask({ id: 'b', state: 'done', finishedAt: 600, since: null }),
      ],
      600,
    ),
    600,
  );
  const dismissedTask = model.visibleTasks.find((task) => task.id === 'a');
  model.dismiss(taskKey(dismissedTask));
  const snapshot = model.persistence();
  assert.equal(snapshot.dismissed.length, 1);
  assert.deepEqual(snapshot.retained.map((task) => task.id), ['b']);

  const restored = new PetState({ dismissed: snapshot.dismissed, retained: snapshot.retained });
  restored.accept(
    makeStatus(
      [
        makeTask({ id: 'a', state: 'done', finishedAt: 500, since: null }),
        makeTask({ id: 'b', state: 'done', finishedAt: 600, since: null }),
      ],
      2000,
    ),
    2000,
  );
  assert.deepEqual(restored.visibleTasks.map((task) => task.id), ['b']);
});
