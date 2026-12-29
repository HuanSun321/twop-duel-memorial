import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RELAY_SCRIPT = path.join(__dirname, 'relay-server.mjs');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 8787;
const SHARE_BASE = 'https://huansun321.github.io/twop-duel-memorial/';
const CHECK_ONLY = process.argv.includes('--check');

let relayProc = null;
let tunnelProc = null;
let cleaning = false;

function cleanup() {
  if (cleaning) return;
  cleaning = true;
  if (tunnelProc && !tunnelProc.killed) {
    try { tunnelProc.kill('SIGTERM'); } catch { /* ignore */ }
  }
  if (relayProc && !relayProc.killed) {
    try { relayProc.kill('SIGTERM'); } catch { /* ignore */ }
  }
}

process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });
process.on('exit', cleanup);

async function checkHealth() {
  try {
    const res = await fetch(`http://${HOST}:${PORT}/health`);
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.ok ? data : null;
  } catch {
    return null;
  }
}

async function ensureRelayRunning() {
  const existing = await checkHealth();
  if (existing) {
    console.log(`[1/3] 检测到本机中转已在运行: http://${HOST}:${PORT}`);
    return false;
  }
  console.log(`[1/3] 正在启动本机 WebSocket 中转服务 (http://${HOST}:${PORT})...`);
  relayProc = spawn(process.execPath, [RELAY_SCRIPT], {
    env: { ...process.env, HOST, PORT: String(PORT) },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  let errText = '';
  relayProc.stderr.on('data', (c) => { errText += c.toString(); });
  for (let i = 0; i < 50; i++) {
    const h = await checkHealth();
    if (h) {
      console.log(`[1/3] 本机中转服务已就绪: http://${HOST}:${PORT}`);
      return true;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`本机中转服务启动失败: ${errText || '超时'}`);
}

function findCloudflared() {
  const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
  const res = spawnSync(cmd, ['cloudflared'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  if (res.status === 0 && res.stdout) {
    const first = res.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (first && fs.existsSync(first)) return first;
  }

  const candidates = [
    path.join(__dirname, 'bin', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared')
  ];
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    candidates.push(
      'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
      'C:\\Program Files\\cloudflared\\cloudflared.exe',
      path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe')
    );
  }
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function installCloudflared() {
  if (process.platform !== 'win32') return false;
  console.log('[2/3] 未检测到 cloudflared，正在尝试通过 winget 自动安装...');
  const res = spawnSync(
    'winget',
    ['install', '--id', 'Cloudflare.cloudflared', '-e', '--accept-source-agreements', '--accept-package-agreements'],
    { stdio: 'inherit' }
  );
  return res.status === 0;
}

function copyToClipboard(text) {
  if (process.platform !== 'win32') return false;
  try {
    const res = spawnSync('clip', [], { input: text, encoding: 'utf8', stdio: ['pipe', 'ignore', 'ignore'] });
    return res.status === 0;
  } catch {
    return false;
  }
}

async function main() {
  await ensureRelayRunning();
  let cfPath = findCloudflared();

  if (CHECK_ONLY) {
    console.log(JSON.stringify({
      ok: true,
      relayUrl: `http://${HOST}:${PORT}`,
      cloudflared: cfPath || null
    }));
    cleanup();
    return;
  }

  if (!cfPath) {
    installCloudflared();
    cfPath = findCloudflared();
    if (!cfPath) {
      console.error('');
      console.error('[错误] 自动安装未找到 cloudflared。请手动下载并安装后重试：');
      console.error('  https://github.com/cloudflare/cloudflared/releases/latest');
      console.error('（或将 cloudflared.exe 放到 scripts\\bin\\ 目录下）');
      cleanup();
      process.exit(1);
    }
  }

  console.log(`[2/3] 已找到 cloudflared: ${cfPath}`);
  console.log('[3/3] 正在建立免费加密穿透隧道，请稍候...');

  tunnelProc = spawn(cfPath, ['tunnel', '--url', `http://${HOST}:${PORT}`, '--no-autoupdate'], {
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let printedBanner = false;
  const urlRe = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

  function onOutput(chunk) {
    const text = chunk.toString('utf8');
    if (!printedBanner) {
      const m = text.match(urlRe);
      if (m) {
        printedBanner = true;
        const tunnelUrl = m[0];
        const copied = copyToClipboard(tunnelUrl);
        const quickLink = `${SHARE_BASE}?relay=${encodeURIComponent(tunnelUrl)}`;
        console.log('');
        console.log('==============================================================');
        console.log('  ✅ 联机中转与内网穿透已就绪！（关掉此窗口即自动停止）');
        console.log('');
        console.log(`  穿透地址: ${tunnelUrl}${copied ? '   （已自动复制到剪贴板！）' : ''}`);
        console.log(`  直达网页: ${quickLink}`);
        console.log('');
        console.log('  使用方法：');
        console.log('    1. 打开 App → 远程联机 → 展开「中转服务器设置」→ 粘贴上方地址');
        console.log('    2. 创建房间后点「复制邀请链接」发给朋友，朋友打开即自动同线路');
        console.log('==============================================================');
        console.log('');
      }
    }
    if (/ERR|failed|error/i.test(text) && !printedBanner) {
      process.stderr.write(text);
    }
  }

  tunnelProc.stdout.on('data', onOutput);
  tunnelProc.stderr.on('data', onOutput);

  tunnelProc.on('close', (code) => {
    console.log(`\n穿透进程已退出 (code=${code ?? 0})`);
    cleanup();
    process.exit(code ?? 0);
  });

  tunnelProc.on('error', (err) => {
    console.error('[错误] 启动 cloudflared 失败:', err.message);
    cleanup();
    process.exit(1);
  });
}

main().catch((err) => {
  console.error('[错误]', err.message || err);
  cleanup();
  process.exit(1);
});
