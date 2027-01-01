#!/usr/bin/env node
'use strict';

/* Start the pet with the Electron runtime that ships with DeepSeek Harness. */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const appDir = path.resolve(__dirname, '..');
const candidates = [
  process.env.DSH_ELECTRON,
  path.join(os.homedir(), '.dsh', 'electron', 'electron.exe'),
].filter(Boolean);

function exists(candidate) {
  try {
    return fs.existsSync(candidate);
  } catch {
    return false;
  }
}

const electron = candidates.find(exists);
if (!electron) {
  console.error('Electron runtime not found. Set DSH_ELECTRON to an electron.exe path.');
  process.exit(1);
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electron, [appDir, ...process.argv.slice(2)], {
  cwd: appDir,
  env,
  stdio: 'ignore',
  detached: true,
});
child.on('error', (error) => {
  console.error(error.message);
  process.exit(1);
});
child.unref();
console.log(`DSH Pet started with ${electron}`);
