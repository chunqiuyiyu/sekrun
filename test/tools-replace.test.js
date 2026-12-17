import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { dispatch } from '../lib/tools.js';
import { Workspace } from '../lib/workspace.js';

test('replace matches LF tool input against a CRLF file', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'sekrun-replace-'));
  try {
    const file = path.join(root, 'sample.txt');
    await writeFile(file, 'before\r\nafter\r\n');
    const workspace = await Workspace.open(root);
    await dispatch({ workspace }, 'replace', JSON.stringify({ path: 'sample.txt', old_str: 'before\nafter', new_str: 'first\nsecond' }));
    assert.equal(await readFile(file, 'utf8'), 'first\r\nsecond\r\n');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('dispatch returns file errors as model-readable text', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'sekrun-error-'));
  try {
    const workspace = await Workspace.open(root);
    const result = await dispatch({ workspace }, 'read_file', JSON.stringify({ path: 'missing.txt' }));
    assert.match(result, /read_file/);
    assert.match(result, /ENOENT/);
    assert.match(result, /Next step/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
