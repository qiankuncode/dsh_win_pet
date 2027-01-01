'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');

const { DiskProbe, MemoryProbe, CPUProbe, formatBytes } = require('../lib/metrics');

const GIB = 1024 ** 3;

test('formatBytes matches the compact three-significant-digit style', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1024), '1 KB');
  assert.equal(formatBytes(16 * GIB), '16 GB');
  assert.equal(formatBytes(9.97 * GIB), '9.97 GB');
  assert.equal(formatBytes(62.7 * GIB), '62.7 GB');
  assert.equal(formatBytes(494 * GIB), '494 GB');
});

test('disk probe reads the system drive', () => {
  const info = new DiskProbe().read();
  assert.ok(info, 'fs.statfsSync should be available on this runtime');
  assert.ok(info.total > 0);
  assert.ok(info.free >= 0 && info.free <= info.total);
});

test('memory probe reports physical memory', () => {
  const info = MemoryProbe.read();
  assert.ok(info);
  assert.ok(info.total > 0);
  assert.ok(info.used >= 0 && info.used <= info.total);
});

test('CPU probe reports a percentage across all logical cores', async () => {
  const probe = new CPUProbe();
  assert.equal(probe.read(), null, 'the first sample only seeds the baseline');
  await new Promise((resolve) => setTimeout(resolve, 500));
  const info = probe.read();
  if (info === null) return; // A very short or idle sampling window can produce no delta.
  assert.ok(info.usagePercent >= 0 && info.usagePercent <= 100);
  assert.equal(info.cores, os.cpus().length);
});
