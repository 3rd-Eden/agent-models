import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { adversarial } from 'agent-models/adversarial';
import { format } from 'agent-models/format';
import { parse } from 'agent-models/parse';
import { cost, isCustomRateCard, lookupRate, rateCard } from 'agent-models/rates';
import { tier } from 'agent-models/tier';

const bin = fileURLToPath(new URL('../bin/agent-models.js', import.meta.url));

const tierList = [
  'gpt-6-luna-high',
  'gpt-6-luna-low-fast',
  'claude-haiku-5-5-max',
  'gemini-3-flash',
  'claude-fable-5-2-max',
];

const rivalList = [
  'claude-sonnet-5-5-high',
  'claude-4.6-sonnet-medium',
  'gemini-4-neon-low',
  'gemini-3-flash',
  'gpt-5.6-terra-low',
  'kimi-k3-low',
];

const recordedModel = 'grok-4.7[context=256k,reasoning_effort=high,fast=true]';
const customCard = {
  source: 'https://cursor.com/docs/models/grok-4-7',
  date: '2026-12-07',
  currency: 'USD',
  models: { [recordedModel]: { input: 4, output: 12, cached: 1 } },
};

function run(args, input) {
  return spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', input });
}

function json(args, input) {
  const result = run(args, input);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.at(-1), '\n');
  return JSON.parse(result.stdout);
}

test('parse prints a model and null for an unknown id', () => {
  assert.deepEqual(json(['parse', 'claude-haiku-5-5-max']), parse('claude-haiku-5-5-max'));
  assert.equal(json(['parse', 'not-a-model']), null);
  assert.equal(run(['parse', 'not-a-model']).status, 0);
});

test('format fills a template from a model id, parsed json, or stdin', () => {
  const template = '{model:version} {model:name} - {model:provider}';
  const parsed = parse('gpt-6-luna');
  assert.equal(json(['format', template, '--model', 'gpt-6-luna']), format(parsed, template));
  assert.equal(json(['format', template, '--parsed', JSON.stringify(parsed)]), format(parsed, template));
  assert.equal(json(['format', template], JSON.stringify(parsed)), format(parsed, template));
  assert.equal(json(['format', '{model:name}', '--model', 'not-a-model']), null);
});

test('tier returns the cost band and the other families in it', () => {
  assert.deepEqual(json(['tier', 'haiku 5.5', ...tierList]), tier('haiku 5.5', tierList));
  assert.deepEqual(json(['tier', 'claude-fable-5-2-max']), tier('claude-fable-5-2-max', []));
});

test('adversarial pairs a rival and can add a judge', () => {
  assert.deepEqual(json(['adversarial', 'gpt-6.2-sol-high', ...rivalList]), adversarial('gpt-6.2-sol-high', rivalList));
  assert.deepEqual(
    json(['adversarial', 'gpt-6.2-sol-high', '--judge', ...rivalList]),
    adversarial('gpt-6.2-sol-high', rivalList, { judge: true }),
  );
});

test('lookup-rate, cost, rate-card, and is-custom-rate-card use the bundled or custom card', () => {
  assert.deepEqual(json(['lookup-rate', 'xai/grok-4.7']), lookupRate('xai/grok-4.7'));
  assert.deepEqual(
    json(['cost', 'xai/grok-4.7', '--input', '100000', '--output', '50000', '--cached', '0']),
    cost({ input: 100_000, output: 50_000, cached: 0 }, rateCard, 'xai/grok-4.7'),
  );
  assert.equal(json(['cost', 'xai/grok-4.7', '--input', '100000', '--output', '50000']), null);

  const dir = mkdtempSync(join(tmpdir(), 'agent-models-'));
  const card = join(dir, 'card.json');
  writeFileSync(card, JSON.stringify(customCard));
  const tokens = { input: 1_000_000, output: 500_000, cached: 0 };
  assert.equal(json(['is-custom-rate-card', '--card', card]), true);
  assert.equal(isCustomRateCard(customCard), true);
  assert.deepEqual(
    json(['cost', recordedModel, '--input', '1000000', '--output', '500000', '--cached', '0', '--card', card]),
    cost(tokens, customCard, recordedModel),
  );
  assert.deepEqual(json(['lookup-rate', recordedModel, '--card', '-'], JSON.stringify(customCard)), lookupRate(recordedModel, customCard));
  assert.deepEqual(json(['rate-card']), JSON.parse(JSON.stringify(rateCard)));
});

test('help stays on stderr and a missing argument exits non-zero', () => {
  const help = run(['--help']);
  assert.equal(help.status, 0);
  assert.equal(help.stdout, '');
  assert.match(help.stderr, /adversarial/);
  assert.match(help.stderr, /lookup-rate/);
  assert.match(help.stderr, /is-custom-rate-card/);

  const missing = run(['parse']);
  assert.notEqual(missing.status, 0);
  assert.equal(missing.stdout, '');

  const badCount = run(['cost', 'xai/grok-4.7', '--input', 'no']);
  assert.notEqual(badCount.status, 0);
  assert.equal(badCount.stdout, '');

  const missingCard = run(['is-custom-rate-card']);
  assert.notEqual(missingCard.status, 0);
  assert.equal(missingCard.stdout, '');
});
