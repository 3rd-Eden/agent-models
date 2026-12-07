import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { adversarial } from 'agent-models/adversarial';

const solList = [
  'claude-sonnet-5-5-high',
  'claude-4.6-sonnet-medium',
  'gemini-4-neon-low',
  'gemini-3-flash',
  'gpt-5.6-terra-low',
  'kimi-k3-low',
];

describe('adversarial', { concurrency: true }, () => {
  it('pairs gpt sol with sonnet and leaves the other mid-band providers out', () => {
    assert.deepEqual(adversarial('gpt-6.2-sol-high', solList), {
      tier: 'mid',
      adversarial: ['claude-sonnet-5-5-high', 'claude-4.6-sonnet-medium'],
    });

    assert.deepEqual(adversarial('sol 6.2', [
      'claude-sonnet-5-5-high',
      'gemini-4-neon-low',
      'claude-4.6-sonnet-medium',
    ]), {
      tier: 'mid',
      adversarial: ['claude-sonnet-5-5-high', 'claude-4.6-sonnet-medium'],
    });

    assert.deepEqual(adversarial('gpt-6.2-sol-high', solList, { judge: false }), {
      tier: 'mid',
      adversarial: ['claude-sonnet-5-5-high', 'claude-4.6-sonnet-medium'],
    });
  });

  it('adds a same-band gemini as judge and keeps a cross-band gemini out', () => {
    assert.deepEqual(adversarial('gpt-6.2-sol-high', solList, { judge: true }), {
      tier: 'mid',
      adversarial: ['claude-sonnet-5-5-high', 'claude-4.6-sonnet-medium'],
      judge: ['gemini-4-neon-low'],
    });
  });

  it('uses every priced gemini when the band has none', () => {
    assert.deepEqual(adversarial('haiku 5.5', [
      'gpt-6-luna-high',
      'gemini-4-neon-low',
      'gemini-3-flash',
    ], { judge: true }), {
      tier: 'default',
      adversarial: ['gpt-6-luna-high'],
      judge: ['gemini-4-neon-low', 'gemini-3-flash'],
    });
  });

  it('leaves the judge empty when no same-band rival exists', () => {
    assert.deepEqual(adversarial('gpt-6.2-sol-high', ['gemini-3-flash'], { judge: true }), {
      tier: 'mid',
      adversarial: [],
      judge: [],
    });
  });

  it('returns an empty judge when no third provider is in the list', () => {
    assert.deepEqual(adversarial('gpt-6.2-sol-high', ['claude-sonnet-5-high'], { judge: true }), {
      tier: 'mid',
      adversarial: ['claude-sonnet-5-high'],
      judge: [],
    });

    assert.deepEqual(adversarial('claude-fable-5-2-max', []), {
      tier: 'expensive',
      adversarial: [],
    });
  });

  it('uses Google as the rival when the preferred provider has no same-band model', () => {
    assert.deepEqual(adversarial('gpt-6.2-sol-high', [
      'claude-haiku-5-5',
      'gemini-4-neon-low',
    ], { judge: true }), {
      tier: 'mid',
      adversarial: ['gemini-4-neon-low'],
      judge: ['claude-haiku-5-5'],
    });
  });

  it('pairs a gemini with sonnet and uses openai as the judge', () => {
    assert.deepEqual(adversarial('gemini-4-neon-low', [
      'claude-sonnet-5-high',
      'gpt-6.2-sol-high',
      'gemini-3.5-flash',
    ], { judge: true }), {
      tier: 'mid',
      adversarial: ['claude-sonnet-5-high'],
      judge: ['gpt-6.2-sol-high'],
    });
  });

  it('leaves a shared family name out across providers', () => {
    assert.deepEqual(adversarial('grok-4.7-high', [
      'xai/grok-4.7',
      'gpt-6.1-terra-low',
      'claude-haiku-4-5',
    ]), {
      tier: 'low',
      adversarial: ['claude-haiku-4-5'],
    });

    assert.deepEqual(adversarial('grok 4.7', [
      'xai/grok-4.7',
      'grok-4.7-high',
      'gpt-6.1-terra-low',
    ]), {
      tier: 'low',
      adversarial: ['gpt-6.1-terra-low'],
    });
  });

  it('skips entries that do not parse or have no price', () => {
    assert.deepEqual(adversarial('gpt-6.2-sol-high', [
      'not-a-model',
      'claude-sonnet-5-5-high',
      'composer-2.5',
      'claude-4.6-sonnet-medium',
    ]), {
      tier: 'mid',
      adversarial: ['claude-sonnet-5-5-high', 'claude-4.6-sonnet-medium'],
    });
  });

  it('returns undefined when the model has no price or the name spans bands', () => {
    assert.equal(adversarial('sol', ['gpt-6.2-sol-low']), undefined);
    assert.equal(adversarial('haiku', ['gpt-6-luna-low']), undefined);
    assert.equal(adversarial('composer-2.5', []), undefined);
    assert.equal(adversarial('openai/auto', []), undefined);
    assert.equal(adversarial('gpt-5.3-codex-low', []), undefined);
    assert.equal(adversarial('grok-4.6-high', []), undefined);
    assert.equal(adversarial('grok-4.5-high', []), undefined);
    assert.equal(adversarial('muse-spark-1.3-low', []), undefined);
    assert.equal(adversarial('muse-wonder-1.0-max', []), undefined);
    assert.equal(adversarial('kimi-k2.7-code', []), undefined);
    assert.equal(adversarial('gpt-5.3', []), undefined);
    assert.equal(adversarial('Luna v9.6', []), undefined);
    assert.equal(adversarial('GPT 5.5 Nano', ['claude-opus-5-5-max']), undefined);
    assert.equal(adversarial('GPT 5.2 Codex', ['claude-sonnet-5-high']), undefined);
    assert.equal(adversarial(undefined, []), undefined);
    assert.equal(adversarial('gpt-6.2-sol-high', undefined), undefined);
  });
});
