import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = path.join(root, 'proxy', 'worker.js');

async function startWorker(env = {}) {
  const port = 19000 + Math.floor(Math.random() * 8000);
  const child = spawn(process.execPath, [worker], {
    env: { ...process.env, PORT: String(port), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('worker start timeout')), 5000);
    const onData = (buf) => {
      if (String(buf).includes('listening on')) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error('worker exited early: ' + code));
    });
  });
  return {
    url: `http://127.0.0.1:${port}`,
    stop: () => new Promise((resolve) => {
      child.once('exit', resolve);
      child.kill();
    }),
  };
}

async function post(url, body, token = 'test-token', raw = false) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: raw ? body : JSON.stringify(body),
  });
}

test('SCF Web 函数：OPTIONS 预检与 CORS', async () => {
  const srv = await startWorker({ AI_TOKEN: 'test-token' });
  try {
    const res = await fetch(srv.url, { method: 'OPTIONS' });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.match(res.headers.get('access-control-allow-methods'), /POST/);
  } finally {
    await srv.stop();
  }
});

test('SCF Web 函数：未配置 AI_TOKEN 返回 500', async () => {
  const srv = await startWorker({ AI_TOKEN: '' });
  try {
    const res = await post(srv.url, { mode: 'ping' }, '');
    assert.equal(res.status, 500);
    assert.equal((await res.json()).error, 'SERVER_NOT_CONFIGURED');
  } finally {
    await srv.stop();
  }
});

test('SCF Web 函数：鉴权、方法、JSON 与 mode 校验', async () => {
  const srv = await startWorker({ AI_TOKEN: 'test-token' });
  try {
    let res = await post(srv.url, { mode: 'ping' }, 'wrong-token');
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error, 'UNAUTHORIZED');

    res = await fetch(srv.url);
    assert.equal(res.status, 405);
    assert.equal((await res.json()).error, 'METHOD_NOT_ALLOWED');

    res = await post(srv.url, '{bad json', 'test-token', true);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'BAD_JSON');

    res = await post(srv.url, { mode: 'unknown' });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'UNKNOWN_MODE');

    res = await post(srv.url, { mode: 'fill', text: '' });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'AI_EMPTY_RESPONSE');
  } finally {
    await srv.stop();
  }
});

test('SCF Web 函数：ping 正确反映 LLM/ASR 配置状态', async () => {
  const srv = await startWorker({ AI_TOKEN: 'test-token', LLM_API_KEY: 'dummy-llm-key' });
  try {
    const res = await post(srv.url, { mode: 'ping' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, llm: true, asr: false });
  } finally {
    await srv.stop();
  }
});

test('SCF Web 函数：限制超大请求体', async () => {
  const srv = await startWorker({ AI_TOKEN: 'test-token' });
  try {
    const res = await post(srv.url, 'x'.repeat(3_100_000), 'test-token', true);
    assert.equal(res.status, 413);
    assert.equal((await res.json()).error, 'BODY_TOO_LARGE');
  } finally {
    await srv.stop();
  }
});

test('Cloudflare 备份与 SCF 版核心逻辑保持一致', async () => {
  const fs = await import('node:fs');
  const cf = fs.readFileSync(path.join(root, 'proxy', 'worker.cloudflare.js'), 'utf8');
  const scf = fs.readFileSync(worker, 'utf8');
  for (const token of [
    'ASR_NOT_CONFIGURED', 'LLM_NOT_CONFIGURED', 'AI_BAD_SCHEMA', 'dev_pid: 1537',
    'FILL_SYSTEM', 'NOTE_SYSTEM', 'safeEqual', 'BAD_JSON', 'UNKNOWN_MODE',
  ]) {
    assert.ok(cf.includes(token), `Cloudflare 版缺少 ${token}`);
    assert.ok(scf.includes(token), `SCF 版缺少 ${token}`);
  }
});
