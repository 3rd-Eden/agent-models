import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { EFFORTS, TIERS, bandOf, effortRank, tier, tierRank } from 'agent-models/tier';

describe('tier', { concurrency: true }, () => {
  it('returns other default-band models for haiku 5.5', () => {
    assert.deepEqual(tier('haiku 5.5', [
      'gpt-6-luna-high',
      'gpt-6-luna-low-fast',
      'claude-haiku-5-5-max',
      'gemini-3-flash',
      'claude-fable-5-2-max',
    ]), {
      tier: 'default',
      models: ['gpt-6-luna-high', 'gpt-6-luna-low-fast'],
    });

    assert.deepEqual(tier('Haiku 5.5', [
      'gpt-5-nano',
      'claude-fable-5-max',
      'gpt-6-luna-low-fast',
      'composer-2.5',
      'not-a-model',
      'gpt-5.6-luna-high',
    ]), {
      tier: 'default',
      models: ['gpt-5-nano', 'gpt-6-luna-low-fast', 'gpt-5.6-luna-high'],
    });

    assert.deepEqual(tier('luna', ['claude-haiku-5-5-low', 'gpt-6-luna-high', 'gpt-5.6-luna-low']), {
      tier: 'default',
      models: ['claude-haiku-5-5-low'],
    });
  });

  it('keeps another family from the same provider and drops every version of the queried family', () => {
    assert.deepEqual(tier('gpt-6-luna-high', [
      'gpt-5.4-nano-none',
      'gpt-6-luna-low',
      'claude-haiku-5-5-thinking-max',
    ]), {
      tier: 'default',
      models: ['gpt-5.4-nano-none', 'claude-haiku-5-5-thinking-max'],
    });

    assert.deepEqual(tier('claude-opus-5-5-max', [
      'claude-opus-4-8-high',
      'gemini-4-argon-high',
      'claude-opus-4',
    ]), {
      tier: 'high',
      models: ['gemini-4-argon-high'],
    });
  });

  it('splits a family when the version changes the price', () => {
    assert.deepEqual(tier('claude-haiku-4-5-20251001', [
      'gpt-6.1-terra-high',
      'gemini-3-flash',
      'gemini-3.8-flash-high',
      'gemini-4-hydrogen-medium',
      'gemini-3.5-flash',
      'gpt-6-luna-low',
      'glm-5.2-max',
      'grok-4.7-low',
    ]), {
      tier: 'low',
      models: [
        'gpt-6.1-terra-high',
        'gemini-3-flash',
        'gemini-3.8-flash-high',
        'gemini-4-hydrogen-medium',
        'glm-5.2-max',
        'grok-4.7-low',
      ],
    });

    assert.deepEqual(tier('gpt-6.2-sol-high', [
      'claude-sonnet-5-5-high',
      'claude-4.6-sonnet-medium',
      'gpt-5.6-sol-high',
      'claude-opus-5-5-high',
      'gemini-4-neon-low',
    ]), {
      tier: 'mid',
      models: ['claude-sonnet-5-5-high', 'claude-4.6-sonnet-medium', 'gemini-4-neon-low'],
    });

    assert.deepEqual(tier('gpt-5.6-sol-xhigh', [
      'claude-opus-5-5-max',
      'gpt-6.2-sol-low',
      'gemini-4-carbon-high',
      'gpt-5.5-extra-high',
    ]), {
      tier: 'high',
      models: ['claude-opus-5-5-max', 'gemini-4-carbon-high', 'gpt-5.5-extra-high'],
    });

    assert.deepEqual(tier('kimi-k3-low', ['claude-sonnet-5-high', 'kimi-k3-max']), {
      tier: 'mid',
      models: ['claude-sonnet-5-high'],
    });
  });

  it('puts astra and retired opus 4 in the expensive band with fable', () => {
    assert.deepEqual(tier('claude-fable-5-2-max', [
      'gpt-6.2-astra-high',
      'gpt-6-astra-low',
      'claude-opus-4',
      'claude-opus-5-5-max',
      'claude-fable-5-max',
    ]), {
      tier: 'expensive',
      models: ['gpt-6.2-astra-high', 'gpt-6-astra-low', 'claude-opus-4'],
    });

    assert.deepEqual(tier('claude-fable-5-2-max', []), { tier: 'expensive', models: [] });
    assert.deepEqual(tier('fable', ['gpt-6.2-astra-max']), { tier: 'expensive', models: ['gpt-6.2-astra-max'] });
  });

  it('returns undefined when the model has no price or the name spans bands', () => {
    assert.equal(tier('sol', ['gpt-6.2-sol-low']), undefined);
    assert.equal(tier('haiku', ['gpt-6-luna-low']), undefined);
    assert.equal(tier('composer-2.5', []), undefined);
    assert.equal(tier('openai/auto', []), undefined);
    assert.equal(tier('gpt-5.3-codex-low', []), undefined);
    assert.equal(tier('grok-4.6-high', []), undefined);
    assert.equal(tier('grok-4.5-high', []), undefined);
    assert.equal(tier('muse-spark-1.3-low', []), undefined);
    assert.equal(tier('muse-wonder-1.0-max', []), undefined);
    assert.equal(tier('kimi-k2.7-code', []), undefined);
    assert.equal(tier('gpt-5.3', []), undefined);
    assert.equal(tier('Luna v9.6', []), undefined);
    assert.equal(tier('GPT 5.5 Nano', ['claude-opus-5-5-max']), undefined);
    assert.equal(tier('GPT 5.2 Codex', ['claude-sonnet-5-high']), undefined);
  });

  it('keeps a v-prefixed version whole and requires the named family to be priced', () => {
    assert.deepEqual(tier('Sol v5.6', ['claude-opus-5-5-max', 'claude-sonnet-5-high']), {
      tier: 'high',
      models: ['claude-opus-5-5-max'],
    });
    assert.deepEqual(tier('Sol 5.6', ['claude-opus-5-5-max', 'claude-sonnet-5-high']), {
      tier: 'high',
      models: ['claude-opus-5-5-max'],
    });
    assert.deepEqual(tier('haiku v55', ['gpt-6-luna-high']), {
      tier: 'default',
      models: ['gpt-6-luna-high'],
    });
    assert.deepEqual(tier('DeepSeek V4.1 Flash 1017', ['gpt-6-luna-low', 'claude-sonnet-5-high']), {
      tier: 'default',
      models: ['gpt-6-luna-low'],
    });
    assert.deepEqual(tier('gpt 5.4', ['claude-sonnet-5-high', 'claude-opus-5-5-max']), {
      tier: 'mid',
      models: ['claude-sonnet-5-high'],
    });
  });

  it('treats a loose grok 4.7 as both providers and a bare id as Cursor', () => {
    const list = ['xai/grok-4.7', 'grok-4.7-high', 'gpt-6.1-terra-low'];
    assert.deepEqual(tier('grok 4.7', list), { tier: 'low', models: ['gpt-6.1-terra-low'] });
    assert.deepEqual(tier('grok-4.7-high', list), {
      tier: 'low',
      models: ['xai/grok-4.7', 'gpt-6.1-terra-low'],
    });
  });

  it('exposes the ordered price bands and effort levels as frozen lists', async () => {
    assert.deepEqual(TIERS, ['default', 'low', 'mid', 'high', 'expensive']);
    assert.deepEqual(EFFORTS, ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'extra-high', 'max']);
    assert.equal(Object.isFrozen(TIERS), true);
    assert.equal(Object.isFrozen(EFFORTS), true);
  });

  it('ranks bands and efforts, and returns -1 for values outside the lists', async () => {
    assert.deepEqual(TIERS.map(tierRank), [0, 1, 2, 3, 4]);
    assert.equal(tierRank('bogus'), -1);
    assert.equal(tierRank('constructor'), -1);

    assert.equal(effortRank('none'), 0);
    assert.equal(effortRank('low') < effortRank('high'), true);
    assert.equal(effortRank('xhigh'), effortRank('extra-high'));
    assert.equal(effortRank('extra-high') < effortRank('max'), true);
    assert.equal(effortRank('turbo'), -1);
    assert.equal(effortRank(undefined), -1);
  });

  it('places one model ID in its band, or returns null when it has no price', async () => {
    assert.equal(bandOf('claude-haiku-5-5-max'), 'default');
    assert.equal(bandOf('gpt-6.2-sol-high'), 'mid');
    assert.equal(bandOf('claude-fable-5-2[effort=max]'), 'expensive');
    assert.equal(bandOf('composer-2.5'), null);
    assert.equal(bandOf('not-a-model'), null);
    assert.equal(bandOf('haiku'), null);
  });
});
