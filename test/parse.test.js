import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { PROVIDERS } from '../src/constants.js';
import { parse } from '../src/parse/index.js';
import { format } from 'agent-models/format';

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const fixturePath = path.join(fixturesDir, 'agents-models.txt');

describe('parse', { concurrency: true }, () => {
  it('reads a model id as provider, name, version, and effort', async () => {
    const text = await readFile(fixturePath, 'utf8');
    assert.match(text, /^Available models\n/);
    const entries = catalog(text);
    const ids = new Set(entries.map((entry) => entry.id));

    const expected = [
      { id: 'claude-haiku-5-5-max', name: 'Haiku', version: '5.5', effort: 'max', provider: 'Anthropic' },
      { id: 'claude-haiku-5-5-thinking-max', name: 'Haiku', version: '5.5', effort: 'max', provider: 'Anthropic' },
      { id: 'claude-opus-5-5-max-fast', name: 'Opus', version: '5.5', effort: 'max', provider: 'Anthropic' },
      { id: 'claude-opus-5-thinking-high', name: 'Opus', version: '5', effort: 'high', provider: 'Anthropic' },
      { id: 'claude-fable-5-2-max', name: 'Fable', version: '5.2', effort: 'max', provider: 'Anthropic' },
      { id: 'claude-4.6-sonnet-medium-thinking', name: 'Sonnet', version: '4.6', effort: 'medium', provider: 'Anthropic' },
      { id: 'claude-4.6-opus-high-thinking', name: 'Opus', version: '4.6', effort: 'high', provider: 'Anthropic' },
      { id: 'claude-4.5-sonnet', name: 'Sonnet', version: '4.5', effort: null, provider: 'Anthropic' },
      { id: 'claude-4-sonnet-thinking', name: 'Sonnet', version: '4', effort: null, provider: 'Anthropic' },
      { id: 'gpt-5.3-codex-low-fast', name: 'Codex', version: '5.3', effort: 'low', provider: 'OpenAI' },
      { id: 'gpt-5.3-codex', name: 'Codex', version: '5.3', effort: null, provider: 'OpenAI' },
      { id: 'gpt-5.6-sol-xhigh', name: 'Sol', version: '5.6', effort: 'xhigh', provider: 'OpenAI' },
      { id: 'gpt-5.5-extra-high', name: 'GPT', version: '5.5', effort: 'extra-high', provider: 'OpenAI' },
      { id: 'gpt-5.2', name: 'GPT', version: '5.2', effort: null, provider: 'OpenAI' },
      { id: 'gpt-5.2-fast', name: 'GPT', version: '5.2', effort: null, provider: 'OpenAI' },
      { id: 'gpt-5.4-mini-none', name: 'Mini', version: '5.4', effort: 'none', provider: 'OpenAI' },
      { id: 'gpt-5-mini', name: 'Mini', version: '5', effort: null, provider: 'OpenAI' },
      { id: 'gemini-4-neon-low', name: 'Neon', version: '4', effort: 'low', provider: 'Google' },
      { id: 'gemini-3.8-flash-high', name: 'Flash', version: '3.8', effort: 'high', provider: 'Google' },
      { id: 'gemini-3.1-pro', name: 'Pro', version: '3.1', effort: null, provider: 'Google' },
      { id: 'gemini-3-flash', name: 'Flash', version: '3', effort: null, provider: 'Google' },
      { id: 'grok-4.7-xhigh-fast', name: 'Grok', version: '4.7', effort: 'xhigh', provider: 'Cursor' },
      { id: 'cursor-grok-4.6-high', name: 'Grok', version: '4.6', effort: 'high', provider: 'Cursor' },
      { id: 'composer-2.5', name: 'Composer', version: '2.5', effort: null, provider: 'Cursor' },
      { id: 'composer-2.5-fast', name: 'Composer', version: '2.5', effort: null, provider: 'Cursor' },
      { id: 'muse-spark-1.3-minimal', name: 'Spark', version: '1.3', effort: 'minimal', provider: 'Meta' },
      { id: 'muse-wonder-1.0-max', name: 'Wonder', version: '1.0', effort: 'max', provider: 'Meta' },
      { id: 'kimi-k3-low', name: 'K3', version: null, effort: 'low', provider: 'Moonshot' },
      { id: 'kimi-k2.7-code', name: 'K2.7 Code', version: null, effort: null, provider: 'Moonshot' },
      { id: 'glm-5.2-high', name: 'GLM', version: '5.2', effort: 'high', provider: 'Z.ai' },
      { id: 'deepseek-v41-flash-1017-none', name: 'Flash 1017', version: '4.1', effort: 'none', provider: 'DeepSeek' },
    ];

    for (const model of expected) {
      assert.ok(ids.has(model.id), model.id);
      assert.deepEqual(parse(model.id), model);
    }

    const plain = parse('claude-haiku-5-5-max');
    const thinking = parse('claude-haiku-5-5-thinking-max');
    assert.deepEqual(details(thinking), details(plain));
    assert.notEqual(thinking.id, plain.id);
    assert.deepEqual(details(parse('claude-opus-5-5-max-fast')), details(parse('claude-opus-5-5-max')));

    assert.equal(parse('auto'), undefined);

    for (const entry of entries) {
      if (entry.id === 'auto') continue;
      const parsed = parse(entry.id);
      const keys = ['effort', 'id', 'name', 'provider', 'version'];
      if (parsed.date) keys.push('date');
      if (parsed.weights) keys.push('weights');
      assert.deepEqual(Object.keys(parsed).sort(), keys.sort());
      assert.equal(parsed.id, entry.id);
      assert.equal(parsed.provider, providerFor(entry.id), entry.id);
      assert.equal(parsed.version === null || /^\d+(?:\.\d+)?$/.test(parsed.version), true, entry.id);
      assert.ok(entry.label.toLowerCase().includes(parsed.name.toLowerCase()), `${entry.id} -> ${parsed.name} / ${entry.label}`);
    }
  });

  it('parses model ids from bedrock, vertex, openrouter, and the vercel gateway', async () => {
    const bedrock = await catalogIds('amazon-bedrock.json');
    const vertex = await catalogIds('google-vertex.json');
    const vercel = await catalogIds('vercel-ai-gateway.json');
    const openrouter = await catalogIds('openrouter.json');

    assert.ok(bedrock.includes('global.amazon.ergo-1.0'));
    assert.ok(bedrock.includes('us.amazon.ergo-1.0'));
    assert.ok(vercel.includes('amazon/ergo-1.0'));
    assert.ok(openrouter.includes('amazon/ergo-1.0'));
    assert.ok(vertex.includes('claude-haiku-5-5@default'));
    assert.ok(bedrock.length > 100);
    assert.ok(vertex.length > 20);
    assert.ok(vercel.length > 100);
    assert.ok(openrouter.length > 100);

    const ergo = { name: 'Ergo', version: '1.0', effort: null, provider: 'Amazon' };
    for (const id of ['ergo-1.0', 'amazon.ergo-1.0', 'global.amazon.ergo-1.0', 'us.amazon.ergo-1.0', 'amazon/ergo-1.0', 'amazon/ergo-1-0']) {
      assert.deepEqual(details(parse(id)), ergo);
    }
    assert.deepEqual(details(parse('amazon/ergo-fast')), { name: 'Ergo', version: null, effort: null, provider: 'Amazon' });

    const expected = [
      { id: 'us.anthropic.claude-sonnet-5', name: 'Sonnet', version: '5', effort: null, provider: 'Anthropic' },
      { id: 'au.anthropic.claude-opus-4-6-v1', name: 'Opus', version: '4.6', effort: null, provider: 'Anthropic' },
      { id: 'deepseek.v3.2', name: 'DeepSeek', version: '3.2', effort: null, provider: 'DeepSeek', weights: { access: 'open-weight', license: 'MIT', source: 'https://huggingface.co/deepseek-ai/DeepSeek-V3.2' } },
      { id: 'us.xai.grok-4.7', name: 'Grok', version: '4.7', effort: null, provider: 'SpaceXAI' },
      { id: 'claude-haiku-5-5@default', name: 'Haiku', version: '5.5', effort: null, provider: 'Anthropic' },
      { id: 'claude-haiku-4-5@20251001', name: 'Haiku', version: '4.5', effort: null, provider: 'Anthropic' },
      { id: 'gemini-4-neon', name: 'Neon', version: '4', effort: null, provider: 'Google' },
      { id: 'anthropic/claude-fable-5.2', name: 'Fable', version: '5.2', effort: null, provider: 'Anthropic' },
      { id: 'openai/gpt-4.1-fast', name: 'GPT', version: '4.1', effort: null, provider: 'OpenAI' },
      { id: 'google/gemini-2.5-flash', name: 'Flash', version: '2.5', effort: null, provider: 'Google' },
      { id: 'amazon/nova-2-lite', name: 'Nova 2 Lite', version: null, effort: null, provider: 'Amazon', weights: { access: 'closed-weight', license: 'Proprietary', source: 'https://docs.aws.amazon.com/ai/responsible-ai/nova-2-lite/overview.html' } },
      { id: 'xai/grok-4.7', name: 'Grok', version: '4.7', effort: null, provider: 'SpaceXAI' },
      { id: 'openai/auto', name: 'Auto', version: null, effort: null, provider: 'OpenAI' },
      { id: 'anthropic/auto', name: 'Auto', version: null, effort: null, provider: 'Anthropic' },
      { id: 'amazon/auto', name: 'Auto', version: null, effort: null, provider: 'Amazon' },
    ];

    const ids = new Set([...bedrock, ...vertex, ...vercel, ...openrouter]);
    for (const model of expected) {
      if (model.name !== 'Auto') assert.ok(ids.has(model.id), model.id);
      assert.deepEqual(parse(model.id), model);
    }

    for (const id of ids) {
      const parsed = parse(id);
      if (parsed === undefined) continue;
      assert.equal(parsed.id, id);
      const keys = ['effort', 'id', 'name', 'provider', 'version'];
      if (parsed.date) keys.push('date');
      if (parsed.weights) keys.push('weights');
      assert.deepEqual(Object.keys(parsed).sort(), keys.sort());
      assert.ok(parsed.name.length > 0, id);
      assert.ok(parsed.provider.length > 0, id);
      assert.equal(parsed.version === null || /^\d+(?:\.\d+)?$/.test(parsed.version), true, id);
    }
  });

  it('parses less common GoCode model families and dated Claude ids', () => {
    const expected = [
      { id: 'claude-3-5-sonnet-20241022-alt', name: 'Sonnet Alt', version: '3.5', effort: null, provider: 'Anthropic', date: '2024-10-22' },
      { id: 'cursor-sonnet-4-6', name: 'Sonnet', version: '4.6', effort: null, provider: 'Anthropic' },
      { id: 'o3', name: 'O', version: '3', effort: null, provider: 'OpenAI' },
      { id: 'omni-moderation-latest', name: 'Omni Moderation', version: null, effort: null, provider: 'OpenAI' },
      { id: 'qwen3-235b-a22b-2507', name: '235B A22B 2507', version: '3', effort: null, provider: 'Alibaba', weights: { access: 'open-weight', license: 'Apache-2.0', source: 'https://huggingface.co/Qwen/Qwen3-235B-A22B-Instruct-2507' } },
      { id: 'text-embedding-3-large', name: 'Large', version: '3', effort: null, provider: 'OpenAI' },
      { id: 'text-embedding-3-small', name: 'Small', version: '3', effort: null, provider: 'OpenAI' },
      { id: 'text-embedding-ada-002', name: 'Ada', version: '002', effort: null, provider: 'OpenAI' },
      { id: 'titan-embed-image-v1', name: 'Embed Image', version: '1', effort: null, provider: 'Amazon' },
      { id: 'titan-embed-text-v1', name: 'Embed Text', version: '1', effort: null, provider: 'Amazon' },
      { id: 'titan-embed-text-v2:0', name: 'Embed Text', version: '2', effort: null, provider: 'Amazon' },
    ];
    for (const model of expected) assert.deepEqual(parse(model.id), model);
    assert.deepEqual(parse('gpt-6.2-sol-20261201'), { id: 'gpt-6.2-sol-20261201', name: 'Sol', version: '6.2', effort: null, provider: 'OpenAI', date: '2026-12-01' });
  });

  it('adds known weights to parsed model data', () => {
    assert.equal(parse('ergo-1.0').weights.access, 'open-weight');
    assert.equal(parse('amazon/ergo-1-0').weights.license, 'Amazon Ergo Open-Weights License');
    assert.equal(parse('amazon/nova-2-lite').weights.access, 'closed-weight');
    assert.equal(parse('qwen3-235b-a22b-2507').weights.license, 'Apache-2.0');
    assert.equal(parse('deepseek-v3.2').weights.license, 'MIT');
    assert.equal(parse('gpt-oss-120b').weights.access, 'open-weight');
    assert.equal(Object.hasOwn(parse('gpt-6-luna'), 'weights'), false);
  });
  it('formats parsed fields with a template', () => {
    const parsed = parse('gpt-6-luna');
    assert.equal(format(parsed, '{model:version} {model:name} - {model:provider}'), '6 Luna - OpenAI');
    assert.equal(format(parsed, 'GPT-{model:version} {model:name} · {model:provider}'), 'GPT-6 Luna · OpenAI');
    assert.equal(format(parse('kimi-k3'), '{model:name} {model:version}'), 'K3 ');
    assert.equal(format(parse('ergo-1.0'), '{model:weights.access}'), 'open-weight');
    assert.equal(format(parsed, '{model:date}'), '');
    assert.equal(format(parse('claude-3-5-sonnet-20241022-alt'), '{model:date}'), '2024-10-22');
    assert.equal(format(parse('claude-haiku-4-5-20251001'), 'Claude {model:name} {model:version} ({model:date}) · {model:provider}'), 'Claude Haiku 4.5 (2025-10-01) · Anthropic');
  });

  it('reads TypeSafe, Cloudflare, Parallel, and Span prefixes', async () => {
    assert.deepEqual(parse('typesafe/jev-1.14'), { id: 'typesafe/jev-1.14', name: 'Jev', version: '1.14', effort: null, provider: 'TypeSafe' });
    assert.equal(parse('jev-1.14').provider, 'TypeSafe');
    assert.equal(parse('parallel/decisions-fast').provider, 'Parallel');
    assert.equal(parse('cloudflare/clef-2').provider, 'Cloudflare');
    assert.equal(parse('clef-2').provider, 'Cloudflare');
    assert.equal(parse('span/x-1').provider, 'Span');
    assert.equal(parse('openai/gpt-6-luna-decisions').provider, 'OpenAI');
    assert.equal(parse('google/gemini-decision-1').provider, 'Google');
  });

  it('returns undefined when the id or provider is unknown', async () => {
    assert.equal(parse(''), undefined);
    assert.equal(parse('   '), undefined);
    assert.equal(parse('not-a-model'), undefined);
    assert.equal(parse('claude-opus-4-8[context=1m,effort=high]'), undefined);
    assert.equal(parse('fish-audio/s1'), undefined);
  });
});

/**
 * Read model ids from a JSON catalog fixture.
 * @param {string} file File name inside `test/fixtures`.
 * @returns {Promise<string[]>} The `id` of each model in the file.
 */
async function catalogIds(file) {
  const json = JSON.parse(await readFile(path.join(fixturesDir, file), 'utf8'));
  const models = Array.isArray(json.data) ? json.data : Object.values(json.models);
  return models.map((model) => model.id);
}

/**
 * The parsed fields a catalog assertion compares.
 * @param {NonNullable<ReturnType<typeof parse>>} model Parsed model. The caller has already rejected undefined.
 * @returns {{ name: string, version: string | null, effort: string | null, provider: string }} Name, version, effort, and provider.
 */
function details(model) {
  return { name: model.name, version: model.version, effort: model.effort, provider: model.provider };
}

/**
 * Split a fixture catalog into ids and the label that follows the dash.
 * @param {string} text Lines shaped as `id - label`.
 * @returns {{ id: string, label: string }[]} One entry per matching line. Current and default markers are removed from the label.
 */
function catalog(text) {
  const entries = [];
  for (const line of text.split('\n')) {
    const match = /^(\S+) - (.+)$/.exec(line.trim());
    if (!match) continue;
    entries.push({
      id: match[1],
      label: match[2].replace(/\s*\((?:current|default)(?:,\s*(?:current|default))?\)\s*$/, '').trim(),
    });
  }
  return entries;
}

/**
 * The provider whose prefix matches `id`. A longer prefix wins.
 * @param {string} id Lowercased model id or owner prefix.
 * @returns {string} The matching provider. The test fails when none matches.
 */
function providerFor(id) {
  let found;
  for (const entry of PROVIDERS) {
    for (const prefix of entry.prefixes) {
      if (id !== prefix && !id.startsWith(`${prefix}-`)) continue;
      if (found && found.prefix.length >= prefix.length) continue;
      found = { provider: entry.provider, prefix };
    }
  }
  assert.ok(found, id);
  return found.provider;
}
