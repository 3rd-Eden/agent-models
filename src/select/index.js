import { parse } from '../parse/index.js';
import { upstream, usableCandidates } from '../shared/candidates.js';
import { EFFORTS, TIERS, effortRank, tierRank } from '../tier/index.js';
import { bandFor } from '../tier/resolve.js';

/** @typedef {import('../shared/candidates.js').Candidate} Candidate */
/** @typedef {import('../tier/resolve.js').PriceTier} PriceTier */
/** @typedef {import('../parse/index.js').ParsedModel} ParsedModel */

/**
 * Models that must not be chosen. Names compare without case.
 * @typedef {object} Exclusion
 * @property {string} [author] Model ID that wrote the work. Its provider and family are excluded.
 * @property {string[]} [providers] Provider names to exclude, such as `Anthropic`.
 * @property {string[]} [families] Family names to exclude, such as `Sonnet`.
 */

/**
 * @typedef {object} SelectOptions
 * @property {PriceTier} [minTier='default'] Lowest band that may be returned.
 * @property {PriceTier} [maxTier='expensive'] Highest band that may be returned.
 * @property {string} [effort] Reasoning effort to match. A base ID with no effort also matches, unless its
 *   route parameters name a different effort, such as `[effort=low]`.
 * @property {Exclusion} [exclude] Providers, families, and the author to skip.
 * @property {number} [count=1] Maximum number of candidates to return. Each comes from a different provider.
 */

/**
 * One eligible candidate in the chosen band.
 * @typedef {object} EligibleEntry
 * @property {Candidate} candidate Original inventory entry.
 * @property {ParsedModel} model Parsed upstream model.
 * @property {string} provider Provider from `model`, such as `OpenAI`.
 * @property {string} family Family name from `model`, such as `Sonnet`.
 * @property {PriceTier} tier Price band of `model`.
 */

/**
 * @typedef {object} SelectResult
 * @property {PriceTier | null} tier Chosen band, or null when no candidate qualifies.
 * @property {Candidate[]} candidates Up to `count` original inventory entries from the chosen band, from
 *   different providers. Empty when nothing qualifies.
 * @property {number} found Number of entries in `candidates`. A value below `count` means a shortfall.
 * @property {EligibleEntry[]} eligible Every eligible entry in the chosen band, in preference order: confirmed
 *   (`available`) entries first, then listed entries, each in input order. Apply your own ranking to this list.
 */

/**
 * Choose candidates from the lowest populated price band in `[minTier, maxTier]`.
 * Unpriced candidates never qualify. Denied access applies first, and the inventory is not changed.
 * Inside the band, confirmed (`available`) entries come before `listed` entries, then input order.
 *
 * @param {{ candidates: Candidate[] }} inventory Entries with access state. Use `{ access: 'denied' }` to block a model on an account.
 * @param {SelectOptions} [options] Bounds, effort, exclusions, and how many candidates to return.
 * @returns {SelectResult} The chosen band, the selected entries, and the full eligible list for that band.
 * @throws {TypeError} If an option or inventory entry is invalid.
 *
 * @example
 * const result = select({ candidates: [
 *   { id: 'claude-opus-5-5-high', route: 'cursor', access: 'listed' },
 *   { id: 'gpt-6.2-sol', route: 'native', access: 'available' },
 * ] }, { minTier: 'high' });
 * // result.tier is 'high' and result.candidates[0].id is 'claude-opus-5-5-high'.
 */
export function select(inventory, options) {
  const pool = usableCandidates(inventory);
  const rules = readRules(options);
  return choose(pool, rules, rules.min);
}

/**
 * Choose the next step up after a failed attempt. The result comes from the
 * lowest populated band strictly above the failed one, within `maxTier`. An
 * effort variant of the failed model has the same band, so it is never a
 * step. At the ceiling, or when the failed model has no price, the result is
 * empty and `tier` is null. Never returns a lower band.
 *
 * @param {{ candidates: Candidate[] }} inventory Entries with access state.
 * @param {PriceTier | { id: string, model?: string }} failed Price band that failed, or the failed candidate.
 * @param {Omit<SelectOptions, 'minTier'>} [options] Ceiling, effort, exclusions, and count. `minTier` is ignored.
 * @returns {SelectResult} The next band and its entries, or an empty result at the ceiling.
 * @throws {TypeError} If `failed` or an option is invalid.
 *
 * @example
 * const next = escalate({ candidates: inventory }, 'mid', { maxTier: 'high' });
 * // next.tier is 'high' when a high-band candidate exists, otherwise null.
 */
export function escalate(inventory, failed, options) {
  const pool = usableCandidates(inventory);
  const rules = readRules(options);

  let band = failed;
  if (typeof failed === 'object') {
    if (typeof failed?.id !== 'string' || !failed.id.trim() || (failed.model !== undefined && typeof failed.model !== 'string')) {
      throw new TypeError('failed must be a price tier or an object with an id');
    }
    band = priceOf(failed)?.tier;
  } else if (tierRank(failed) < 0) {
    throw new TypeError(`failed must be a price tier: ${TIERS.join(', ')}`);
  }

  if (!band) return emptyResult();
  return choose(pool, rules, tierRank(band) + 1);
}

/**
 * Validate the options that shape a selection.
 * @param {SelectOptions | undefined} options Caller options.
 * @returns {{ min: number, max: number, effort: string | undefined, count: number, providers: Set<string>, families: Set<string> }}
 *   Band ranks, the requested effort, and lowercased provider and family names that cannot be chosen.
 * @throws {TypeError} If a band, effort, count, or exclusion is invalid.
 */
function readRules(options) {
  const { minTier = 'default', maxTier = 'expensive', effort, exclude, count = 1 } = options ?? {};
  const min = tierRank(minTier);
  const max = tierRank(maxTier);
  if (min < 0) throw new TypeError(`minTier must be one of ${TIERS.join(', ')}`);
  if (max < 0) throw new TypeError(`maxTier must be one of ${TIERS.join(', ')}`);
  if (min > max) throw new TypeError('minTier must not be above maxTier');
  if (effort !== undefined && effortRank(effort) < 0) throw new TypeError(`effort must be one of ${EFFORTS.join(', ')}`);
  if (!Number.isInteger(count) || count < 1) throw new TypeError('count must be a positive integer');

  const { author, providers = [], families = [] } = exclude ?? {};
  if (!Array.isArray(providers) || providers.some((name) => typeof name !== 'string')) {
    throw new TypeError('exclude.providers must be an array of strings');
  }
  if (!Array.isArray(families) || families.some((name) => typeof name !== 'string')) {
    throw new TypeError('exclude.families must be an array of strings');
  }

  const model = typeof author === 'string' ? parse(upstream(author)) : undefined;
  if (author !== undefined && !model) throw new TypeError('exclude.author must be a model ID that parse reads');

  const blockedProviders = [...providers, ...(model ? [model.provider] : [])];
  const blockedFamilies = [...families, ...(model ? [model.name] : [])];
  return {
    min,
    max,
    effort,
    count,
    providers: new Set(blockedProviders.map((name) => name.toLowerCase())),
    families: new Set(blockedFamilies.map((name) => name.toLowerCase())),
  };
}

/**
 * Choose entries from the lowest populated band at or above `floor`.
 * @param {Candidate[]} pool Usable inventory entries in input order.
 * @param {ReturnType<typeof readRules>} rules Validated options.
 * @param {number} floor Lowest band rank that may be chosen.
 * @returns {SelectResult} The chosen band and entries.
 */
function choose(pool, rules, floor) {
  const priced = [];
  for (const candidate of pool) {
    const price = priceOf(candidate);
    if (!price) continue;

    const rank = tierRank(price.tier);
    if (rank < floor || rank > rules.max) continue;

    const { model } = price;
    if (rules.effort !== undefined) {
      // A base ID has no effort of its own. Its route parameters may still name one, such as [effort=high].
      const [, routed] = /[\[,]effort=([^\],]+)/i.exec(candidate.id) ?? [];
      const actual = model.effort ?? routed?.toLowerCase() ?? null;
      if (actual !== null && effortRank(actual) !== effortRank(rules.effort)) continue;
    }

    if (rules.providers.has(model.provider.toLowerCase()) || rules.families.has(model.name.toLowerCase())) continue;
    priced.push({ candidate, rank, model, tier: price.tier });
  }
  if (!priced.length) return emptyResult();

  const lowest = Math.min(...priced.map((entry) => entry.rank));
  const band = priced.filter((entry) => entry.rank === lowest);
  const ordered = [
    ...band.filter((entry) => entry.candidate.access === 'available'),
    ...band.filter((entry) => entry.candidate.access === 'listed'),
  ];

  const candidates = [];
  const providers = new Set();
  for (const { candidate, model } of ordered) {
    if (candidates.length === rules.count) break;
    if (providers.has(model.provider)) continue;
    providers.add(model.provider);
    candidates.push(candidate);
  }

  return {
    tier: TIERS[lowest],
    candidates,
    found: candidates.length,
    eligible: ordered.map(({ candidate, model, tier }) => ({
      candidate, model, provider: model.provider, family: model.name, tier,
    })),
  };
}

/**
 * Parse the price of a candidate's upstream model.
 * @param {{ id: string, model?: string }} candidate Inventory entry or failed candidate.
 * @returns {{ model: ParsedModel, tier: PriceTier } | undefined} The parsed model and band, or undefined when unreadable or unpriced.
 */
function priceOf(candidate) {
  const model = parse(upstream(candidate.model ?? candidate.id));
  const tier = model && bandFor(model.provider, model.name, model.version);
  return tier ? { model, tier } : undefined;
}

/**
 * @returns {SelectResult} A result with no band and no entries.
 */
function emptyResult() {
  return { tier: null, candidates: [], found: 0, eligible: [] };
}
