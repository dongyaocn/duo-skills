import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { after } from 'node:test';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.resolve(HERE, '..');
const GLM = path.join(SCRIPTS, 'glm-quota.mjs');
const tempRoots = [];

// 真实子进程让 HOME 进入 C 环境，os.homedir()、stdout 管道与入口判定都按生产路径执行。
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

function writeNoNetworkPreload(home, callLog) {
  const file = path.join(home, 'no-network-stub.mjs');
  fs.writeFileSync(file, `
    globalThis.fetch = async (url) => {
      const fs = await import('node:fs');
      fs.appendFileSync(${JSON.stringify(callLog)}, String(url) + '\\n');
      throw new Error('usage 子命令不得发起远端请求');
    };
  `);
  return file;
}

function environment(home, { token = 'offline-personal-token' } = {}) {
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
  };
}

function run(args, env, { input = '', timeoutMs = 5_000 } = {}) {
  const started = performance.now();
  const result = spawnSync(process.execPath, args, { env, input, encoding: 'utf8', timeout: timeoutMs });
  const timedOut = result.error?.code === 'ETIMEDOUT';
  return {
    status: result.status ?? (timedOut ? 124 : 1),
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error || null,
    elapsedMs: performance.now() - started,
  };
}

function runStatuslineEntry(entry, payload, env, { timeoutMs = 5_000 } = {}) {
  const started = performance.now();
  const result = spawnSync(process.execPath, [entry], { env, input: payload, encoding: 'utf8', timeout: timeoutMs });
  const timedOut = result.error?.code === 'ETIMEDOUT';
  return {
    status: result.status ?? (timedOut ? 124 : 1),
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error || null,
    elapsedMs: performance.now() - started,
  };
}

function assertOneLine(result, label) {
  assert.equal(result.error, null, `${label}: ${result.error?.stack || ''}`);
  assert.equal(result.status, 0, `${label}: ${result.stderr}\n${result.stdout}`);
  assert.equal(result.stderr, '', `${label} 不应有 stderr`);
  const lines = result.stdout.split('\n');
  assert.equal(lines.length, 2, `${label} 应恰好输出一行`);
  assert.ok(lines[0].length > 0, `${label} 输出不能为空`);
  return lines[0];
}

after(() => {
  for (const root of tempRoots) fs.rmSync(root, { recursive: true, force: true });
});

test('24h usage uses hourly model totals from both evidence fixtures', () => {
  const personalHome = makeHome();
  const personal = run(
    ['--import', writePreload(personalHome), GLM, 'status', '--json'],
    environment(personalHome, { token: 'offline-personal-token' }),
  );
  assert.equal(personal.status, 0, `${personal.stderr}\n${personal.stdout}`);
  const personalJson = JSON.parse(personal.stdout);
  assert.equal(personalJson.accounts[0].usage24h?.calls, 4722, JSON.stringify(personalJson.accounts));
  assert.equal(personalJson.accounts[0].usage24h?.tokens, 656_920_940, JSON.stringify(personalJson.accounts));
  assert.equal(personalJson.accounts[0].usage24h?.models?.length, 2);

  const teamHome = makeHome();
  const team = run(
    ['--import', writePreload(teamHome), GLM, 'status'],
    environment(teamHome, { token: 'offline-team-token' }),
  );
  assert.equal(team.status, 0, `${team.stderr}\n${team.stdout}`);
  const usageLine = team.stdout.split('\n').find((line) => line.includes('24h 用量'));
  assert.equal(usageLine, '       24h 用量：0 次 / 0 tok');

  const personalText = run(
    ['--import', writePreload(personalHome), GLM, 'status'],
    environment(personalHome, { token: 'offline-personal-token' }),
  );
  assert.equal(personalText.status, 0, `${personalText.stderr}\n${personalText.stdout}`);
  const personalLine = personalText.stdout.split('\n').find((line) => line.includes('24h 用量'));
  assert.equal(
    personalLine,
    '       24h 用量：4722 次 / 6.57亿 tok（GLM-5.4 3.85亿，GLM-5.3-Flash 2.72亿）',
  );
});

test('deterministic exit finishes status within three seconds despite a leak handle', () => {
  const home = makeHome();
  const result = run(
    ['--import', writePreload(home), GLM, 'status', '--json'],
    {
      ...environment(home, { token: 'offline-personal-token' }),
      DUO_QUOTA_TEST_LEAK_HANDLE: '1',
    },
    { timeoutMs: 3_000 },
  );
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
  assert.ok(result.elapsedMs < 3_000, `退出耗时 ${result.elapsedMs}ms`);
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.accounts[0].usage24h.tokens, 656_920_940);
});

test('exit falls back deterministically when stdout callback is swallowed', () => {
  const home = makeHome();
  const stub = writePreload(home);
  fs.appendFileSync(stub, `
    const realWrite = process.stdout.write.bind(process.stdout);
    process.stdout.write = (chunk, encodingOrCallback, callback) => {
      if (typeof encodingOrCallback === 'function') return realWrite(chunk);
      return realWrite(chunk, encodingOrCallback, callback);
    };
  `);
  const missingKeyring = run(
    ['--import', stub, GLM, 'statusline', 'info'],
    {
      HOME: home,
      PATH: process.env.PATH,
      DUO_QUOTA_TEST_LEAK_HANDLE: '1',
    },
    { timeoutMs: 3_000 },
  );
  assert.equal(missingKeyring.status, 1, `${missingKeyring.stderr}\n${missingKeyring.stdout}`);
  assert.ok(missingKeyring.stdout.includes('错误：'));
  assert.ok(missingKeyring.elapsedMs < 3_000, `失败兜底退出耗时 ${missingKeyring.elapsedMs}ms`);

  const result = run(
    ['--import', stub, GLM, 'status', '--json'],
    {
      ...environment(home, { token: 'offline-personal-token' }),
      DUO_QUOTA_TEST_LEAK_HANDLE: '1',
      DUO_QUOTA_DEBUG_EXIT: '1',
    },
    { timeoutMs: 3_000 },
  );
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
  assert.ok(result.elapsedMs < 3_000, `兜底退出耗时 ${result.elapsedMs}ms`);
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.accounts[0].usage24h.tokens, 656_920_940);
  assert.match(result.stderr, /DUO_QUOTA_DEBUG_EXIT resources=.+; handles=.+/);
  assert.doesNotMatch(result.stderr, /offline-personal-token/);
});

test('usage command summarizes local transcripts without remote requests', () => {
  const home = makeHome();
  const callLog = path.join(home, 'remote-request.log');
  const now = new Date().toISOString();
  const projectDir = path.join(home, '.claude', 'projects', 'C--test-project');
  fs.mkdirSync(projectDir, { recursive: true });
  const transcript = [
    JSON.stringify({
      type: 'assistant',
      timestamp: now,
      sessionId: 'usage-session',
      isSidechain: false,
      message: {
        id: 'usage-main',
        model: 'glm-test',
        usage: { input_tokens: 1_000, cache_creation_input_tokens: 200, cache_read_input_tokens: 300, output_tokens: 40 },
      },
    }),
    JSON.stringify({
      type: 'assistant',
      timestamp: now,
      sessionId: 'usage-session',
      isSidechain: true,
      message: {
        id: 'usage-side',
        model: 'glm-test',
        usage: { input_tokens: 200, cache_creation_input_tokens: 100, cache_read_input_tokens: 400, output_tokens: 8 },
      },
    }),
    JSON.stringify({
      type: 'assistant',
      timestamp: now,
      sessionId: 'usage-session',
      isSidechain: false,
      message: {
        id: 'usage-main',
        model: 'glm-test',
        usage: { input_tokens: 1_000, cache_creation_input_tokens: 200, cache_read_input_tokens: 300, output_tokens: 40 },
      },
    }),
  ].join('\n');
  fs.writeFileSync(path.join(projectDir, 'usage-session.jsonl'), `${transcript}\n`);
  const result = run(
    ['--import', writeNoNetworkPreload(home, callLog), GLM, 'usage', '--json'],
    { HOME: home, PATH: process.env.PATH },
    { timeoutMs: 3_000 },
  );
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
  assert.ok(result.elapsedMs < 3_000, `usage 退出耗时 ${result.elapsedMs}ms`);
  assert.equal(fs.existsSync(callLog), false, result.stderr);
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.days, 1);
  assert.equal(parsed.files, 1);
  assert.equal(parsed.messages, 2);
  assert.equal(parsed.dupLines, 1);
  assert.equal(parsed.sessions.length, 1);
  assert.equal(parsed.sessions[0].session, 'usage-session');
  assert.equal(parsed.sessions[0].requests, 2);
  assert.equal(parsed.sessions[0].input, 2_200);
  assert.equal(parsed.sessions[0].output, 48);
  assert.equal(parsed.sessions[0].mainInput, 1_500);
  assert.equal(parsed.sessions[0].sideInput, 700);
  assert.equal(parsed.byModel[0].model, 'glm-test');

  const text = run(
    ['--import', path.join(home, 'no-network-stub.mjs'), GLM, 'usage'],
    { HOME: home, PATH: process.env.PATH },
    { timeoutMs: 3_000 },
  );
  assert.equal(text.status, 0, `${text.stderr}\n${text.stdout}`);
  assert.ok(text.elapsedMs < 3_000, `usage 文本退出耗时 ${text.elapsedMs}ms`);
  assert.equal(fs.existsSync(callLog), false, text.stderr);
  assert.ok(text.stdout.startsWith('Claude Code 本地消耗（近 1 天 · 1 个 transcript 文件 · 2 条消息，去重掉 1 行流式重复）'));
  assert.ok(text.stdout.includes('glm-test 请求 2 / 输入 2200 / 输出 48'));
});

test('exit codes stay 1 or 2 for configuration and pool failures', () => {
  const emptyHome = makeHome();
  const info = run(['--import', writePreload(emptyHome), GLM, 'statusline', 'info'], environment(emptyHome));
  assert.equal(info.status, 1, `${info.stderr}\n${info.stdout}`);
  assert.ok(info.stdout.includes('错误：'));

  const switchHome = makeHome();
  const missing = run(
    ['--import', writePreload(switchHome), GLM, 'switch', '--to', 'not-installed'],
    environment(switchHome),
  );
  assert.equal(missing.status, 1, `${missing.stderr}\n${missing.stdout}`);
  assert.ok(missing.stdout.includes('钥匙池里没有 label="not-installed"'));

  const pickHome = makeHome();
  const pick = run(
    ['--import', writePreload(pickHome, { mode: 'network-error' }), GLM, 'pick'],
    {
      ...environment(pickHome),
      DUO_QUOTA_TEST_LEAK_HANDLE: '1',
    },
    { timeoutMs: 3_000 },
  );
  assert.equal(pick.status, 2, `${pick.stderr}\n${pick.stdout}`);
  assert.ok(pick.stdout.includes('全部钥匙不可用'));
});

test('network failures expose cause codes in text and JSON', () => {
  const home = makeHome();
  const result = run(
    ['--import', writePreload(home, { mode: 'network-error' }), GLM, 'status', '--probe', '--json'],
    environment(home),
  );
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
  const parsed = JSON.parse(result.stdout);
  assert.ok(Array.isArray(parsed.accounts) && parsed.accounts.length > 0);
  assert.equal(parsed.accounts[0].quota.error, 'fetch failed（UND_ERR_SOCKET）');
  assert.equal(parsed.accounts[0].usage24h.error, 'fetch failed（UND_ERR_SOCKET）');
  assert.equal(parsed.keys[0].probe.status, 'network');
  assert.equal(parsed.keys[0].probe.code, 'UND_ERR_SOCKET');
  assert.equal(parsed.keys[0].probe.message, 'fetch failed（UND_ERR_SOCKET）');

  const text = run(
    ['--import', writePreload(home, { mode: 'network-error' }), GLM, 'status', '--probe'],
    environment(home),
  );
  assert.equal(text.status, 0, `${text.stderr}\n${text.stdout}`);
  assert.ok(text.stdout.includes('额度获取失败：fetch failed（UND_ERR_SOCKET）'));
  assert.ok(text.stdout.includes('网络失败 «fetch failed（UND_ERR_SOCKET）»'));
});

test('statusline keeps rendering when the refresh target is missing', () => {
  const home = makeHome();
  const copy = path.join(home, 'scripts-copy');
  fs.cpSync(SCRIPTS, copy, { recursive: true });
  // 快照目标缺失时渲染仍成功，刷新子进程以非零退出；这条覆盖不到父进程的 spawn error 分支。
  fs.rmSync(path.join(copy, 'statusline.sh'));
  fs.rmSync(path.join(copy, 'quota-snapshot.mjs'));
  const payload = JSON.stringify({
    session_id: 'missing-refresh-target',
    model: { display_name: 'glm-5.4' },
    workspace: { current_dir: home },
    context_window: { context_window_size: 200_000, current_usage: { input_tokens: 1_000 } },
  });
  const statuslineEntry = path.join(copy, 'statusline.mjs');
  const result = runStatuslineEntry(statuslineEntry, payload, {
    HOME: home,
    PATH: process.env.PATH,
    DUO_QUOTA_SNAPSHOT: path.join(home, 'missing-snapshot.json'),
    ANTHROPIC_AUTH_TOKEN: 'offline-claude-token',
  });
  assertOneLine(result, '刷新目标缺失');
  assert.ok(result.stdout.includes('glm-5.4'));
});

test('statusline catches spawn errors when the refresh executable cannot start', () => {
  const home = makeHome();
  const copy = path.join(home, 'scripts-copy');
  fs.cpSync(SCRIPTS, copy, { recursive: true });
  const blockedNode = path.join(home, 'blocked-node');
  fs.writeFileSync(blockedNode, '');
  fs.chmodSync(blockedNode, 0o000);
  const entry = path.join(copy, 'statusline.mjs');
  fs.writeFileSync(entry, fs.readFileSync(entry, 'utf8').replaceAll('process.execPath', JSON.stringify(blockedNode)));
  const payload = JSON.stringify({
    session_id: 'spawn-error',
    model: { display_name: 'glm-5.4' },
    workspace: { current_dir: home },
    context_window: { context_window_size: 200_000, current_usage: { input_tokens: 1_000 } },
  });
  const result = runStatuslineEntry(entry, payload, {
    HOME: home,
    PATH: process.env.PATH,
    DUO_QUOTA_SNAPSHOT: path.join(home, 'missing-snapshot.json'),
    ANTHROPIC_AUTH_TOKEN: 'offline-claude-token',
  });
  assertOneLine(result, '刷新进程 EACCES');
  assert.ok(result.stdout.includes('glm-5.4'));
});

test('statusline entry renders through a scripts symlink', () => {
  const home = makeHome();
  const linkedScripts = path.join(home, 'linked-scripts');
  fs.symlinkSync(SCRIPTS, linkedScripts, 'dir');
  const payload = JSON.stringify({
    session_id: 'symlink-entry',
    model: { display_name: 'glm-5.4' },
    workspace: { current_dir: home },
    context_window: { context_window_size: 200_000, current_usage: { input_tokens: 1_000 } },
  });
  const result = runStatuslineEntry(path.join(linkedScripts, 'statusline.mjs'), payload, {
    HOME: home,
    PATH: process.env.PATH,
    DUO_QUOTA_SNAPSHOT: path.join(home, 'missing-snapshot.json'),
    ANTHROPIC_AUTH_TOKEN: 'offline-claude-token',
  });
  assertOneLine(result, '符号链接入口');
  assert.ok(result.stdout.includes('glm-5.4'));
});

test('statusline self test passes without installation or executable bit', () => {
  const home = makeHome();
  const copy = path.join(home, 'scripts-copy');
  fs.cpSync(SCRIPTS, copy, { recursive: true });
  const shell = path.join(copy, 'statusline.sh');
  fs.chmodSync(shell, 0o644);
  assert.equal(fs.existsSync(path.join(home, '.claude', 'settings.json')), false);
  const result = run(
    ['--import', writePreload(home), path.join(copy, 'glm-quota.mjs'), 'statusline', '--test'],
    environment(home),
  );
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
  const lines = result.stdout.trimEnd().split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^--- 模拟 stdin 含 context_window ---$/);
  assert.ok(lines[1].length > 0);
  assert.match(lines[2], /^--- 模拟 stdin 不含 context_window（transcript 尾部兜底） ---$/);
  assert.ok(lines[3].length > 0);
});
