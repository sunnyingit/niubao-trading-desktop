const { app, BrowserWindow, WebContentsView, Menu, shell, dialog, ipcMain, nativeImage, screen } = require('electron');
const { spawn, execSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const electron = require('electron');
const host = require('./host');

function appIconPath() {
  return path.join(__dirname, 'icon.png');
}

function applyDockIcon() {
  if (process.platform !== 'darwin' || !app.dock) return;
  try {
    const img = nativeImage.createFromPath(appIconPath());
    if (!img.isEmpty()) app.dock.setIcon(img);
  } catch { /* ignore */ }
}

const PORT = process.env.PORT || '8081';
// HARNESS_URL 畸形时别在 require 期直接崩，退回默认地址
function resolveBase() {
  const raw = (process.env.HARNESS_URL || `http://127.0.0.1:${PORT}`).replace(/\/$/, '');
  try { return new URL(raw).origin; } catch { return `http://127.0.0.1:${PORT}`; }
}
const BASE = resolveBase();

const PAGES = {
  market: `${BASE}/market.html`,
  index: `${BASE}/`,
  dialog: `${BASE}/dialog.html`,
  space: `${BASE}/space.html`,
  settings: `${BASE}/settings.html`,
  logs: `${BASE}/settings.html#logs`,
};

let win = null;
let splash = null;
let setupWin = null;
let setupResolve = null;
let backend = null;
let spawnedBackend = false;
let hostApi = null;
// 常驻页面：切走不销毁，问问/研判的流式输出可继续，回来接着看。
const pageViews = Object.create(null);
let activePageKey = '';

// 单实例：必须赶在启动后端之前。第二个实例会杀掉占着端口的第一个实例的后端，所以直接退出。
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showMainWindow());
}
let startHidden = false;
// before-quit 置位：后端退出回调里据此区分「正常关」和「崩了要拉起」
let appQuitting = false;
let stockBackend = null;
let spawnedStockBackend = false;

function runtimeRoot() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'runtime');
  return path.join(__dirname, 'runtime');
}

function stockAgentDir() {
  const bundled = path.join(runtimeRoot(), 'stock-agent');
  if (fs.existsSync(path.join(bundled, 'app', 'main.py'))) return bundled;
  if (process.env.STOCK_AGENT_DIR) return process.env.STOCK_AGENT_DIR;
  return path.resolve(__dirname, '..', '..', 'stock_agent_assitant');
}

function stockVenvRoot() {
  return path.join(runtimeRoot(), 'stock-venv');
}

function stockSitePackages() {
  return path.join(stockVenvRoot(), 'site-packages');
}

function stockSiteReady() {
  const site = stockSitePackages();
  return fs.existsSync(site) && fs.existsSync(path.join(stockVenvRoot(), '.relocatable'));
}

function stockPythonBin() {
  // Relocatable layout: always run the bundled interpreter with PYTHONPATH=site-packages.
  if (stockSiteReady() && fs.existsSync(pythonBin())) return pythonBin();
  if (fs.existsSync(pythonBin())) return pythonBin();
  return process.env.STOCK_AGENT_PYTHON || 'python3';
}

function stockDataDir() {
  return path.join(app.getPath('userData'), 'stock-data');
}

function stockLogPath() {
  return path.join(app.getPath('userData'), 'stock-backend.log');
}

/** 异步跑子进程并把输出写进日志，超时杀掉。绝不阻塞主进程。 */
function runLogged(cmd, args, log, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => { if (!settled) { settled = true; clearTimeout(timer); resolve(ok); } };
    let p;
    try {
      p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch { resolve(false); return; }
    const timer = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* ignore */ } }, timeoutMs || 10 * 60 * 1000);
    p.stdout.on('data', (d) => log.write(d));
    p.stderr.on('data', (d) => log.write(d));
    p.on('error', () => done(false));
    p.on('exit', (code) => done(code === 0));
  });
}

/** Cross-builds ship wheels only; fill site-packages once on first launch. */
async function ensureStockVenv() {
  if (stockSiteReady()) return true;
  const agent = path.join(runtimeRoot(), 'stock-agent');
  const req = path.join(agent, 'requirements.txt');
  const basePy = pythonBin();
  if (!fs.existsSync(path.join(agent, 'app', 'main.py')) || !fs.existsSync(req) || !fs.existsSync(basePy)) {
    return false;
  }
  const venv = stockVenvRoot();
  const site = stockSitePackages();
  fs.mkdirSync(path.dirname(stockLogPath()), { recursive: true });
  const log = fs.createWriteStream(stockLogPath(), { flags: 'a' });
  try {
    log.write(`[stock-venv] creating relocatable site-packages with ${basePy}\n`);
    fs.mkdirSync(site, { recursive: true });
    const wheels = path.join(runtimeRoot(), 'stock-wheels');
    await runLogged(basePy, ['-m', 'pip', 'install', '--upgrade', 'pip'], log, 5 * 60 * 1000);
    const ok = await runLogged(basePy, ['-m', 'pip', 'install', '--target', site]
      .concat(fs.existsSync(wheels) ? ['--find-links', wheels] : [])
      .concat(['-r', req]), log, 30 * 60 * 1000);
    if (!ok) throw new Error('pip install failed (see stock-backend.log)');
    fs.writeFileSync(path.join(venv, '.relocatable'), 'relocatable=1\n');
    if (process.platform !== 'win32') {
      const bin = path.join(venv, 'bin');
      fs.mkdirSync(bin, { recursive: true });
      const link = path.join(bin, 'python3');
      try {
        fs.rmSync(link, { force: true });
        fs.symlinkSync(path.join('..', '..', 'python', 'bin', 'python3'), link);
      } catch { /* ignore */ }
    }
    log.write('[stock-venv] ready\n');
    return stockSiteReady();
  } catch (err) {
    log.write(`[stock-venv] failed: ${err && err.message ? err.message : err}\n`);
    return false;
  } finally {
    try { log.end(); } catch { /* ignore */ }
  }
}

function webBinary() {
  const name = process.platform === 'win32' ? 'pabuddy-web.exe' : 'pabuddy-web';
  return path.join(runtimeRoot(), 'bin', name);
}

function pythonBin() {
  if (process.platform === 'win32') return path.join(runtimeRoot(), 'python', 'python.exe');
  return path.join(runtimeRoot(), 'python', 'bin', 'python3');
}

function pythonBinDir() {
  if (process.platform === 'win32') return path.join(runtimeRoot(), 'python');
  return path.join(runtimeRoot(), 'python', 'bin');
}

function nodeBinDir() {
  if (process.platform === 'win32') return path.join(runtimeRoot(), 'node');
  return path.join(runtimeRoot(), 'node', 'bin');
}

function gitBinDirs() {
  const git = path.join(runtimeRoot(), 'git');
  if (process.platform !== 'win32') return [];
  return [
    path.join(git, 'usr', 'bin'),
    path.join(git, 'cmd'),
    path.join(git, 'mingw64', 'bin'),
  ];
}

function npmPrefix() {
  return path.join(app.getPath('userData'), 'npm-global');
}

function npmBinDir() {
  if (process.platform === 'win32') return npmPrefix();
  return path.join(npmPrefix(), 'bin');
}

function bundledNodeModules() {
  return path.join(runtimeRoot(), 'node-packages', 'node_modules');
}

function userNodeModules() {
  if (process.platform === 'win32') return path.join(npmPrefix(), 'node_modules');
  return path.join(npmPrefix(), 'lib', 'node_modules');
}

function userConfigPath() {
  return path.join(app.getPath('userData'), 'config.yaml');
}

function webLogPath() {
  return path.join(app.getPath('userData'), 'web.log');
}

function parseYamlApiKey(text) {
  const m = String(text || '').match(/api_key:\s*["']?([^"'#\n]+)/);
  if (!m) return '';
  const v = m[1].trim().replace(/^["']|["']$/g, '');
  if (!v || v === '""' || v === "''") return '';
  return v;
}

function readApiKeyFromFile(p) {
  try {
    if (!p || !fs.existsSync(p)) return '';
    return parseYamlApiKey(fs.readFileSync(p, 'utf8'));
  } catch {
    return '';
  }
}

function readConfiguredApiKey() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY.trim();
  // Packaged installs only read the user-data config — never the bundle copy
  // (prepare-runtime ships an empty api_key; older zips may still have a key).
  const candidates = app.isPackaged
    ? [userConfigPath()]
    : [
      userConfigPath(),
      path.resolve(__dirname, '..', 'web', 'config.yaml'),
      path.join(runtimeRoot(), 'config.yaml'),
    ];
  for (const p of candidates) {
    const key = readApiKeyFromFile(p);
    if (key) return key;
  }
  return '';
}

/** Write llm.api_key (+ optional model) into userData/config.yaml. */
function writeUserApiKey(apiKey, opts = {}) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('API Key 为空');
  const p = userConfigPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  let text = '';
  try {
    if (fs.existsSync(p)) text = fs.readFileSync(p, 'utf8');
  } catch {
    text = '';
  }
  const keyLine = `  api_key: ${JSON.stringify(key)}`;
  if (/^\s*api_key:\s*/m.test(text)) {
    text = text.replace(/^\s*api_key:\s*.*$/m, keyLine);
  } else if (/^llm:/m.test(text)) {
    text = text.replace(/^(llm:)\s*$/m, `llm:\n${keyLine}`);
    if (!/^\s*api_key:\s*/m.test(text)) {
      text = text.replace(/^(llm:)/m, `llm:\n${keyLine}`);
    }
  } else {
    text += `${text && !text.endsWith('\n') ? '\n' : ''}llm:\n${keyLine}\n`;
  }
  const model = String((opts && opts.model) || '').trim();
  if (model) {
    const modelLine = `  model: ${model}`;
    if (/^\s*model:\s*/m.test(text)) {
      text = text.replace(/^\s*model:\s*.*$/m, modelLine);
    } else {
      text = text.replace(/^\s*api_key:\s*.*$/m, (m) => `${m}\n${modelLine}`);
    }
  }
  fs.writeFileSync(p, text, { encoding: 'utf8', mode: 0o600 });
}

function showSetupWindow() {
  return new Promise((resolve) => {
    if (setupWin && !setupWin.isDestroyed()) {
      setupWin.focus();
      setupResolve = resolve;
      return;
    }
    setupResolve = resolve;
    const isMac = process.platform === 'darwin';
    setupWin = new BrowserWindow({
      width: 980,
      height: 700,
      minWidth: 720,
      minHeight: 560,
      resizable: true,
      title: '牛宝',
      backgroundColor: '#ffffff',
      icon: appIconPath(),
      titleBarStyle: isMac ? 'hiddenInset' : 'default',
      trafficLightPosition: isMac ? { x: 14, y: 14 } : undefined,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    setupWin.loadFile(path.join(__dirname, 'setup.html'));
    setupWin.on('closed', () => {
      setupWin = null;
      if (setupResolve) {
        const done = setupResolve;
        setupResolve = null;
        done({ skipped: true, closed: true });
      }
    });
  });
}

function closeSetupWindow(result) {
  if (setupResolve) {
    const done = setupResolve;
    setupResolve = null;
    done(result || { skipped: false });
  }
  if (setupWin && !setupWin.isDestroyed()) {
    setupWin.close();
  }
  setupWin = null;
}

ipcMain.handle('save-api-key', async (_evt, key, opts) => {
  try {
    writeUserApiKey(key, opts || {});
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

ipcMain.handle('finish-setup', async (_evt, opts) => {
  closeSetupWindow({ skipped: !!(opts && opts.skipped) });
  return { ok: true };
});

ipcMain.handle('open-external', async (_evt, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    await shell.openExternal(url);
  }
  return { ok: true };
});

function parseEnvFileValue(text, key) {
  const re = new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm');
  const m = String(text || '').match(re);
  if (!m) return '';
  return m[1].trim().replace(/^["']|["']$/g, '');
}

function readEnvFileKey(filePath, key) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return '';
    return parseEnvFileValue(fs.readFileSync(filePath, 'utf8'), key);
  } catch {
    return '';
  }
}

/** Tushare token stays out of the .app; prefer env / userData / sibling repo .env. */
function readConfiguredTushareToken() {
  if (process.env.TUSHARE_TOKEN) return process.env.TUSHARE_TOKEN.trim();
  const candidates = [
    path.join(stockDataDir(), '.env'),
    path.join(app.getPath('userData'), '.env'),
  ];
  if (!app.isPackaged) {
    candidates.push(path.join(stockAgentDir(), '.env'));
    candidates.push(path.resolve(__dirname, '..', '..', 'stock_agent_assitant', '.env'));
  }
  for (const p of candidates) {
    const token = readEnvFileKey(p, 'TUSHARE_TOKEN');
    if (token) return token;
  }
  return '';
}

function probeHealth() {
  return new Promise((resolve) => {
    const req = http.get(`${BASE}/healthz`, (res) => {
      resolve(res.statusCode === 200);
      res.resume();
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForHealth(ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await probeHealth()) return true;
    if (spawnedBackend && !backend) return false;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function backendEnv(apiKey) {
  const sep = process.platform === 'win32' ? ';' : ':';
  fs.mkdirSync(npmBinDir(), { recursive: true });
  const extras = [pythonBinDir(), nodeBinDir(), npmBinDir(), ...gitBinDirs()]
    .filter((d) => fs.existsSync(d));
  const pathKey = process.platform === 'win32' ? 'Path' : 'PATH';
  const env = { ...process.env };
  env[pathKey] = [...extras, process.env[pathKey] || process.env.PATH || ''].join(sep);
  env.PATH = env[pathKey];
  env.PORT = String(new URL(BASE).port || PORT);
  if (apiKey) env.DEEPSEEK_API_KEY = apiKey;
  // Prefer the writable user config so keys never need to live inside the .app.
  const userCfg = userConfigPath();
  const bundledConfig = path.join(runtimeRoot(), 'config.yaml');
  if (fs.existsSync(userCfg)) env.WEB_DEMO_CONFIG = userCfg;
  else if (fs.existsSync(bundledConfig)) env.WEB_DEMO_CONFIG = bundledConfig;
  env.WEB_DEMO_DATA_DIR = path.join(app.getPath('userData'), 'data');
  env.WEB_DEMO_LOG_FILE = webLogPath();
  env.WEB_DEMO_PYTHON_CACHE_DIR = path.join(app.getPath('userData'), 'python-venv');
  const py = pythonBin();
  if (fs.existsSync(py)) env.HARNESS_PYTHON_BIN = py;
  const skills = path.join(runtimeRoot(), 'skills');
  if (fs.existsSync(skills)) env.HARNESS_SKILLS_DIR = skills;
  const agents = path.join(runtimeRoot(), 'agents');
  if (fs.existsSync(agents)) env.HARNESS_AGENTS_DIR = agents;
  const wheels = path.join(runtimeRoot(), 'wheels');
  if (fs.existsSync(wheels)) env.PIP_FIND_LINKS = wheels;
  env.npm_config_prefix = npmPrefix();
  env.NPM_CONFIG_PREFIX = npmPrefix();
  env.npm_config_cache = path.join(app.getPath('userData'), 'npm-cache');
  env.COREPACK_HOME = path.join(app.getPath('userData'), 'corepack');
  const nodePath = [bundledNodeModules(), userNodeModules()].filter((d) => fs.existsSync(d));
  if (nodePath.length) {
    const existing = (env.NODE_PATH || '').split(sep).filter(Boolean);
    env.NODE_PATH = [...nodePath, ...existing].join(sep);
  }
  return env;
}

function freeListenPort(port) {
  const p = String(port);
  try {
    let pids = [];
    if (process.platform === 'win32') {
      // netstat 的地址列是 `0.0.0.0:8081`：端口后必须跟空白，
      // 否则 includes(':8081') 会误杀监听 :80810 / :18081 的无辜进程
      const portRe = new RegExp(`:${p}\\s`);
      const out = execSync('netstat -ano', { encoding: 'utf8' });
      for (const line of out.split(/\r?\n/)) {
        if (!portRe.test(line) || !/LISTENING/i.test(line)) continue;
        const pid = line.trim().split(/\s+/).pop();
        if (pid && /^\d+$/.test(pid) && pid !== '0') pids.push(pid);
      }
    } else {
      const out = execSync(`lsof -nP -iTCP:${p} -sTCP:LISTEN -t`, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      pids = out ? out.split(/\n/).filter(Boolean) : [];
    }
    for (const pid of [...new Set(pids)]) {
      try {
        if (process.platform === 'win32') execSync(`taskkill /F /PID ${pid}`, { stdio: 'ignore' });
        else process.kill(Number(pid), 'SIGTERM');
      } catch { /* already gone */ }
    }
    if (pids.length) console.log(`freed port ${p} (killed ${pids.join(', ')})`);
  } catch {
    // nothing listening
  }
}

function startBackend(apiKey) {
  const bundled = webBinary();
  const env = backendEnv(apiKey);
  const logPath = webLogPath();
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const log = fs.createWriteStream(logPath, { flags: 'a' });

  // Packaged: always the binary that was just built into the app.
  // Unpackaged: always `go run` so edits to web/static/*.html show up without make mac.
  // (runtime/bin/pabuddy-web is a snapshot and will look "not latest" if we spawn it in dev.)
  if (app.isPackaged) {
    if (!fs.existsSync(bundled)) return false;
    const args = env.WEB_DEMO_CONFIG ? ['-config', env.WEB_DEMO_CONFIG] : [];
    backend = spawn(bundled, args, {
      cwd: app.getPath('userData'),
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } else {
    const webDir = path.resolve(__dirname, '..', 'web');
    // detached 建独立进程组：go run 的服务是孙进程，退出时按组杀才能一起带走
    // （实测 macOS 上 SIGTERM 只打 go run 本体，孙进程会孤儿化继续占端口）
    backend = spawn('go', ['run', '../cmd/web'], {
      cwd: webDir,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    });
  }
  backend.on('error', (err) => {
    log.write(String(err) + '\n');
    console.error('web backend spawn error:', err);
  });
  spawnedBackend = true;
  backend.stdout.on('data', (d) => { process.stdout.write(d); log.write(d); });
  backend.stderr.on('data', (d) => { process.stderr.write(d); log.write(d); });
  backend.on('exit', (code, signal) => {
    log.end();
    if (spawnedBackend) {
      console.error(`web backend exited (code=${code}, signal=${signal})`);
    }
    spawnedBackend = false;
    backend = null;
    // 使用中挂掉要自愈，否则客户端变成连不上的白屏僵尸；连续崩就别再拉了
    if (!appQuitting) scheduleBackendRespawn(code, signal);
  });
  return true;
}

let backendRestarts = 0;
function reloadAllPages() {
  Object.keys(pageViews).forEach((k) => {
    try {
      const wc = pageViews[k] && pageViews[k].webContents;
      if (wc && !wc.isDestroyed()) wc.reload();
    } catch { /* ignore */ }
  });
}
function scheduleBackendRespawn(code, signal) {
  if (backendRestarts >= 3) {
    dialog.showErrorBox(
      '牛宝',
      '内置服务连续退出，不再自动重启。\n请查看日志：\n' + webLogPath()
    );
    app.quit();
    return;
  }
  backendRestarts += 1;
  const wait = 1500 * backendRestarts;
  console.log(`[watchdog] web backend respawn in ${wait}ms (#${backendRestarts}, code=${code} signal=${signal})`);
  setTimeout(async () => {
    if (appQuitting || (backend && !backend.killed)) return;
    if (!startBackend(readConfiguredApiKey())) return;
    if (await waitForHealth(20000)) {
      backendRestarts = 0;
      reloadAllPages();
      console.log('[watchdog] web backend back, pages reloaded');
    }
  }, wait);
}

function showSplash() {
  if (splash && !splash.isDestroyed()) return;
  splash = new BrowserWindow({
    width: 400,
    height: 240,
    resizable: false,
    frame: false,
    title: '牛宝',
    backgroundColor: '#ffe8e4',
    icon: appIconPath(),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  splash.loadFile(path.join(__dirname, 'splash.html'));
}

function closeSplash() {
  if (splash && !splash.isDestroyed()) splash.close();
  splash = null;
}

function showMainWindow() {
  if (!app.isReady()) return;
  if (!win || win.isDestroyed()) { createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function pageKeyFromUrl(url) {
  let u;
  try { u = new URL(String(url || ''), BASE); } catch { return 'other'; }
  const p = (u.pathname || '/').replace(/\/+$/, '') || '/';
  if (p.endsWith('market.html') || p.endsWith('/market')) return 'market';
  if (p.endsWith('dialog.html') || p.endsWith('dailog.html')) return 'dialog';
  if (p.endsWith('space.html')) return 'space';
  if (p.endsWith('settings.html')) return 'settings';
  if (p.endsWith('holdings.html')) return 'holdings';
  if (p.endsWith('scan.html')) return 'scan';
  if (p.endsWith('tasks.html')) return 'tasks';
  if (p === '/' || p.endsWith('index.html')) return 'index';
  return p;
}

function isAppPageUrl(url) {
  try {
    const u = new URL(String(url || ''), BASE);
    if (u.origin !== new URL(BASE).origin) return false;
    return pageKeyFromUrl(u.href) !== 'other' || /\.html$/i.test(u.pathname);
  } catch {
    return false;
  }
}

function urlIntent(url) {
  try {
    const u = new URL(String(url || ''), BASE);
    return {
      text: u.searchParams.get('text') || '',
      analyst: u.searchParams.get('analyst') || '',
      session: u.searchParams.get('session') || '',
      stock: u.searchParams.get('stock') || u.searchParams.get('code') || '',
      hash: u.hash || '',
    };
  } catch {
    return { text: '', analyst: '', session: '', stock: '', hash: '' };
  }
}

function shouldReloadPage(key, url) {
  const view = pageViews[key];
  if (!view || !view.webContents || view.webContents.isDestroyed()) return true;
  const next = urlIntent(url);
  // 市场页「问大盘/新闻」等深链：有 text 或 analyst 都必须重载，否则常驻对话页吃不到参数。
  if (next.text || next.analyst) return true;
  let curUrl = '';
  try { curUrl = view.webContents.getURL(); } catch { return true; }
  const cur = urlIntent(curUrl);
  if (next.session && next.session !== cur.session) return true;
  if (next.stock && next.stock !== cur.stock) return true;
  if (next.hash && next.hash !== cur.hash) return true;
  return false;
}

function insertChromeCSS(wc) {
  if (!wc || wc.isDestroyed() || wc._chromeCSS) return;
  wc.insertCSS(`
    html { --electron-title-pad: 0px; }
    .navbar { padding-left: var(--electron-title-pad) !important; -webkit-app-region: drag; }
    .navbar .brand, .navbar .nav-right, .navbar .back-btn,
    .navbar .nav-tabs, .navbar button { -webkit-app-region: no-drag; }
    body > div > header {
      padding-left: var(--electron-title-pad) !important;
      box-sizing: border-box !important;
      -webkit-app-region: drag;
    }
    body > div > header a,
    body > div > header button,
    body > div > header input,
    body > div > header textarea,
    body > div > header select { -webkit-app-region: no-drag; }
    body > div > header button,
    body > div > header button *,
    body > div > header a.head-pill,
    body > div > header a.head-pill * { cursor: pointer !important; }
    body > div > header button:disabled,
    body > div > header button:disabled * { cursor: default !important; }
  `).then(() => { if (!wc.isDestroyed()) wc._chromeCSS = true; }).catch(() => {});
}

function layoutActivePage() {
  if (!win || win.isDestroyed() || !activePageKey) return;
  const view = pageViews[activePageKey];
  if (!view) return;
  const b = win.getContentBounds();
  // Guard against transient 0×0 bounds mid fullscreen transition.
  if (!b.width || !b.height) return;
  // WebContentsView 没有 setAutoResize；窗口 resize 事件会重新走到这里补边界。
  view.setBounds({ x: 0, y: 0, width: b.width, height: b.height });
}

// macOS leave-full-screen / unmaximize often fires before content bounds settle;
// one resize tick is not enough — re-apply for a few frames.
let layoutTimer = 0;
function scheduleLayoutActivePage() {
  layoutActivePage();
  if (layoutTimer) clearTimeout(layoutTimer);
  let n = 0;
  const tick = () => {
    layoutActivePage();
    n += 1;
    if (n < 4) layoutTimer = setTimeout(tick, 40 * n);
    else layoutTimer = 0;
  };
  layoutTimer = setTimeout(tick, 16);
}

function attachPageView(view) {
  const wc = view.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (event, url) => {
    if (!isAppPageUrl(url)) return;
    event.preventDefault();
    const key = pageKeyFromUrl(url);
    // 同页无新意图：留在常驻实例，避免把进行中的流拆掉。
    if (key === activePageKey && !shouldReloadPage(key, url)) return;
    loadPage(url);
  });
  // 每次导航都是新文档，标题栏 CSS 要重插；同一文档内切页不重复插。
  wc.on('did-finish-load', () => { wc._crashCount = 0; wc._chromeCSS = false; insertChromeCSS(wc); });
  // 渲染进程崩溃/被杀（OOM、段错误等）时自动整页重载，别让用户对着白屏。
  // 连续崩就别无限拉，避免崩溃循环把 CPU 和日志打爆。
  wc.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return;
    wc._crashCount = (wc._crashCount || 0) + 1;
    if (wc._crashCount > 3) {
      console.error(`[crash] renderer keeps crashing (${details.reason}), stop auto-reload:`, wc.getURL());
      return;
    }
    console.error(`[crash] page renderer gone (${details.reason}), reloading`, wc.getURL());
    setTimeout(() => {
      try {
        if (!wc.isDestroyed()) wc.reload();
      } catch (err) {
        console.error('[crash] reload after renderer crash failed:', err);
      }
    }, 800);
  });
  // 主线程卡死只记日志；研判长渲染可能短暂触发，自动 reload 会误杀进行中的流。
  wc.on('unresponsive', () => console.warn('[warn] page renderer unresponsive:', wc.getURL()));
  wc.on('responsive', () => console.info('[info] page renderer responsive again:', wc.getURL()));
}

// 各页面自己的底色：视图先铺同色，页面渲染跟上之前不会闪白。
const PAGE_BG = { index: '#ffffff', settings: '#EEF0F3', scan: '#EEF0F3' };

function makePageView(key) {
  const view = new WebContentsView({
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // 只有流式页面（问问/研判）切到后台也要继续渲染 SSE；其余页面
      // 隐藏时允许 Chromium 节流定时器和动画，别让常驻页面白烧 CPU。
      backgroundThrottling: key === 'dialog' || key === 'index',
      backgroundColor: PAGE_BG[key] || '#F1F2F4',
    },
  });
  attachPageView(view);
  // 所有页面视图常挂在 contentView 上，切换只改可见性：
  // BrowserView 的 remove/set 每次都要重建合成表面，是切页卡顿的老根源。
  win.contentView.addChildView(view);
  view.setVisible(false);
  return view;
}

// 切回常驻页面时给一个很轻的入场：盖一层页面底色的遮罩再淡出。
// 不碰 body 的 transform/opacity——市场页 body 里嵌着 iframe，
// 对它做 transform 会拖着整个合成层位移，页面看起来在抖。
function playPageIn(wc) {
  if (!wc || wc.isDestroyed()) return;
  try {
    wc.executeJavaScript(`(() => {
      const b = document.body; if (!b) return;
      let o = document.getElementById('__pIn');
      if (!o) {
        o = document.createElement('div');
        o.id = '__pIn';
        const bg = getComputedStyle(b).backgroundColor;
        o.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;background:' + (bg && bg !== 'rgba(0, 0, 0, 0)' ? bg : '#FFFFFF');
        b.appendChild(o);
      }
      o.style.opacity = '1';
      o.getAnimations().forEach((a) => a.cancel());
      requestAnimationFrame(() => {
        o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out' })
          .onfinish = () => o.remove();
      });
    })()`, false).catch(() => {});
  } catch { /* ignore */ }
}

function loadPage(url) {
  if (!win || win.isDestroyed()) return;
  const target = String(url || PAGES.market);
  const key = pageKeyFromUrl(target);
  let view = pageViews[key];
  const first = !view || !view.webContents || view.webContents.isDestroyed();
  if (first) {
    view = makePageView(key);
    pageViews[key] = view;
  }
  const prev = activePageKey && activePageKey !== key ? pageViews[activePageKey] : null;
  activePageKey = key;
  // 先按当前窗口摆好边界，再亮新页、同一拍里隐掉旧页：
  // 合成器一次合成完成切换，中间不会露出窗口底色。
  layoutActivePage();
  view.setVisible(true);
  if (prev && prev !== view) {
    try { prev.setVisible(false); } catch { /* ignore */ }
  }
  if (first || shouldReloadPage(key, target)) {
    view.webContents.loadURL(target);
  } else {
    insertChromeCSS(view.webContents);
    if (prev) playPageIn(view.webContents);
  }
  if (!win.isVisible() && !startHidden) win.show();
}

// 首次切到一个页面要整页加载才看得到内容；启动后闲时把最常用的
// 研判/问问/交易先在后台备好（错开时间，不跟启动抢资源），切过去就秒开。
// 内存紧张的机器（<700MB 空闲）跳过，别为秒开把系统拖进交换。
function prewarmPages() {
  let tight = false;
  try { tight = process.getSystemMemoryInfo().free < 700 * 1024; } catch { /* ignore */ }
  if (tight) { console.log('[prewarm] skip: memory tight'); return; }
  let delay = 6000;
  for (const key of ['index', 'dialog', 'holdings']) {
    setTimeout(() => {
      if (win && !win.isDestroyed() && !pageViews[key]) {
        const view = makePageView(key);
        pageViews[key] = view;
        view.webContents.loadURL(PAGES[key]);
      }
    }, delay);
    delay += 6000;
  }
}

// 长期挂在托盘跑，日志不能无限追加：超过 8MB 就轮一份 .old 出来
function rotateLog(p, maxBytes) {
  try {
    const st = fs.statSync(p);
    if (st.size > (maxBytes || 8 * 1024 * 1024)) {
      fs.renameSync(p, p + '.old');
    }
  } catch { /* 没有或不生效就算了 */ }
}

function buildMenu() {
  const pageItems = [
    { label: '市场', accelerator: 'CmdOrCtrl+1', click: () => loadPage(PAGES.market) },
    { label: '工作台', accelerator: 'CmdOrCtrl+2', click: () => loadPage(PAGES.index) },
    { label: '对话', accelerator: 'CmdOrCtrl+3', click: () => loadPage(PAGES.dialog) },
    { label: '个人工作区', accelerator: 'CmdOrCtrl+4', click: () => loadPage(PAGES.space) },
    { label: '设置', accelerator: 'CmdOrCtrl+,', click: () => loadPage(PAGES.settings) },
    { label: '运行日志', accelerator: 'CmdOrCtrl+Shift+L', click: () => loadPage(PAGES.logs) },
  ];
  const revealLogsLabel = process.platform === 'darwin' ? '在访达中显示日志' : '在文件夹中显示日志';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { label: '页面', submenu: pageItems },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: '运行日志', click: () => loadPage(PAGES.logs) },
        {
          label: revealLogsLabel,
          click: () => {
            const p = webLogPath();
            fs.mkdirSync(path.dirname(p), { recursive: true });
            if (!fs.existsSync(p)) fs.writeFileSync(p, '');
            shell.showItemInFolder(p);
          },
        },
      ],
    },
  ]));
}

function windowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

// 第一次打开：可用屏幕（去掉菜单栏和程序坞）的 90%，居中。
// 宽至少 1360，这样工作台去掉左侧导航后仍能两列排、市场页两栏卡也更宽裕。高按大约 3:2，但不盖住程序坞。
function defaultWindowBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(area.width, Math.max(Math.min(1360, area.width), Math.round(area.width * 0.9)));
  const height = Math.min(area.height, Math.max(Math.min(800, area.height), Math.min(Math.round(width / 1.5), Math.round(area.height * 0.85))));
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height,
  };
}

// 「默认窗口宽度」升版：已装过的机器记住的是旧窗口大小，升级后一次性
// 拉宽到新默认（居中偏移并夹在屏内），之后仍尊重用户自己拖的大小。
const WIDTH_DEFAULT_V = 2;
function applyWidthDefaultBump(saved) {
  if (!saved || saved.maximized || (saved.wv || 0) >= WIDTH_DEFAULT_V) return saved;
  const def = defaultWindowBounds();
  const b = saved.bounds;
  if (b.width >= def.width) return saved;
  const area = screen.getDisplayMatching({ ...b, width: def.width }).workArea;
  const width = Math.min(def.width, area.width);
  const x = Math.max(area.x, Math.min(b.x - Math.round((width - b.width) / 2), area.x + area.width - width));
  saved.bounds = { ...b, x, width };
  return saved;
}

function savedWindowState() {
  try {
    const raw = JSON.parse(fs.readFileSync(windowStatePath(), 'utf8'));
    const bounds = { x: Number(raw.x), y: Number(raw.y), width: Number(raw.width), height: Number(raw.height) };
    if (![bounds.width, bounds.height].every((n) => n >= 640)) return null;
    const area = screen.getDisplayMatching(bounds).workArea;
    const visibleW = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
    const visibleH = Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y);
    if (visibleW < 240 || visibleH < 160) return null;
    bounds.width = Math.min(bounds.width, area.width);
    bounds.height = Math.min(bounds.height, area.height);
    return { bounds, maximized: !!raw.maximized, wv: Number(raw.wv) || 0 };
  } catch {
    return null;
  }
}

let windowStateTimer = null;
function saveWindowState() {
  if (!win || win.isDestroyed()) return;
  const maximized = win.isMaximized();
  const bounds = maximized && typeof win.getNormalBounds === 'function' ? win.getNormalBounds() : win.getBounds();
  try {
    fs.writeFileSync(windowStatePath(), JSON.stringify({ ...bounds, maximized, wv: WIDTH_DEFAULT_V }));
  } catch { /* ignore */ }
}

function scheduleSaveWindowState() {
  clearTimeout(windowStateTimer);
  windowStateTimer = setTimeout(saveWindowState, 400);
}

function createWindow() {
  const isMac = process.platform === 'darwin';
  applyDockIcon();
  const saved = applyWidthDefaultBump(savedWindowState());
  if (saved) {
    // 迁移结果立刻落盘：就算启动后马上退出，加宽和版本标记也不会丢
    try {
      fs.writeFileSync(windowStatePath(), JSON.stringify({ ...saved.bounds, maximized: saved.maximized, wv: WIDTH_DEFAULT_V }));
    } catch { /* ignore */ }
  }
  const bounds = (saved && saved.bounds) || defaultWindowBounds();
  win = new BrowserWindow({
    ...bounds,
    minWidth: 960,
    minHeight: 640,
    // 窗口底色用应用灰而不是纯白，切页瞬间露出来也不刺眼
    backgroundColor: '#F1F2F4',
    title: '牛宝',
    icon: appIconPath(),
    show: false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    // Keep traffic lights clear of the 48px header (left rail starts after this).
    trafficLightPosition: { x: 8, y: 16 },
    ...(isMac ? {} : {
      titleBarOverlay: { color: '#fafafa', symbolColor: '#1c2a44', height: 48 },
    }),
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.once('ready-to-show', () => {
    if (saved && saved.maximized) win.maximize();
    if (!startHidden) win.show();
  });
  win.on('resize', () => { layoutActivePage(); scheduleSaveWindowState(); });
  win.on('move', () => scheduleSaveWindowState());
  // Windows/Linux: fires after resize finishes. macOS: no-op if unsupported.
  win.on('resized', () => layoutActivePage());
  ['enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize', 'restore', 'show'].forEach((ev) => {
    win.on(ev, () => scheduleLayoutActivePage());
  });
  win.on('closed', () => {
    Object.keys(pageViews).forEach((k) => {
      try {
        if (pageViews[k] && pageViews[k].webContents && !pageViews[k].webContents.isDestroyed()) {
          pageViews[k].webContents.destroy();
        }
      } catch { /* ignore */ }
      delete pageViews[k];
    });
    activePageKey = '';
    win = null;
  });
  // 托盘常驻：关窗口只是藏起来，定时任务和提醒继续跑；从托盘菜单退出才真退出
  win.on('close', (event) => {
    saveWindowState();
    if (hostApi && hostApi.shouldHideOnClose()) {
      event.preventDefault();
      win.hide();
    }
  });

  loadPage(PAGES.market);
  prewarmPages();
}

// 股票数据服务（Python，8090）：安装包自带 stock-agent + stock-venv；开发时也可旁路仓库。
function stockApiHealthy() {
  return new Promise((resolve) => {
    const req = http.get(`${host.stockBase()}/healthz`, (res) => { resolve(res.statusCode === 200); res.resume(); });
    req.on('error', () => resolve(false));
    req.setTimeout(1500, () => { req.destroy(); resolve(false); });
  });
}

async function ensureStockBackend() {
  if (await stockApiHealthy()) return;
  const dir = stockAgentDir();
  if (!fs.existsSync(path.join(dir, 'app', 'main.py'))) {
    console.warn('stock agent not found at', dir);
    return;
  }
  if (!stockSiteReady()) {
    await ensureStockVenv();
  }
  const py = stockPythonBin();
  const dataDir = stockDataDir();
  fs.mkdirSync(dataDir, { recursive: true });
  const logPath = stockLogPath();
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const log = fs.createWriteStream(logPath, { flags: 'a' });
  const port = String(new URL(host.stockBase()).port || '8090');
  const env = {
    ...process.env,
    PORT: port,
    STOCK_DATA_DIR: dataDir,
    PYTHONUNBUFFERED: '1',
  };
  const tushare = readConfiguredTushareToken();
  if (tushare) env.TUSHARE_TOKEN = tushare;
  else log.write('[stock] warn: TUSHARE_TOKEN missing; ETF 份额/国家队等会取不到\n');
  if (stockSiteReady()) {
    const site = stockSitePackages();
    env.PYTHONPATH = [site, process.env.PYTHONPATH || ''].filter(Boolean).join(path.delimiter);
  }
  log.write(`[stock] spawn ${py} -m app.main cwd=${dir} PORT=${port} STOCK_DATA_DIR=${dataDir} tushare=${tushare ? 'yes' : 'no'}\n`);
  stockBackend = spawn(py, ['-m', 'app.main'], {
    cwd: dir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  spawnedStockBackend = true;
  stockBackend.stdout.on('data', (d) => log.write(d));
  stockBackend.stderr.on('data', (d) => log.write(d));
  stockBackend.on('error', (err) => log.write(String(err) + '\n'));
  stockBackend.on('exit', (code, signal) => {
    log.write(`[stock] exited code=${code} signal=${signal}\n`);
    // 每次重启都会新开一个日志流，这里不 end 的话 fd 会随重启次数漏
    try { log.end(); } catch { /* ignore */ }
    spawnedStockBackend = false;
    stockBackend = null;
    // 8090 挂了市场卡会全空；同样带次数上限地拉起来
    if (!appQuitting) scheduleStockRespawn();
  });
  // Wait briefly so the first market page load is less likely to race an empty port.
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (await stockApiHealthy()) return;
    if (!spawnedStockBackend) return;
    await new Promise((r) => setTimeout(r, 400));
  }
}

let stockRestarts = 0;
// 市场壳页的 iframe 只有整页重载才会重连 8090；boot 拉起和 watchdog 拉起后都要补一次
function reloadMarketPage() {
  const mk = pageViews.market;
  try { if (mk && mk.webContents && !mk.webContents.isDestroyed()) mk.webContents.reload(); } catch { /* ignore */ }
}
function scheduleStockRespawn() {
  if (stockRestarts >= 3) {
    console.error('[watchdog] stock backend keeps exiting; stop respawning (see stock-backend.log)');
    return;
  }
  stockRestarts += 1;
  const wait = 2000 * stockRestarts;
  console.log(`[watchdog] stock backend respawn in ${wait}ms (#${stockRestarts})`);
  setTimeout(async () => {
    if (appQuitting) return;
    if (await stockApiHealthy()) { stockRestarts = 0; return; }
    await ensureStockBackend();
    if (await stockApiHealthy()) {
      stockRestarts = 0;
      reloadMarketPage();
    }
  }, wait);
}

async function boot() {
  applyDockIcon();
  buildMenu();
  rotateLog(webLogPath());
  rotateLog(stockLogPath());
  // 开机自启时只带托盘起来，不抢焦点弹窗口
  startHidden = process.argv.includes('--hidden') || (app.getLoginItemSettings && app.getLoginItemSettings().wasOpenedAsHidden);
  // 没有模型 Key 时先走启动引导（可跳过）；有 Key / 隐藏启动则直接拉服务。
  if (!startHidden && !readConfiguredApiKey()) {
    await showSetupWindow();
  }
  showSplash();
  const apiKey = readConfiguredApiKey();
  try {
    const port = String(new URL(BASE).port || PORT);
    freeListenPort(port);
    await new Promise((r) => setTimeout(r, 300));
    if (!startBackend(apiKey)) {
      closeSplash();
      dialog.showErrorBox(
        '牛宝',
        '安装包里缺少 web 运行时。请用 make mac / make win 重新打包。',
      );
      app.quit();
      return;
    }
    const ok = await waitForHealth(10 * 60 * 1000);
    if (!ok) {
      closeSplash();
      dialog.showErrorBox(
        '牛宝',
        '无法启动内置服务。请查看日志：\n' + webLogPath(),
      );
      app.quit();
      return;
    }
  } catch (err) {
    closeSplash();
    dialog.showErrorBox('牛宝', '启动失败：' + (err && err.message ? err.message : err));
    app.quit();
    return;
  }
  closeSplash();
  // 窗口先出来：首次安装要补 stock venv（pip 可能装好几分钟），
  // 不能让用户对着「splash 已关、窗口又没出」的空档以为应用死了。
  // 8090 起来后市场页 iframe 才连得上，所以起来后补一次整页刷新。
  const stockDownAtBoot = !(await stockApiHealthy());
  createWindow();
  hostApi = host.init({
    app, electron, pageBase: BASE, showMainWindow, loadPage,
    iconPath: appIconPath(), userData: app.getPath('userData'),
  });
  ensureStockBackend()
    .then(async () => { if (stockDownAtBoot && (await stockApiHealthy())) reloadMarketPage(); })
    .catch((err) => console.error('[stock] ensure failed:', err));
}

if (gotLock) app.whenReady().then(boot).catch((err) => {
  // boot 任何一步抛异常都不能卡在启动画面变僵尸：关掉 splash、告知日志、退出
  console.error('boot failed:', err);
  try { closeSplash(); } catch { /* ignore */ }
  dialog.showErrorBox('牛宝', '启动出错：' + (err && err.message ? err.message : err) + '\n请查看日志：\n' + webLogPath());
  app.quit();
});

app.on('activate', () => {
  // mac 关窗藏到托盘后窗口还在（hidden）：点 dock 图标要把窗口拉回来，
  // 原来只处理了「窗口全关」的分支，托盘常驻模式下点 dock 会没反应。
  if (BrowserWindow.getAllWindows().length === 0 && app.isReady()) createWindow();
  else showMainWindow();
});

app.on('window-all-closed', () => {
  // 托盘还在就不退出：关掉最后一个窗口后，定时任务和价格提醒继续跑
  if (process.platform !== 'darwin' && !(hostApi && hostApi.shouldHideOnClose())) app.quit();
});

function killTree(child) {
  if (!child) return;
  try {
    // 开发模式 spawn 用了 detached：按进程组杀，把 go run 的孙进程（真正的服务）一起带走
    if (process.platform !== 'win32') process.kill(-child.pid, 'SIGTERM');
    // Windows 没有进程组：taskkill /T 连孙进程一起杀（node 的 kill() 只打直接子进程）
    else {
      const { spawn: sp } = require('child_process');
      const tk = sp('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      tk.on('error', () => { try { child.kill(); } catch { /* ignore */ } });
    }
  } catch {
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
  }
}

app.on('before-quit', () => {
  appQuitting = true;
  if (spawnedStockBackend && stockBackend) {
    spawnedStockBackend = false;
    try { stockBackend.kill('SIGTERM'); } catch { /* ignore */ }
    stockBackend = null;
  }
  if (spawnedBackend && backend) {
    spawnedBackend = false;
    killTree(backend);
    backend = null;
  }
});
