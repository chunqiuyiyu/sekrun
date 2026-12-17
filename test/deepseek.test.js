import test from 'node:test';
import assert from 'node:assert/strict';
import { Client, buildRequestBody, parseResponse } from '../lib/deepseek.js';

test('local-compatible requests use configured model without DeepSeek thinking or authorization', async () => {
  let request;
  const client = new Client({
    baseUrl: 'http://127.0.0.1:11434/v1/chat/completions',
    model: 'local-model',
    thinking: false,
    fetchImpl: async (_url, options) => {
      request = options;
      return { ok: true, text: async () => JSON.stringify({ choices: [{ message: { content: 'ok' } }] }) };
    },
  });
  await client.query([{ role: 'user', content: 'hi' }]);
  const body = JSON.parse(request.body);
  assert.equal(body.model, 'local-model');
  assert.equal(body.thinking, undefined);
  assert.equal(request.headers.Authorization, undefined);
  assert.ok(body.tools.length > 0);
});

test('buildRequestBody includes tools when needsTools is true', () => {
  const body = buildRequestBody([{ role: 'system', content: 'test' }], true);
  assert.match(body, /"read_file"/);
  assert.match(body, /"tool_choice":"auto"/);
  assert.match(body, /"thinking":\{"type":"enabled"\}/);
});

test('buildRequestBody always includes tools (needsTools is a no-op)', () => {
  const body = buildRequestBody([{ role: 'system', content: 'test' }], false);
  assert.match(body, /"read_file"/);
  assert.match(body, /"tools"/);
});

test('buildRequestBody tool call arguments are a JSON string', () => {
  const body = buildRequestBody([
    { role: 'system', content: 'test' },
    {
      role: 'assistant',
      content: null,
      tool_calls: [{ id: 'call_1', name: 'read_file', arguments: '{"path":"src/main.zig"}' }],
    },
  ], true);
  assert.match(body, /"arguments":"\{\\\"path\\\":\\\"src\/main\.zig\\\"\}"/);
  assert.doesNotMatch(body, /"arguments":\{"path"/);
});

test('parseResponse extracts content, tool calls, and usage', () => {
  const result = parseResponse(
    JSON.stringify({
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              {
                id: 'call_1',
                type: 'function',
                function: { name: 'list_dir', arguments: '{"path":"."}' },
              },
            ],
          },
        },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
    }),
  );

  assert.equal(result.tool_calls[0].name, 'list_dir');
  assert.equal(result.usage.total_tokens, 3);
});
