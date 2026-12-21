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
 * Options shared by `select`, `escalate`, and `pick`.
 * @typedef {object} PickOptions
 * @property {string} [effort] Reasoning effort to match. A base ID with no effort also matches, unless its
 *   route parameters name a different effort, such as `[effort=low]`.
 * @property {Exclusion} [exclude] Providers, families, and the author to skip.
 * @property {number} [count=1] Maximum number of candidates to return. Each comes from a different provider.
 */

/**
 * @typedef {PickOptions & { minTier?: PriceTier, maxTier?: PriceTier }} SelectOptions
 * `minTier` defaults to `default` and `maxTier` defaults to `expensive`.
 */

/**
 * One eligible candidate.
 * @typedef {object} EligibleEntry
 * @property {Candidate} candidate Original inventory entry.
 * @property {ParsedModel} model Parsed upstream model.
 * @property {string} provider Provider from `model`, such as `OpenAI`.
 * @property {string} family Family name from `model`, such as `Sonnet`.
 * @property {PriceTier | null} tier Price band of `model`, or null when the model is unpriced.
 */

/**
 * @typedef {object} PickResult
 * @property {Candidate[]} candidates Up to `count` original inventory entries, from different providers.
 * @property {number} found Number of entries in `candidates`. A value below `count` means a shortfall.
 * @property {EligibleEntry[]} eligible Every eligible entry, in preference order: confirmed (`available`) entries
 *   first, then listed entries, each in input order.
 */

/**
 * @typedef {PickResult & { tier: PriceTier | null }} SelectResult
 * `tier` is the chosen band, or null when no candidate qualifies. `eligible` holds only entries in that band.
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
  const { min, max } = readBounds(options);
  const filters = readFilters(options);
  return selectBand(entriesFor(pool, filters), min, max, filters.count);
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
  const { max } = readBounds(options);
  const filters = readFilters(options);

  let band = failed;
  if (typeof failed === 'object') {
    if (typeof failed?.id !== 'string' || !failed.id.trim() || (failed.model !== undefined && typeof failed.model !== 'string')) {
      throw new TypeError('failed must be a price tier or an object with an id');
    }
    const model = modelOf(failed);
    band = model && tierOf(model);
  } else if (tierRank(failed) < 0) {
    throw new TypeError(`failed must be a price tier: ${TIERS.join(', ')}`);
  }

  if (!band) return { tier: null, ...outcome([], filters.count) };
  return selectBand(entriesFor(pool, filters), tierRank(band) + 1, max, filters.count);
}

/**
 * Choose up to `count` candidates from distinct providers, with no price rule.
 * Unlike `select`, this accepts every model ID that `parse` reads, priced or not.
 * Unreadable IDs are skipped. Denied access applies first, and the inventory is not changed.
 * Confirmed (`available`) entries come before `listed` entries, then input order.
 *
 * @param {{ candidates: Candidate[] }} inventory Entries with access state.
 * @param {PickOptions} [options] Effort, exclusions, and how many candidates to return.
 * @returns {PickResult} The selected entries and every eligible entry in preference order.
 * @throws {TypeError} If an option or inventory entry is invalid.
 *
 * @example
 * const result = pick({ candidates: [
 *   { id: 'typesafe/jev-1.14', route: 'native', access: 'available' },
 *   { id: 'openai/gpt-6-luna-decisions', route: 'native', access: 'available' },
 *   { id: 'google/gemini-decision-1', route: 'native', access: 'available' },
 * ] }, { count: 3 });
 * // result.candidates map to the TypeSafe, OpenAI, and Google entries. result.found is 3.
 */
export function pick(inventory, options) {
  const pool = usableCandidates(inventory);
  const filters = readFilters(options);
  return outcome(preferConfirmed(entriesFor(pool, filters)), filters.count);
}

/**
 * Validate the price bounds for `select` and `escalate`.
 * @param {SelectOptions | undefined} options Caller options.
 * @returns {{ min: number, max: number }} Band ranks.
 * @throws {TypeError} If a band is unknown or `minTier` is above `maxTier`.
 */
function readBounds(options) {
  const { minTier = 'default', maxTier = 'expensive' } = options ?? {};
  const min = tierRank(minTier);
  const max = tierRank(maxTier);
  if (min < 0) throw new TypeError(`minTier must be one of ${TIERS.join(', ')}`);
  if (max < 0) throw new TypeError(`maxTier must be one of ${TIERS.join(', ')}`);
  if (min > max) throw new TypeError('minTier must not be above maxTier');
  return { min, max };
}

/**
 * Validate the effort, count, and exclusion options shared by every selection.
 * @param {PickOptions | undefined} options Caller options.
 * @returns {{ effort: string | undefined, count: number, providers: Set<string>, families: Set<string> }}
 *   The requested effort, the count, and lowercased provider and family names that cannot be chosen.
 * @throws {TypeError} If the effort, count, or an exclusion is invalid.
 */
function readFilters(options) {
  const { effort, exclude, count = 1 } = options ?? {};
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
    effort,
    count,
    providers: new Set(blockedProviders.map((name) => name.toLowerCase())),
    families: new Set(blockedFamilies.map((name) => name.toLowerCase())),
  };
}

/**
 * Build one entry for each readable model that passes the effort and exclusion filters.
 * @param {Candidate[]} pool Usable inventory entries in input order.
 * @param {ReturnType<typeof readFilters>} filters Validated filters.
 * @returns {EligibleEntry[]} Entries in input order. `tier` is null for unpriced models.
 */
function entriesFor(pool, filters) {
  const entries = [];
  for (const candidate of pool) {
    const model = modelOf(candidate);
    if (!model) continue;

    if (filters.effort !== undefined) {
      // A base ID has no effort of its own. Its route parameters may still name one, such as [effort=high].
      const [, routed] = /[\[,]effort=([^\],]+)/i.exec(candidate.id) ?? [];
      const actual = model.effort ?? routed?.toLowerCase() ?? null;
      if (actual !== null && effortRank(actual) !== effortRank(filters.effort)) continue;
    }

    if (filters.providers.has(model.provider.toLowerCase()) || filters.families.has(model.name.toLowerCase())) continue;
    entries.push({ candidate, model, provider: model.provider, family: model.name, tier: tierOf(model) });
  }
  return entries;
}

/**
 * Choose from the lowest populated price band in `[min, max]`.
 * @param {EligibleEntry[]} entries Entries from `entriesFor`.
 * @param {number} min Lowest band rank that may be chosen.
 * @param {number} max Highest band rank that may be chosen.
 * @param {number} count Maximum candidates to return.
 * @returns {SelectResult} The chosen band and entries. `tier` is null when no entry is priced in range.
 */
function selectBand(entries, min, max, count) {
  const inRange = entries.filter((entry) => entry.tier !== null && tierRank(entry.tier) >= min && tierRank(entry.tier) <= max);
  if (!inRange.length) return { tier: null, ...outcome([], count) };

  const lowest = Math.min(...inRange.map((entry) => tierRank(entry.tier)));
  const band = inRange.filter((entry) => tierRank(entry.tier) === lowest);
  return { tier: TIERS[lowest], ...outcome(preferConfirmed(band), count) };
}

/**
 * Pick candidates from ordered entries, one per provider, up to `count`.
 * @param {EligibleEntry[]} eligible Entries in preference order.
 * @param {number} count Maximum candidates to return.
 * @returns {PickResult} The selected candidates, their number, and the full ordered list.
 */
function outcome(eligible, count) {
  const candidates = [];
  const providers = new Set();
  for (const entry of eligible) {
    if (candidates.length === count) break;
    if (providers.has(entry.provider)) continue;
    providers.add(entry.provider);
    candidates.push(entry.candidate);
  }
  return { candidates, found: candidates.length, eligible };
}

/**
 * Confirmed (`available`) entries first, then listed entries. Input order holds within each group.
 * @param {EligibleEntry[]} entries Entries in input order.
 * @returns {EligibleEntry[]} Entries in preference order.
 */
function preferConfirmed(entries) {
  return [
    ...entries.filter((entry) => entry.candidate.access === 'available'),
    ...entries.filter((entry) => entry.candidate.access === 'listed'),
  ];
}

/**
 * Parse a candidate's upstream model.
 * @param {{ id: string, model?: string }} candidate Inventory entry or failed candidate.
 * @returns {ParsedModel | undefined} The parsed model, or undefined when the ID is unreadable.
 */
function modelOf(candidate) {
  return parse(upstream(candidate.model ?? candidate.id));
}

/**
 * @param {ParsedModel} model Parsed upstream model.
 * @returns {PriceTier | null} The model's band, or null when it is unpriced.
 */
function tierOf(model) {
  return bandFor(model.provider, model.name, model.version) ?? null;
}
