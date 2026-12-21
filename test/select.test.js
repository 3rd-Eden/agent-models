import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { escalate, pick, select } from 'agent-models/select';
import { parse } from 'agent-models/parse';

/**
 * Build an inventory entry on the native route.
 * @param {string} id Launch ID.
 * @param {'available' | 'listed' | 'denied'} [access='available'] Access state.
 * @param {object} [extra] Fields merged into the entry, such as `route` or `account`.
 * @returns {object} Inventory entry.
 */
function entry(id, access = 'available', extra = {}) {
  return { id, route: 'native', access, ...extra };
}

/**
 * The IDs of a selection's chosen candidates and eligible list, for compact assertions.
 * @param {ReturnType<typeof select>} result Selection result.
 * @returns {{ tier: string | null, ids: string[], found: number, eligible: string[] }} Compact view.
 */
function view(result) {
  return {
    tier: result.tier,
    ids: result.candidates.map((candidate) => candidate.id),
    found: result.found,
    eligible: result.eligible.map((item) => item.candidate.id),
  };
}

describe('select', { concurrency: true }, () => {
  it('resolves three catalog IDs from three distinct providers', async () => {
    const ids = ['typesafe/jev-1.14', 'openai/gpt-6-luna-decisions', 'google/gemini-decision-1'];
    assert.deepEqual(ids.map((id) => parse(id).provider), ['TypeSafe', 'OpenAI', 'Google']);
    assert.deepEqual(parse('typesafe/jev-1.14'), {
      id: 'typesafe/jev-1.14', name: 'Jev', version: '1.14', effort: null, provider: 'TypeSafe',
    });
    assert.equal(parse('parallel/decisions-fast').provider, 'Parallel');

    // These IDs have no price in the bundled card, so selection never returns them.
    const result = select({ candidates: ids.map((id) => entry(id)) });
    assert.deepEqual(view(result), { tier: null, ids: [], found: 0, eligible: [] });
  });

  it('never returns a candidate below minTier, and returns nothing rather than downgrade', async () => {
    const inventory = { candidates: [
      entry('claude-haiku-5-5-max'),
      entry('gpt-6-luna-low'),
      entry('gpt-6-luna-high'),
    ] };
    assert.deepEqual(view(select(inventory, { minTier: 'high' })), { tier: null, ids: [], found: 0, eligible: [] });
    assert.equal(select(inventory, { minTier: 'default', maxTier: 'default' }).tier, 'default');
  });

  it('excludes the author provider and family, and keeps other providers', async () => {
    const inventory = { candidates: [
      entry('claude-sonnet-5-5-high', 'listed'),
      entry('claude-opus-5-5-high'),
      entry('gpt-5.5'),
      entry('gemini-4-carbon-high', 'listed'),
    ] };
    const exclude = { author: 'claude-sonnet-5-5-high' };

    assert.deepEqual(view(select(inventory, { minTier: 'high', exclude })), {
      tier: 'high', ids: ['gpt-5.5'], found: 1, eligible: ['gpt-5.5', 'gemini-4-carbon-high'],
    });
    assert.deepEqual(view(select(inventory, { minTier: 'high', exclude, count: 3 })).ids, ['gpt-5.5', 'gemini-4-carbon-high']);
  });

  it('applies explicit provider and family exclusions without case sensitivity', async () => {
    const inventory = { candidates: [entry('claude-opus-5-5-high'), entry('gpt-5.5'), entry('gemini-4-carbon-high')] };
    assert.deepEqual(view(select(inventory, { minTier: 'high', exclude: { providers: ['anthropic'] }, count: 3 })).ids,
      ['gpt-5.5', 'gemini-4-carbon-high']);
    assert.deepEqual(view(select(inventory, { minTier: 'high', exclude: { families: ['GPT'] } })).ids, ['claude-opus-5-5-high']);
  });

  it('returns distinct providers up to count and reports a shortfall', async () => {
    const inventory = { candidates: [entry('gpt-5.5'), entry('gemini-4-carbon-high'), entry('claude-opus-5-5-high')] };
    assert.deepEqual(view(select(inventory, { minTier: 'high', count: 2 })), {
      tier: 'high',
      ids: ['gpt-5.5', 'gemini-4-carbon-high'],
      found: 2,
      eligible: ['gpt-5.5', 'gemini-4-carbon-high', 'claude-opus-5-5-high'],
    });

    const shortfall = select({ candidates: [entry('gpt-5.5'), entry('gpt-5.5-extra-high')] }, { minTier: 'high', count: 3 });
    assert.equal(shortfall.found, 1);
    assert.equal(shortfall.candidates.length, 1);
  });

  it('prefers confirmed candidates, then input order, and lists the whole band in that order', async () => {
    const inventory = { candidates: [
      entry('claude-opus-5-5-high', 'listed'),
      entry('gpt-5.5', 'available'),
      entry('gemini-4-carbon-high', 'listed'),
      entry('gemini-4-argon-high', 'available'),
    ] };
    const result = select(inventory, { minTier: 'high', count: 2 });

    assert.deepEqual(view(result), {
      tier: 'high',
      ids: ['gpt-5.5', 'gemini-4-argon-high'],
      found: 2,
      eligible: ['gpt-5.5', 'gemini-4-argon-high', 'claude-opus-5-5-high', 'gemini-4-carbon-high'],
    });
    assert.deepEqual(result.eligible[1], {
      candidate: inventory.candidates[3],
      model: parse('gemini-4-argon-high'),
      provider: 'Google',
      family: 'Argon',
      tier: 'high',
    });
  });

  it('escalates from a failed mid candidate to the next populated band, not its effort sibling', async () => {
    const inventory = { candidates: [
      entry('claude-sonnet-5-5-medium'),
      entry('claude-sonnet-5-5-high'),
      entry('claude-opus-5-5-high'),
      entry('gemini-4-carbon-high', 'listed'),
    ] };
    const next = escalate(inventory, { id: 'claude-sonnet-5-5-medium' });

    assert.deepEqual(view(next), {
      tier: 'high',
      ids: ['claude-opus-5-5-high'],
      found: 1,
      eligible: ['claude-opus-5-5-high', 'gemini-4-carbon-high'],
    });
    assert.equal(next.candidates[0], inventory.candidates[2]);
  });

  it('escalates to expensive when high is empty, and returns an empty result at the ceiling', async () => {
    const inventory = { candidates: [entry('claude-sonnet-5-5-high'), entry('gpt-6.2-astra')] };
    assert.deepEqual(view(escalate(inventory, 'mid')), {
      tier: 'expensive', ids: ['gpt-6.2-astra'], found: 1, eligible: ['gpt-6.2-astra'],
    });

    const capped = { candidates: [entry('gpt-6.2-astra')] };
    assert.deepEqual(view(escalate(capped, 'high', { maxTier: 'high' })), { tier: null, ids: [], found: 0, eligible: [] });
    assert.deepEqual(view(escalate(capped, 'expensive')), { tier: null, ids: [], found: 0, eligible: [] });
  });

  it('never escalates to a lower band or to an effort sibling of the failed model', async () => {
    const inventory = { candidates: [entry('claude-haiku-5-5-max'), entry('claude-sonnet-5-5-high')] };
    assert.deepEqual(view(escalate(inventory, 'high')), { tier: null, ids: [], found: 0, eligible: [] });

    const siblingOnly = { candidates: [entry('claude-sonnet-5-5-high')] };
    assert.deepEqual(view(escalate(siblingOnly, { id: 'claude-sonnet-5-5-medium' })).tier, null);
  });

  it('returns an empty result when the failed candidate has no price', async () => {
    const inventory = { candidates: [entry('gpt-6.2-astra')] };
    assert.deepEqual(view(escalate(inventory, { id: 'composer-2.5' })), { tier: null, ids: [], found: 0, eligible: [] });
  });

  it('blocks effort variants of a denied model on the same account only', async () => {
    const inventory = { candidates: [
      entry('claude-opus-5-5-high', 'denied', { route: 'cursor', account: 'acct-1' }),
      entry('claude-opus-5-5-max', 'available', { route: 'cursor', account: 'acct-1' }),
      entry('gemini-4-carbon-high', 'listed', { route: 'cursor', account: 'acct-1' }),
    ] };
    assert.deepEqual(view(select(inventory, { minTier: 'high' })), {
      tier: 'high', ids: ['gemini-4-carbon-high'], found: 1, eligible: ['gemini-4-carbon-high'],
    });

    const otherAccount = { candidates: [
      entry('claude-opus-5-5-high', 'denied', { route: 'cursor', account: 'acct-1' }),
      entry('claude-opus-5-5-max', 'available', { route: 'cursor', account: 'acct-2' }),
    ] };
    assert.deepEqual(view(select(otherAccount, { minTier: 'high' })).ids, ['claude-opus-5-5-max']);
  });

  it('accepts an effort match and base IDs, and rejects another effort', async () => {
    const inventory = { candidates: [
      entry('claude-opus-5-5-high'),
      entry('gpt-6.2-sol'),
      entry('claude-opus-5-5-low'),
    ] };
    assert.deepEqual(view(select(inventory, { effort: 'high', minTier: 'high' })).ids, ['claude-opus-5-5-high']);
    assert.deepEqual(view(select(inventory, { effort: 'high' })).ids, ['gpt-6.2-sol']);
    assert.deepEqual(view(select(inventory, { effort: 'high', minTier: 'high', maxTier: 'high' })).eligible,
      ['claude-opus-5-5-high']);
    assert.equal(select({ candidates: [entry('claude-opus-5-5-low')] }, { effort: 'high', minTier: 'high' }).tier, null);
  });

  it('treats xhigh and extra-high as the same effort', async () => {
    const inventory = { candidates: [entry('gpt-5.6-sol-xhigh'), entry('gpt-5.5-extra-high')] };
    assert.deepEqual(view(select(inventory, { effort: 'extra-high', minTier: 'high' })).eligible,
      ['gpt-5.6-sol-xhigh', 'gpt-5.5-extra-high']);
    assert.deepEqual(view(select(inventory, { effort: 'xhigh', minTier: 'high', count: 2 })).ids,
      ['gpt-5.6-sol-xhigh']);
  });

  it('uses the effort in a route parameter when the base ID has none', async () => {
    const inventory = { candidates: [entry('claude-opus-5-5[effort=low]'), entry('claude-opus-5-5-high')] };
    assert.deepEqual(view(select(inventory, { effort: 'high', minTier: 'high' })).ids, ['claude-opus-5-5-high']);
    assert.equal(select({ candidates: [entry('claude-opus-5-5[effort=high]')] }, { effort: 'low', minTier: 'high' }).tier, null);
  });

  it('does not change the inventory or the caller options', async () => {
    const inventory = { candidates: [
      entry('claude-opus-5-5-high', 'denied', { account: 'acct-1' }),
      entry('gpt-5.5'),
      entry('gemini-4-carbon-high', 'listed'),
    ] };
    const exclude = { author: 'claude-sonnet-5-5-high', families: ['Sonnet'] };
    const options = { minTier: 'high', count: 2, exclude };
    const before = structuredClone({ inventory, options });

    const result = select(inventory, options);
    escalate(inventory, 'mid', { exclude });

    assert.deepEqual({ inventory, options }, before);
    assert.equal(result.candidates[0], inventory.candidates[1]);
  });

  it('rejects an invalid option even when the other options are valid', async () => {
    const inventory = { candidates: [entry('gpt-6.2-sol')] };
    assert.throws(() => select(inventory, { minTier: 'high', count: 0 }), TypeError);
    assert.throws(() => select(inventory, { minTier: 'high', count: 1.5 }), TypeError);
    assert.throws(() => select(inventory, { minTier: 'high', effort: 'turbo' }), TypeError);
    assert.throws(() => select(inventory, { minTier: 'urgent' }), TypeError);
    assert.throws(() => select(inventory, { maxTier: 'nope' }), TypeError);
    assert.throws(() => select(inventory, { minTier: 'high', maxTier: 'low' }), TypeError);
    assert.throws(() => select(inventory, { exclude: { author: 'not a model!!' } }), TypeError);
    assert.throws(() => select(inventory, { exclude: { providers: 'Anthropic' } }), TypeError);
    assert.throws(() => select({ candidates: [{ ...entry('x'), access: 'installed' }] }), /inventory.candidates\[\].access/);
    assert.throws(() => select({}), /inventory.candidates must be an array/);
    assert.throws(() => escalate(inventory, 'urgent'), TypeError);
    assert.throws(() => escalate(inventory, { model: 'gpt-6.2-sol' }), TypeError);
    assert.throws(() => escalate(inventory, 'mid', { count: 0 }), TypeError);
  });
});

describe('pick', { concurrency: true }, () => {
  it('picks three decision models from three distinct providers without a price (case 8)', async () => {
    const inventory = { candidates: [
      entry('typesafe/jev-1.14'),
      entry('openai/gpt-6-luna-decisions'),
      entry('google/gemini-decision-1'),
    ] };
    const result = pick(inventory, { count: 3 });

    assert.deepEqual(result.candidates.map((candidate) => parse(candidate.id).provider), ['TypeSafe', 'OpenAI', 'Google']);
    assert.equal(result.found, 3);
    assert.deepEqual(result.eligible.map((item) => item.tier), [null, null, null]);
    assert.equal(result.candidates[0], inventory.candidates[0]);
  });

  it('reports a shortfall when only two providers are readable (case 8)', async () => {
    const result = pick({ candidates: [
      entry('openai/gpt-6-luna-decisions'),
      entry('openai/gpt-5-nano'),
      entry('google/gemini-decision-1'),
    ] }, { count: 3 });

    assert.deepEqual(result.candidates.map((candidate) => candidate.id), ['openai/gpt-6-luna-decisions', 'google/gemini-decision-1']);
    assert.equal(result.found, 2);
    assert.deepEqual(result.eligible.map((item) => [item.provider, item.tier]), [
      ['OpenAI', null],
      ['OpenAI', 'default'],
      ['Google', null],
    ]);
  });

  it('applies a denial to effort variants on the same account and keeps other providers', async () => {
    const inventory = { candidates: [
      entry('openai/gpt-6-luna-decisions', 'denied', { account: 'acct-1' }),
      entry('openai/gpt-6-luna-decisions-high', 'available', { account: 'acct-1' }),
      entry('google/gemini-decision-1'),
      entry('typesafe/jev-1.14'),
    ] };
    const result = pick(inventory, { count: 3 });

    assert.deepEqual(result.candidates.map((candidate) => candidate.id), ['google/gemini-decision-1', 'typesafe/jev-1.14']);
    assert.equal(result.found, 2);
    assert.equal(result.eligible.some((item) => item.provider === 'OpenAI'), false);
  });

  it('prefers confirmed entries, then input order, when the count is smaller than the list', async () => {
    const result = pick({ candidates: [
      entry('typesafe/jev-1.14', 'listed'),
      entry('google/gemini-decision-1', 'available'),
    ] }, { count: 1 });

    assert.deepEqual(result.candidates.map((candidate) => candidate.id), ['google/gemini-decision-1']);
    assert.deepEqual(result.eligible.map((item) => item.candidate.id), ['google/gemini-decision-1', 'typesafe/jev-1.14']);
  });

  it('matches effort on suffixed and base IDs, and rejects other efforts', async () => {
    const inventory = { candidates: [
      entry('openai/gpt-6-luna-decisions-high'),
      entry('openai/gpt-6-luna-decisions-low'),
      entry('google/gemini-decision-1'),
    ] };
    assert.deepEqual(pick(inventory, { effort: 'high', count: 2 }).candidates.map((candidate) => candidate.id),
      ['openai/gpt-6-luna-decisions-high', 'google/gemini-decision-1']);
  });

  it('applies the author and explicit exclusions', async () => {
    const inventory = { candidates: [
      entry('typesafe/jev-1.14'),
      entry('openai/gpt-6-luna-decisions'),
      entry('google/gemini-decision-1'),
    ] };
    assert.deepEqual(pick(inventory, { exclude: { author: 'google/gemini-decision-1' }, count: 3 }).candidates.map((candidate) => candidate.id),
      ['typesafe/jev-1.14', 'openai/gpt-6-luna-decisions']);
    assert.deepEqual(pick(inventory, { exclude: { providers: ['openai'] }, count: 3 }).found, 2);
  });

  it('skips unreadable IDs without an error', async () => {
    const result = pick({ candidates: [entry('not a model!!'), entry('google/gemini-decision-1')] }, { count: 2 });
    assert.deepEqual(result.candidates.map((candidate) => candidate.id), ['google/gemini-decision-1']);
    assert.equal(result.found, 1);
  });

  it('rejects an invalid option or inventory entry', async () => {
    const inventory = { candidates: [entry('google/gemini-decision-1')] };
    assert.throws(() => pick(inventory, { count: 0 }), TypeError);
    assert.throws(() => pick(inventory, { effort: 'turbo' }), TypeError);
    assert.throws(() => pick(inventory, { exclude: { author: 'not a model!!' } }), TypeError);
    assert.throws(() => pick({ candidates: [{ ...entry('x'), access: 'installed' }] }), /inventory.candidates\[\].access/);
  });
});
