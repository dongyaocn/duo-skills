import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { after } from 'node:test';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.resolve(HERE, '..');
const GLM = path.join(SCRIPTS, 'glm-quota.mjs');
const tempRoots = [];

// 测试只允许落在显式覆盖口和临时 HOME；真实用户配置一律不进子进程的查找路径。
function makeHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'duo-quota-test-'));
  tempRoots.push(home);
  fs.mkdirSync(path.join(home, '.config', 'duo'), { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(home, '.codex'), { recursive: true, mode: 0o700 });
  return home;
}

function writeKeyring(home, token) {
  const file = path.join(home, '.config', 'duo', 'glm-keys.toml');
  fs.writeFileSync(file, [
    '[[keys]]',
    'label = "offline"',
    'account = "offline-account"',
    `token = "${token}"`,
    'priority = 1',
    '',
  ].join('\n'), { mode: 0o600 });
  return file;
}

function writePreload(home, { mode = 'usage-ok' } = {}) {
  const file = path.join(home, 'fetch-stub.mjs');
  const personal = JSON.stringify(JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'usage-personal-24h.json'), 'utf8')));
  const team = JSON.stringify(JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'usage-team-24h-zero.json'), 'utf8')));
  fs.writeFileSync(file, `
    const personal = ${personal};
    const team = ${team};
    const json = (body, status = 200) => new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
    globalThis.fetch = async (url, init = {}) => {
      const target = String(url);
      if (${JSON.stringify(mode)} === 'network-error') {
        const cause = new Error('socket hang up');
        cause.code = 'UND_ERR_SOCKET';
        throw Object.assign(new TypeError('fetch failed'), { cause });
      }
      if (target.includes('/responses')) return json({ id: 'offline', status: 'completed' });
      if (target.includes('/quota/limit')) {
        return json({ data: { level: 'max', limits: [{ type: 'TOKENS_LIMIT', number: 5, unit: 3, percentage: 1 }] } });
      }
      if (target.includes('/model-usage')) {
        return json({ data: init.headers?.Authorization === 'offline-team-token' ? team : personal });
      }
      throw new Error('测试桩收到未知 URL：' + target);
    };
  `);
  return file;
}

function environment(home, { token = 'offline-personal-token', stub } = {}) {
  const keyring = writeKeyring(home, token);
  return {
    HOME: home,
    PATH: process.env.PATH,
    DUO_QUOTA_KEYRING: keyring,
    DUO_QUOTA_STATE: path.join(home, '.config', 'duo', 'quota-state.json'),
    DUO_QUOTA_CODEX_CONFIG: path.join(home, '.codex', 'config.toml'),
    DUO_QUOTA_PROBE_URL: 'https://offline.invalid/api/v1/responses',
    DUO_QUOTA_USAGE_BASE: 'https://offline.invalid',
    DUO_QUOTA_SNAPSHOT: path.join(home, '.config', 'duo', 'quota-snapshot.json'),
    ANTHROPIC_AUTH_TOKEN: 'offline-claude-token',
    ...(stub ? { NODE_OPTIONS: `--import ${JSON.stringify(stub)}` } : {}),
  };
}

// 沙箱不允许 Node 再 spawn Node；Worker 有独立事件循环与 process.exit，足够验证「残留句柄也拦不住确定性退出」。
function run(args, env) {
  const home = env.HOME;
  const harness = path.join(home, 'cli-worker.mjs');
  const shared = new SharedArrayBuffer(1024 * 1024);
  fs.writeFileSync(harness, `
    import { pathToFileURL } from 'node:url';
    import { workerData } from 'node:worker_threads';
    if (workerData.preload) await import(pathToFileURL(workerData.preload).href);
    process.argv = [process.execPath, workerData.entry, ...workerData.args.slice(3)];
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, workerData.env);
    // 测试自身也注入残留句柄；若生产入口忘了提供钩子，本测试仍会按超时变红。
    if (workerData.env.DUO_QUOTA_TEST_LEAK_HANDLE === '1') setInterval(() => {}, 60_000);
    let output = '';
    const write = (chunk, callback) => {
      output += String(chunk);
      if (callback) queueMicrotask(callback);
      return true;
    };
    process.stdout.write = write;
    process.stderr.write = write;
    const realExit = process.exit.bind(process);
    process.exit = (code) => {
      const encoded = new TextEncoder().encode(output);
      const header = new Int32Array(workerData.shared, 0, 2);
      const bytes = new Uint8Array(workerData.shared, 8);
      if (encoded.byteLength > bytes.byteLength) throw new Error('测试捕获缓冲区不足');
      header[0] = encoded.byteLength;
      header[1] = code ?? 0;
      bytes.set(encoded);
      realExit(code ?? 0);
    };
    try {
      await import(pathToFileURL(workerData.entry).href);
    } catch (error) {
      output += String(error?.stack || error);
      process.exit(1);
    }
  `);
  return new Promise((resolve) => {
    const started = performance.now();
    let workerError = null;
    const worker = new Worker(harness, { workerData: { entry: args[2], preload: args[1], args, env, shared } });
    const finish = (status) => {
      const size = new Int32Array(shared, 0, 2)[0];
      const text = new TextDecoder().decode(new Uint8Array(shared, 8, size));
      resolve({ status, stdout: text, stderr: workerError ? String(workerError?.stack || workerError) : '', elapsedMs: performance.now() - started });
    };
    worker.on('error', (error) => { workerError = error; });
    worker.on('exit', (status) => finish(workerError ? 1 : status));
    const timer = setTimeout(() => worker.terminate(), 1_500);
    worker.on('exit', () => clearTimeout(timer));
  });
}

function runStatuslineEntry(entry, payload, env) {
  const home = env.HOME;
  const harness = path.join(home, 'render-worker.mjs');
  const shared = new SharedArrayBuffer(1024 * 1024);
  fs.writeFileSync(harness, `
    import fs from 'node:fs';
    import { pathToFileURL } from 'node:url';
    import { workerData } from 'node:worker_threads';
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, workerData.env);
    // 沙箱禁止 Node spawn Node，但 Worker 是独立事件循环；注入 fd 0 后仍执行副本的顶层入口契约。
    const readFileSync = fs.readFileSync.bind(fs);
    fs.readFileSync = (target, ...args) => (target === 0 ? workerData.payload : readFileSync(target, ...args));
    let output = '';
    process.stdout.write = (chunk) => { output += String(chunk); return true; };
    process.argv = [process.execPath, workerData.entry];
    await import(pathToFileURL(workerData.entry).href);
    await new Promise(resolve => setTimeout(resolve, 100)); // 给异步 spawn error 事件留出触发窗口
    const encoded = new TextEncoder().encode(output);
    const header = new Int32Array(workerData.shared, 0, 2);
    new Uint8Array(workerData.shared, 8).set(encoded);
    header[0] = encoded.byteLength;
    header[1] = 0;
    process.exit(0);
  `);
  return new Promise((resolve) => {
    let workerError = null;
    const worker = new Worker(harness, { workerData: { entry, payload, env, shared } });
    worker.on('error', (error) => { workerError = error; });
    worker.on('exit', () => {
      const size = new Int32Array(shared, 0, 2)[0];
      resolve({
        status: workerError ? 1 : 0,
        stdout: new TextDecoder().decode(new Uint8Array(shared, 8, size)),
        stderr: workerError ? String(workerError?.stack || workerError) : '',
      });
    });
  });
}

after(() => {
  for (const root of tempRoots) fs.rmSync(root, { recursive: true, force: true });
});

test('24h usage uses hourly model totals from both evidence fixtures', async () => {
  const personalHome = makeHome();
  const personal = await run(
    ['--import', writePreload(personalHome), GLM, 'status', '--json'],
    environment(personalHome, { token: 'offline-personal-token' }),
  );
  assert.equal(personal.status, 0, `${personal.stderr}\n${personal.stdout}`);
  const personalJson = JSON.parse(personal.stdout);
  assert.equal(personalJson.accounts[0].usage24h?.calls, 4722, JSON.stringify(personalJson.accounts));
  assert.equal(personalJson.accounts[0].usage24h?.tokens, 656_920_940, JSON.stringify(personalJson.accounts));

  const teamHome = makeHome();
  const team = await run(
    ['--import', writePreload(teamHome), GLM, 'status'],
    environment(teamHome, { token: 'offline-team-token' }),
  );
  assert.equal(team.status, 0, `${team.stderr}\n${team.stdout}`);
  const usageLine = team.stdout.split('\n').find((line) => line.includes('24h 用量'));
  assert.equal(usageLine, '       24h 用量：0 次 / 0 tok');

  const personalText = await run(
    ['--import', writePreload(personalHome), GLM, 'status'],
    environment(personalHome, { token: 'offline-personal-token' }),
  );
  const personalLine = personalText.stdout.split('\n').find((line) => line.includes('24h 用量'));
  assert.equal(
    personalLine,
    '       24h 用量：4722 次 / 6.57亿 tok（GLM-5.4 3.85亿，GLM-5.3-Flash 2.72亿）',
  );
});

test('deterministic exit finishes status within one second despite a leak handle', async () => {
  const home = makeHome();
  const result = await run(
    ['--import', writePreload(home), GLM, 'status', '--json'],
    {
      ...environment(home, { token: 'offline-personal-token' }),
      DUO_QUOTA_TEST_LEAK_HANDLE: '1',
    },
  );
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
  assert.ok(result.elapsedMs < 1_000, `退出耗时 ${result.elapsedMs}ms`);
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.accounts[0].usage24h.tokens, 656_920_940);
});

test('network failures expose cause codes in text and JSON', async () => {
  const home = makeHome();
  const result = await run(
    ['--import', writePreload(home, { mode: 'network-error' }), GLM, 'status', '--probe', '--json'],
    environment(home),
  );
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
  assert.equal(result.accounts, undefined);
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.accounts[0].quota.error, 'fetch failed（UND_ERR_SOCKET）');
  assert.equal(parsed.accounts[0].usage24h.error, 'fetch failed（UND_ERR_SOCKET）');
  assert.equal(parsed.keys[0].probe.status, 'network');
  assert.equal(parsed.keys[0].probe.code, 'UND_ERR_SOCKET');
  assert.equal(parsed.keys[0].probe.message, 'fetch failed（UND_ERR_SOCKET）');

  const text = await run(
    ['--import', writePreload(home, { mode: 'network-error' }), GLM, 'status', '--probe'],
    environment(home),
  );
  assert.equal(text.status, 0, `${text.stderr}\n${text.stdout}`);
  assert.ok(text.stdout.includes('额度获取失败：fetch failed（UND_ERR_SOCKET）'));
  assert.ok(text.stdout.includes('网络失败 «fetch failed（UND_ERR_SOCKET）»'));
});

test('statusline keeps rendering when the refresh target cannot start', async () => {
  const home = makeHome();
  const copy = path.join(home, 'scripts-copy');
  fs.cpSync(SCRIPTS, copy, { recursive: true });
  // 旧实现直接执行 shell 入口；新实现的后台目标是快照脚本。两者都移除，覆盖入口缺失与刷新目标 ENOENT。
  fs.rmSync(path.join(copy, 'statusline.sh'));
  fs.rmSync(path.join(copy, 'quota-snapshot.mjs'));
  const payload = JSON.stringify({
    session_id: 'startup-error',
    model: { display_name: 'glm-5.4' },
    workspace: { current_dir: home },
    context_window: { context_window_size: 200_000, current_usage: { input_tokens: 1_000 } },
  });
  const statuslineEntry = path.join(copy, 'statusline.mjs');
  const result = await runStatuslineEntry(statuslineEntry, payload, {
    HOME: home,
    PATH: process.env.PATH,
    DUO_QUOTA_SNAPSHOT: path.join(home, 'missing-snapshot.json'),
    ANTHROPIC_AUTH_TOKEN: 'offline-claude-token',
  });
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
  const lines = result.stdout.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('glm-5.4'));
});

test('statusline self test passes without installation or executable bit', async () => {
  const home = makeHome();
  const shell = path.join(SCRIPTS, 'statusline.sh');
  const previousMode = fs.statSync(shell).mode & 0o777;
  fs.chmodSync(shell, 0o644);
  try {
    const result = await run(['--import', writePreload(home), GLM, 'statusline', '--test'], environment(home));
    assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
    const lines = result.stdout.trimEnd().split('\n');
    assert.equal(lines.length, 4);
    assert.match(lines[0], /^--- 模拟 stdin 含 context_window ---$/);
    assert.ok(lines[1].length > 0);
    assert.match(lines[2], /^--- 模拟 stdin 不含 context_window（transcript 尾部兜底） ---$/);
    assert.ok(lines[3].length > 0);
  } finally {
    fs.chmodSync(shell, previousMode);
  }
});
