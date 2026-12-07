import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { discover } from 'agent-models/discover';
import { reviewer } from 'agent-models/reviewer';
import OpenAI from 'openai';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../bin/agent-models.js', import.meta.url));

/**
 * Start an OpenAI-compatible catalog and completion endpoint under a tenant path.
 * @param {import('node:test').TestContext} t Owns the server for this test.
 * @returns {Promise<{baseURL: string, requests: Array<{method: string, path: string, auth?: string, model?: string}>}>}
 *   The configured API root and the requests the tenant received.
 */
async function tenant(t) {
  const requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    requests.push({ method: req.method, path: req.url, auth: req.headers.authorization, model: body.model });
    res.setHeader('content-type', 'application/json');
    if (req.url === '/tenant/v1/models' && req.method === 'GET') {
      res.end(JSON.stringify({ object: 'list', data: [
        { id: 'review-prod', owned_by: 'enterprise' },
        { id: 'author-prod', upstream_model: 'gpt-6.2-astra' },
        { id: 'unknown-prod', owned_by: 'anthropic' },
      ] }));
    } else if (req.url === '/tenant/v1/chat/completions' && req.method === 'POST' && body.model === 'review-prod') {
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Reviewed' } }] }));
    } else {
      res.writeHead(404).end('{}');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return { baseURL: 'http://127.0.0.1:' + address.port + '/tenant/v1', requests };
}

test('the configured client pairs an enterprise alias by upstream model and sends the alias on the wire', async t => {
  const { baseURL, requests } = await tenant(t);
  const oldURL = process.env.OPENAI_BASE_URL;
  process.env.OPENAI_BASE_URL = baseURL + '/wrong-tenant';
  t.after(() => {
    if (oldURL === undefined) delete process.env.OPENAI_BASE_URL;
    else process.env.OPENAI_BASE_URL = oldURL;
  });
  const client = new OpenAI({ baseURL, apiKey: 'fixture-client', maxRetries: 0 });
  const options = { client, aliases: { 'review-prod': 'claude-fable-5-2' } };
  const publicClient = new OpenAI({ baseURL: 'https://api.openai.com/v1', apiKey: 'fixture-public' });
  assert.ok(!discover(undefined, { client: publicClient }).routes.some(route => route.route === 'openai-gateway'));
  assert.ok(discover(undefined, options).routes.some(route => route.route === 'openai-gateway'));
  assert.equal(requests.length, 0);
  const catalog = await discover('openai-gateway', options);
  assert.deepEqual(catalog.candidates, [
    { id: 'review-prod', model: 'claude-fable-5-2', route: 'openai-gateway', access: 'listed' },
    { id: 'author-prod', model: 'gpt-6.2-astra', route: 'openai-gateway', access: 'listed' },
    { id: 'unknown-prod', route: 'openai-gateway', access: 'listed' },
  ]);
  assert.equal(reviewer('gpt-6.2-astra', { candidates: catalog.candidates.slice(1) }).reviewer, null);
  const selection = reviewer('gpt-6.2-astra', catalog, { strict: true });
  assert.equal(selection.match, 'same-tier');
  assert.equal(selection.reviewer.model, 'claude-fable-5-2');
  const reply = await client.chat.completions.create({
    model: selection.reviewer.id, messages: [{ role: 'user', content: 'Review the fixture.' }],
  });
  assert.equal(reply.choices[0].message.content, 'Reviewed');
  assert.deepEqual(requests, [
    { method: 'GET', path: '/tenant/v1/models', auth: 'Bearer fixture-client', model: undefined },
    { method: 'POST', path: '/tenant/v1/chat/completions', auth: 'Bearer fixture-client', model: 'review-prod' },
  ]);
});

test('a failed gateway catalog request reports its HTTP status and uses only the configured tenant', async t => {
  const { baseURL, requests } = await tenant(t);
  const env = { ...process.env, OPENAI_BASE_URL: baseURL + '/unknown', OPENAI_API_KEY: 'fixture-cli' };
  await assert.rejects(exec(process.execPath, [cli, 'discover', '--route', 'openai-gateway'], { env }), {
    code: 1, stderr: /HTTP 404/, stdout: '',
  });
  assert.deepEqual(requests.map(request => request.path), ['/tenant/v1/unknown/models']);
});

test('the CLI discovers an environment gateway without a local executable', async t => {
  const { baseURL, requests } = await tenant(t);
  const env = { ...process.env, PATH: '', OPENAI_BASE_URL: baseURL + '/', OPENAI_API_KEY: 'fixture-cli' };
  const routes = await exec(process.execPath, [cli, 'discover', '--json', '{}'], { env });
  assert.deepEqual(JSON.parse(routes.stdout).routes, [{ route: 'openai-gateway', catalog: 'api' }]);
  assert.equal(requests.length, 0);
  const { stdout } = await exec(process.execPath, [cli, 'discover', '--route', 'openai-gateway',
    '--aliases', '{"author-prod":"gpt-6.2-sol"}'], { env });
  const { candidates } = JSON.parse(stdout);
  assert.equal(candidates.find(entry => entry.id === 'author-prod').model, 'gpt-6.2-sol');
  assert.deepEqual(requests, [{ method: 'GET', path: '/tenant/v1/models', auth: 'Bearer fixture-cli', model: undefined }]);
  for (const value of ['', 'https://api.openai.com/v1/']) {
    const result = await exec(process.execPath, [cli, 'discover', '--json', '{}'], { env: { ...env, OPENAI_BASE_URL: value } });
    assert.deepEqual(JSON.parse(result.stdout).routes, []);
  }
});
