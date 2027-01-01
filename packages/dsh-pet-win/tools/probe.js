#!/usr/bin/env node
'use strict';

/* Raw sampling helpers, mirroring the macOS app's --disk/--memory/--cpu-probe. */

const { DiskProbe, MemoryProbe, CPUProbe, formatBytes } = require('../lib/metrics');

const GIB = 1024 ** 3;
const args = new Set(process.argv.slice(2));
const all = args.size === 0;

function printDisk() {
  const info = new DiskProbe().read();
  if (!info) {
    console.log('disk: unavailable');
    return;
  }
  console.log(
    `disk: total=${info.total} free=${info.free} freeGiB=${(info.free / GIB).toFixed(2)} ` +
      `freeText="${formatBytes(info.free)}" totalText="${formatBytes(info.total)}"`,
  );
}

function printMemory() {
  const info = MemoryProbe.read();
  if (!info) {
    console.log('memory: unavailable');
    return;
  }
  console.log(
    `memory: total=${info.total} used=${info.used} percent=${Math.round((info.used / info.total) * 100)} ` +
      `usedText="${formatBytes(info.used)}" totalText="${formatBytes(info.total)}"`,
  );
}

function printCpuAndExit() {
  const probe = new CPUProbe();
  probe.read();
  setTimeout(() => {
    const info = probe.read();
    if (!info) console.log('cpu: unavailable');
    else console.log(`cpu: usage=${info.usagePercent} cores=${info.cores}`);
    process.exit(0);
  }, 700);
}

if (args.has('--disk-probe')) printDisk();
if (args.has('--memory-probe')) printMemory();
if (args.has('--cpu-probe')) {
  printCpuAndExit();
} else if (all) {
  printDisk();
  printMemory();
  printCpuAndExit();
}
