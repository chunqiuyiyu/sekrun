import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { commitStagedChanges } from '../lib/repl.js';

const run = promisify(execFile);

test('commitStagedChanges stages and commits unstaged files', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sekrun-commit-'));
  const git = (...args) => run('git', ['-c', `safe.directory=${dir}`, ...args], { cwd: dir });
  try {
    await git('init', '-q');
    await git('config', 'user.name', 'Sekrun Test');
    await git('config', 'user.email', 'test@example.com');
    await writeFile(path.join(dir, 'example.txt'), 'hello');
    const client = { query: async (messages) => {
      assert.match(messages[1].content, /example\.txt/);
      assert.match(messages[1].content, /hello/);
      return { content: 'Add example file', tool_calls: [] };
    } };
    assert.equal(await commitStagedChanges(dir, client), true);
    const { stdout } = await git('log', '-1', '--format=%s');
    assert.equal(stdout.trim(), 'Add example file');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
