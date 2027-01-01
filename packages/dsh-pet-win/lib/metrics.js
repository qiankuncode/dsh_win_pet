'use strict';

const fs = require('node:fs');
const os = require('node:os');

/**
 * Windows system probes. Pure Node APIs, no native dependencies.
 *
 * Disk: fs.statfsSync (available in Node 18.15+, bundled with Electron).
 * Memory: os.totalmem/os.freemem (GlobalMemoryStatusEx under libuv).
 * CPU: delta of os.cpus() cumulative times between two samples.
 */

function formatBytes(bytes) {
  let value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  let decimals;
  if (value >= 100) decimals = 0;
  else if (value >= 10) decimals = 1;
  else decimals = 2;
  let text = value.toFixed(decimals);
  if (text.includes('.')) text = text.replace(/0+$/, '').replace(/\.$/, '');
  return `${text} ${units[unit]}`;
}

function defaultDiskRoot() {
  if (process.env.DSH_PET_DISK_ROOT) return process.env.DSH_PET_DISK_ROOT;
  const drive = process.env.SystemDrive;
  if (drive && /^[A-Za-z]:$/.test(drive)) return `${drive}\\`;
  return 'C:\\';
}

class DiskProbe {
  constructor(root = defaultDiskRoot()) {
    this.root = root;
  }

  /** @returns {{total: number, free: number}|null} */
  read() {
    try {
      const stats = fs.statfsSync(this.root);
      const blockSize = Number(stats.bsize);
      const total = Number(stats.blocks) * blockSize;
      let free = Number(stats.bavail) * blockSize;
      if (!(free > 0)) free = Number(stats.bfree) * blockSize;
      if (Number.isFinite(total) && total > 0 && Number.isFinite(free) && free >= 0) {
        return { total, free };
      }
    } catch {
      /* fs.statfsSync is missing on very old runtimes or the drive is unavailable. */
    }
    return null;
  }
}

const MemoryProbe = {
  /** @returns {{total: number, used: number}|null} */
  read() {
    const total = os.totalmem();
    const free = os.freemem();
    if (!Number.isFinite(total) || total <= 0) return null;
    return { total, used: Math.max(0, total - free) };
  },
};

class CPUProbe {
  constructor() {
    this.previous = null;
  }

  /** @returns {{usagePercent: number, cores: number}|null} */
  read() {
    const cpus = os.cpus();
    if (!Array.isArray(cpus) || cpus.length === 0) return null;
    const current = cpus.map((cpu) => {
      const times = cpu.times ?? {};
      return {
        idle: Number(times.idle) || 0,
        total:
          (Number(times.user) || 0) +
          (Number(times.nice) || 0) +
          (Number(times.sys) || 0) +
          (Number(times.idle) || 0) +
          (Number(times.irq) || 0),
      };
    });
    const previous = this.previous;
    this.previous = current;
    if (!previous || previous.length !== current.length) return null;

    let idleDelta = 0;
    let totalDelta = 0;
    for (let index = 0; index < current.length; index += 1) {
      const total = Math.max(0, current[index].total - previous[index].total);
      const idle = Math.max(0, Math.min(total, current[index].idle - previous[index].idle));
      totalDelta += total;
      idleDelta += idle;
    }
    if (totalDelta <= 0) return null;
    const usagePercent = Math.round(((totalDelta - idleDelta) / totalDelta) * 100);
    return {
      usagePercent: Math.max(0, Math.min(100, usagePercent)),
      cores: current.length,
    };
  }
}

module.exports = { DiskProbe, MemoryProbe, CPUProbe, formatBytes, defaultDiskRoot };
