'use strict';

const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const ROOT = __dirname;
const ENV_FILE = path.join(ROOT, '.env');
const DEFAULT_PORT = 3000;
const PORT = readEnvValue('PORT') || DEFAULT_PORT;
const HOST = '127.0.0.1';

let nodeServer = null;
let xamppStartedByUs = false;
let xamppRoot = null;
const PID_FILE = path.join(ROOT, '.run.pid');

function readEnvValue(name) {
  try {
    const text = fs.readFileSync(ENV_FILE, 'utf8');
    const line = text.split(/\r?\n/).find((x) => x.trim().startsWith(name + '='));
    if (!line) return '';
    return line.slice(name.length + 1).trim().replace(/^['"]|['"]$/g, '');
  } catch {
    return '';
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function commandExists(cmd) {
  const r = spawnSync(process.platform === 'win32' ? 'where.exe' : 'which', [cmd], {
    stdio: 'ignore',
    windowsHide: true,
  });
  return r.status === 0;
}

function findXamppRoot() {
  const candidates = [
    process.env.XAMPP_PATH,
    'C:\\xampp',
    'D:\\xampp',
    'E:\\xampp',
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'xampp'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'xampp'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    const root = path.resolve(candidate);
    if (
      fs.existsSync(path.join(root, 'xampp_start.exe')) &&
      fs.existsSync(path.join(root, 'xampp_stop.exe'))
    ) {
      return root;
    }
  }

  return null;
}

function launchWindows(file, args = [], options = {}) {
  return spawn(file, args, {
    cwd: options.cwd || ROOT,
    detached: Boolean(options.detached),
    stdio: options.stdio || 'ignore',
    windowsHide: false,
  });
}

function checkTcp(host, port, timeout = 800) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let finished = false;
    const done = (ok) => {
      if (finished) return;
      finished = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeout);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function httpHealth(timeout = 1000) {
  return new Promise((resolve) => {
    const req = http.get(`http://${HOST}:${PORT}/api/health`, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.setTimeout(timeout, () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

async function waitFor(fn, attempts, delayMs) {
  for (let i = 0; i < attempts; i += 1) {
    if (await fn()) return true;
    await sleep(delayMs);
  }
  return false;
}

function ensureNode() {
  if (!commandExists('node')) {
    throw new Error('Node.js غير مثبت. ثبّت Node.js LTS ثم شغّل RUN.bat مرة أخرى.');
  }
}

function ensureDependencies() {
  if (fs.existsSync(path.join(ROOT, 'node_modules', 'express')) &&
      fs.existsSync(path.join(ROOT, 'node_modules', 'mysql2'))) {
    return;
  }

  console.log('[1/4] أول تشغيل: تثبيت حزم Node.js...');
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npm, ['install'], {
    cwd: ROOT,
    stdio: 'inherit',
    windowsHide: false,
  });
  if (result.status !== 0) {
    throw new Error('فشل npm install. تأكد أن الإنترنت وNode.js شغالين.');
  }
}

async function startXampp() {
  xamppRoot = findXamppRoot();
  if (!xamppRoot) {
    throw new Error('لم أجد XAMPP. ثبّته في C:\\xampp أو عرّف XAMPP_PATH على مساره.');
  }

  console.log(`[2/4] تشغيل XAMPP من: ${xamppRoot}`);
  const startExe = path.join(xamppRoot, 'xampp_start.exe');

  try {
    launchWindows(startExe, [], { cwd: xamppRoot });
    xamppStartedByUs = true;
  } catch (err) {
    throw new Error(`تعذر تشغيل XAMPP: ${err.message}`);
  }

  const mysqlReady = await waitFor(() => checkTcp(HOST, 3306), 30, 1000);
  if (!mysqlReady) {
    throw new Error('MySQL لم يبدأ على المنفذ 3306. افتح XAMPP وتأكد أن MySQL يعمل وليس هناك برنامج آخر يستخدم المنفذ.');
  }

  // Apache may be unnecessary for the Node app, but the launcher intentionally starts it with XAMPP.
  console.log('[2/4] Apache وMySQL بدأا (أو كانا يعملان بالفعل).');
}

function startNodeServer() {
  console.log(`[3/4] تشغيل Node.js على http://localhost:${PORT}`);
  nodeServer = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    stdio: 'inherit',
    windowsHide: false,
  });

  fs.writeFileSync(PID_FILE, String(nodeServer.pid), 'utf8');
  nodeServer.on('exit', (code) => {
    try { fs.unlinkSync(PID_FILE); } catch {}
    if (code !== 0) {
      console.error(`Node.js توقف برمز ${code}.`);
    }
  });
}

async function openSite() {
  const ready = await waitFor(() => httpHealth(), 45, 1000);
  if (!ready) {
    throw new Error(`الموقع لم يستجب على http://localhost:${PORT}. راجع رسالة Node.js أعلاه.`);
  }

  console.log('[4/4] الموقع جاهز — فتح المتصفح...');
  const url = `http://localhost:${PORT}`;
  if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } else {
    const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
    spawn(opener, [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

async function main() {
  console.log('==============================================');
  console.log('  AhwakTV / Node.js + XAMPP Launcher');
  console.log('==============================================');

  ensureNode();
  ensureDependencies();
  await startXampp();
  startNodeServer();
  await openSite();

  console.log('\nالمشروع شغال. سيظل هذا النافذة مفتوحًا لعرض رسائل Node.js.');
  console.log('لإيقافه استخدم STOP.bat.\n');
}

async function shutdown() {
  try {
    if (nodeServer && !nodeServer.killed) {
      nodeServer.kill();
    }
  } catch {}

  if (xamppStartedByUs && xamppRoot) {
    const stopExe = path.join(xamppRoot, 'xampp_stop.exe');
    if (fs.existsSync(stopExe)) {
      try {
        launchWindows(stopExe, [], { cwd: xamppRoot });
      } catch {}
    }
  }
}

process.on('SIGINT', async () => {
  await shutdown();
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await shutdown();
  process.exit(0);
});

main().catch(async (err) => {
  console.error(`\n❌ ${err.message}\n`);
  await shutdown();
  process.exit(1);
});
