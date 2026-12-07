import assert from 'node:assert/strict';
import { test } from 'node:test';

import { estimateCost, isCustomRateCard, lookupRate, rateCard } from 'agent-models/rates';
import { tier } from 'agent-models/tier';

const recordedModel = 'grok-4.7[context=256k,reasoning_effort=high,fast=true]';

test('exposes a dated card with bundled standard rates and shared tier prices', () => {
  const cursor = lookupRate('grok-4.7');
  assert.deepEqual(cursor, {
    source: 'https://cursor.com/docs/models/grok-4-7',
    date: rateCard.date,
    currency: 'USD',
    unit: 'tokens',
    per: 1_000_000,
    input: 2,
    output: 6,
    cached: 0.5,
    maxInputTokens: 256_000,
  });
  assert.equal(lookupRate('xai/grok-4.7').source, 'https://docs.grok.com/developers/models/grok-4.7');
  assert.deepEqual(tier('grok-4.7', ['gemini-3.8-flash', 'gpt-6.2-sol']), {
    tier: 'low',
    models: ['gemini-3.8-flash'],
  });
  assert.equal(lookupRate('gemini-3.8-flash').output, 3.75);
  assert.equal(lookupRate('gpt-6.2-sol').output, 10);
  assert.match(rateCard.date, /^\d{4}-\d{2}-\d{2}$/);
});

test('estimates bundled costs only for listed models with all bucket rates and counts', () => {
  const tokens = { input: 125_000, output: 125_000, cached: 125_000 };
  assert.deepEqual(estimateCost(tokens, rateCard, 'grok-4.7'), {
    value: 1.0625,
    currency: 'USD',
    entries: null,
    provenance: {
      kind: 'estimate',
      source: 'https://cursor.com/docs/models/grok-4-7',
      date: rateCard.date,
      currency: 'USD',
      model: 'grok-4.7',
    },
  });
  assert.equal(estimateCost({ ...tokens, cached: 0 }, rateCard, 'grok-4.7').value, 1);
  assert.equal(estimateCost({ ...tokens, cached: null }, rateCard, 'grok-4.7'), null);
  assert.equal(estimateCost(tokens, undefined, 'grok-4.7'), null);
  assert.equal(estimateCost({ ...tokens, input: 600_000 }, rateCard, 'grok-4.7'), null);
  assert.equal(estimateCost(tokens, rateCard, 'xai/grok-4.7'), null);
  assert.equal(lookupRate('glm-5.2').output, 4.4);
  assert.equal(estimateCost(tokens, rateCard, 'glm-5.2'), null);
  for (const id of [recordedModel, 'grok-4.7-fast', 'grok-4.7-500k', 'xai/grok-4.7:batch', 'claude-haiku-4']) {
    assert.equal(lookupRate(id), undefined, id);
    assert.equal(estimateCost(tokens, rateCard, id), null, id);
  }
});

test('replays exact custom prices and preserves model overrides with no bundled fallback', () => {
  const oldRates = {
    source: 'archived billing schedule',
    date: '2026-06-01',
    currency: 'EUR',
    per: 1000,
    models: {
      [recordedModel]: { input: 4, output: 12, cached: 1 },
      'grok-4.7': { input: 0, output: 6, cached: 0 },
    },
  };
  const tokens = { input: 1000, output: 500, cached: 0 };
  assert.equal(isCustomRateCard(oldRates), true);
  assert.deepEqual(estimateCost(tokens, oldRates, recordedModel), {
    value: 10,
    currency: 'EUR',
    entries: null,
    provenance: {
      kind: 'estimate', source: oldRates.source, date: oldRates.date, currency: 'EUR', model: recordedModel,
    },
  });
  assert.equal(estimateCost(tokens, oldRates, 'grok-4.7').value, 3);
  assert.equal(estimateCost({ ...tokens, input: 0 }, oldRates, 'grok-4.7').value, 3);
  assert.equal(estimateCost({ ...tokens, input: undefined }, oldRates, 'grok-4.7'), null);
  assert.equal(estimateCost(tokens, oldRates, 'xai/grok-4.7'), null);
  assert.equal(estimateCost(tokens, oldRates, recordedModel.toUpperCase()), null);
  assert.equal(lookupRate(recordedModel, oldRates).unit, 'tokens');
});

test('keeps ACP compatibility for sparse rows, explicit zero, and a default rate unit', () => {
  const card = {
    source: 'fixture-rates',
    date: '2026-12-06',
    currency: 'USD',
    models: { cheap: { input: 3, output: 6, cached: 0.5 }, free: { output: 0 } },
  };
  assert.equal(estimateCost({ input: 1_000_000, output: 500_000, cached: 0 }, card, 'cheap').value, 6);
  assert.equal(estimateCost({ output: 500_000 }, { ...card, per: null }, 'free').value, 0);
  assert.equal(estimateCost({ output: 500_000 }, card, 'cheap'), null);
  assert.equal(estimateCost({}, card, 'free'), null);
  assert.equal(lookupRate('constructor', card), undefined);
});

test('rejects invalid rate tables and counts', () => {
  const card = { source: 'fixture-rates', date: '2026-12-06', currency: 'USD', models: { cheap: { input: 1 } } };
  for (const invalid of [
    { ...card, per: 0 },
    { ...card, per: Infinity },
    { ...card, models: [] },
    { ...card, models: { cheap: {} } },
    { ...card, models: { cheap: { input: -1 } } },
    { ...card, models: { cheap: { input: NaN } } },
    { ...card, models: { cheap: { input: 1, unknown: 2 } } },
  ]) {
    assert.equal(isCustomRateCard(invalid), false);
    assert.equal(estimateCost({ input: 1 }, invalid, 'cheap'), null);
  }

  for (const input of [-1, NaN, Infinity, '1']) {
    assert.equal(estimateCost({ input }, card, 'cheap'), null);
  }
});
