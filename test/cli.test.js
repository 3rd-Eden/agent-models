import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { adversarial } from 'agent-models/adversarial';
import { format } from 'agent-models/format';
import { parse } from 'agent-models/parse';
import { cost, isCustomRateCard, lookupRate, rateCard } from 'agent-models/rates';
import { escalate, pick, select } from 'agent-models/select';
import { effortRank, tier } from 'agent-models/tier';

const bin = fileURLToPath(new URL('../bin/agent-models.js', import.meta.url));
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');

const rivalList = ['claude-sonnet-5-5-high', 'gemini-4-neon-low'];
const recordedModel = 'grok-4.7[context=256k,reasoning_effort=high,fast=true]';
const customCard = {
  source: 'https://cursor.com/docs/models/grok-4-7',
  date: '2026-12-07',
  currency: 'USD',
  models: { [recordedModel]: { input: 4, output: 12, cached: 1 } },
};

/**
 * Run the CLI and capture its output.
 * @param {string[]} args Arguments after the bin path.
 * @param {string} [input] Text written to stdin.
 * @returns {import('node:child_process').SpawnSyncReturns<string>} Status, stdout, and stderr.
 */
function run(args, input) {
  return spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', input });
}

/**
 * Run the CLI and parse stdout as JSON. A non-zero exit fails the test.
 * @param {string[]} args Arguments after the bin path.
 * @param {string} [input] Text written to stdin.
 * @returns {unknown} The JSON value printed by the command.
 */
function json(args, input) {
  const result = run(args, input);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.at(-1), '\n');
  return JSON.parse(result.stdout);
}

test('schema prints a working example for every command', () => {
  const contract = json(['schema']);
  assert.equal(contract.call, 'agent-models <command> --json <object>');
  assert.equal(Object.hasOwn(contract.commands, 'discover'), false);
  assert.equal(readme.includes(JSON.stringify(contract.commands.adversarial.example)), true);
  assert.equal(readme.includes(JSON.stringify(contract.commands.cost.example)), true);

  for (const [name, command] of Object.entries(contract.commands)) {
    const result = json([name, '--json', JSON.stringify(command.example)]);
    assert.notEqual(result, undefined, name);
  }
});

test('parse, format, tier, and adversarial accept json, flags, and stdin', () => {
  assert.deepEqual(json(['parse', '--model', 'claude-haiku-5-5-max']), parse('claude-haiku-5-5-max'));
  assert.equal(json(['parse', '--json', '{"model":"not-a-model"}']), null);

  const template = '{model:version} {model:name} - {model:provider}';
  const parsed = parse('gpt-6-luna');
  assert.equal(json(['format', '--template', template, '--model', 'gpt-6-luna']), format(parsed, template));
  assert.equal(json(['format', '--json', JSON.stringify({ template: '{model:name}', parsed })]), 'Luna');
  assert.equal(json(['format'], JSON.stringify({ template: '{model:name}', model: 'not-a-model' })), null);

  const tierPayload = { model: 'haiku 5.5', list: ['gpt-6-luna-high', 'gemini-3-flash'] };
  assert.deepEqual(json(['tier', '--json', JSON.stringify(tierPayload)]), tier(tierPayload.model, tierPayload.list));
  assert.deepEqual(json(['tier', '--model', 'claude-fable-5-2-max']), tier('claude-fable-5-2-max', []));

  const review = { model: 'gpt-6.2-sol-high', list: rivalList, judge: true };
  assert.deepEqual(json(['adversarial'], JSON.stringify(review)), adversarial(review.model, review.list, { judge: true }));
  assert.deepEqual(
    json(['adversarial', '--model', review.model, '--list', rivalList[0], '--list', rivalList[1]]),
    adversarial(review.model, rivalList),
  );
});

test('rates accept the bundled card, an inline card, and @file', () => {
  assert.deepEqual(json(['lookup-rate', '--model', 'xai/grok-4.7']), lookupRate('xai/grok-4.7'));
  assert.deepEqual(
    json(['cost', '--model', 'xai/grok-4.7', '--input', '100000', '--output', '50000', '--cached', '0']),
    cost({ input: 100_000, output: 50_000, cached: 0 }, rateCard, 'xai/grok-4.7'),
  );
  assert.equal(json(['cost', '--json', '{"model":"xai/grok-4.7","input":100000,"output":50000}']), null);

  const dir = mkdtempSync(join(tmpdir(), 'agent-models-'));
  const card = join(dir, 'card.json');
  writeFileSync(card, JSON.stringify(customCard));
  const tokens = { input: 1_000_000, output: 500_000, cached: 0 };
  assert.equal(json(['is-custom-rate-card', '--card', `@${card}`]), true);
  assert.equal(isCustomRateCard(customCard), true);
  assert.deepEqual(
    json(['cost', '--model', recordedModel, '--input', '1000000', '--output', '500000', '--cached', '0', '--card', `@${card}`]),
    cost(tokens, customCard, recordedModel),
  );
  assert.deepEqual(json(['rate-card']), JSON.parse(JSON.stringify(rateCard)));
});

test('a schema mismatch names the field and a missing command exits non-zero', () => {
  const missing = run(['adversarial', '--json', '{}']);
  assert.notEqual(missing.status, 0);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /requires "model"/);
  assert.match(missing.stderr, /Example:/);

  const unknown = run(['adversarial', '--json', '{"model":"gpt-6.2-sol-high","models":[]}']);
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /has no field "models"/);

  const counted = run(['cost', '--json', '{"model":"xai/grok-4.7","input":"100000","output":0,"cached":0}']);
  assert.notEqual(counted.status, 0);
  assert.match(counted.stderr, /"input" must be a nonnegative number/);

  const help = run(['--help']);
  assert.equal(help.status, 0);
  assert.equal(help.stdout, '');
  assert.match(help.stderr, /schema/);
});

test('pick returns the same selection as its JavaScript export', () => {
  const inventory = { candidates: [
    { id: 'typesafe/jev-1.14', route: 'native', access: 'available' },
    { id: 'openai/gpt-6-luna-decisions', route: 'native', access: 'available' },
    { id: 'google/gemini-decision-1', route: 'native', access: 'available' },
  ] };
  const picked = json(['pick', '--json', JSON.stringify({ inventory, count: 3 })]);
  assert.deepEqual(picked, pick(inventory, { count: 3 }));
  assert.deepEqual(picked.candidates.map((candidate) => candidate.id), inventory.candidates.map((candidate) => candidate.id));
});

test('band, rank, select, and escalate match their JavaScript exports', () => {
  const inventory = { candidates: [
    { id: 'claude-opus-5-5-high', route: 'cursor', access: 'listed' },
    { id: 'gemini-4-carbon-high', route: 'native', access: 'available' },
  ] };
  assert.equal(json(['band', '--model', 'claude-haiku-5-5-max']), 'default');
  assert.equal(json(['band', '--model', 'composer-2.5']), null);
  assert.equal(json(['tier-rank', '--tier', 'mid']), 2);
  assert.equal(json(['effort-rank', '--effort', 'extra-high']), effortRank('xhigh'));

  const picked = json(['select', '--json', JSON.stringify({ inventory, minTier: 'high', count: 2 })]);
  assert.deepEqual(picked, select(inventory, { minTier: 'high', count: 2 }));
  assert.deepEqual(picked.candidates.map((candidate) => candidate.id), ['gemini-4-carbon-high', 'claude-opus-5-5-high']);

  assert.deepEqual(
    json(['escalate', '--json', JSON.stringify({ inventory, tier: 'mid' })]),
    escalate(inventory, 'mid'),
  );
  assert.deepEqual(
    json(['escalate', '--json', JSON.stringify({ inventory, failed: { id: 'claude-sonnet-5-5-medium' } })]),
    escalate(inventory, { id: 'claude-sonnet-5-5-medium' }),
  );

  const both = run(['escalate', '--json', JSON.stringify({ inventory, tier: 'mid', failed: { id: 'x' } })]);
  assert.notEqual(both.status, 0);
  assert.match(both.stderr, /exactly one of tier or failed/);
  const badCount = run(['select', '--json', JSON.stringify({ inventory, count: 0 })]);
  assert.notEqual(badCount.status, 0);
  assert.match(badCount.stderr, /count must be a positive integer/);
});
