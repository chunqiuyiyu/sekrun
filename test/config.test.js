import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadProjectConfig } from '../lib/config.js';
import { resolveConfig } from '../lib/main.js';

test('loads and validates project configuration', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'sekrun-config-'));
  try {
    assert.deepEqual(await loadProjectConfig(root), {});
    const file = path.join(root, 'sekrun.config.json');
    await writeFile(file, JSON.stringify({ baseUrl: 'http://127.0.0.1:8686/v1/chat/completions', model: 'local', maxSteps: 12 }));
    assert.equal((await loadProjectConfig(root)).model, 'local');
    await writeFile(file, '{broken');
    await assert.rejects(loadProjectConfig(root), /sekrun\.config\.json/);
    await writeFile(file, JSON.stringify({ unknown: true }));
    await assert.rejects(loadProjectConfig(root), /Unknown key/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('CLI and environment override project configuration', () => {
  const file = { baseUrl: 'file-url', model: 'file-model', maxSteps: 12, verbose: true };
  const env = { SEKRUN_BASE_URL: 'env-url', SEKRUN_MODEL: 'env-model' };
  const config = resolveConfig({ baseUrl: 'cli-url', maxSteps: 5 }, env, file);
  assert.equal(config.baseUrl, 'cli-url');
  assert.equal(config.model, 'env-model');
  assert.equal(config.maxSteps, 5);
  assert.equal(config.verbose, true);
  assert.equal(resolveConfig({}, {}, file).model, 'file-model');
  assert.equal(resolveConfig({}, {}, {}).maxSteps, 80);
});
