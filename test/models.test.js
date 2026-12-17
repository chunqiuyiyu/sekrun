import test from 'node:test';
import assert from 'node:assert/strict';
import { chatCompletionsUrl, discoverLocalModel } from '../lib/models.js';

test('local model discovery uses /models and selects the first model', async () => {
  let requestedUrl;
  const model = await discoverLocalModel('http://127.0.0.1:8686/v1', undefined, async (url) => {
    requestedUrl = String(url);
    return { ok: true, json: async () => ({ data: [{ id: 'local-gemma' }] }) };
  });
  assert.equal(requestedUrl, 'http://127.0.0.1:8686/v1/models');
  assert.equal(model, 'local-gemma');
  assert.equal(chatCompletionsUrl('http://127.0.0.1:8686/v1'), 'http://127.0.0.1:8686/v1/chat/completions');
  assert.equal(chatCompletionsUrl('http://127.0.0.1:8686/v1/chat/completions'), 'http://127.0.0.1:8686/v1/chat/completions');
});

test('local model discovery reports empty model lists', async () => {
  await assert.rejects(
    discoverLocalModel('http://127.0.0.1:8686/v1', undefined, async () => ({ ok: true, json: async () => ({ data: [] }) })),
    /No model found/,
  );
});
