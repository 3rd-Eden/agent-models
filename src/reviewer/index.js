import { adversarial } from '../adversarial/index.js';
import { parse } from '../parse/index.js';
import { resolve } from '../tier/resolve.js';

/** @typedef {import('../tier/resolve.js').PriceTier} PriceTier */

/**
 * One model offered through one route.
 * @typedef {object} Candidate
 * @property {string} id Exact launch ID, including any route-specific parameters.
 * @property {string} route Adapter name. Use `native` for the host's built-in reviewer.
 * @property {'listed' | 'available' | 'denied'} access `listed` means advertised, `available` means
 *   confirmed for this account, and `denied` records an access rejection.
 * @property {string} [account] Use the same label for routes that share model access.
 * @property {string} [model] Upstream model ID for provider and price lookup. Defaults to `id`.
 */

/**
 * @typedef {object} ReviewMatch
 * @property {PriceTier} tier Source model's price tier.
 * @property {Candidate} reviewer Original inventory entry. Use its route and exact ID to start the review.
 * @property {PriceTier} reviewerTier Selected model's price tier.
 * @property {'same-tier' | 'cross-tier'} match Whether the two price tiers match.
 */

/**
 * A known source tier always produces a selection. A null reviewer means no candidate qualified.
 * @typedef {ReviewMatch | { tier: PriceTier, reviewer: null, reviewerTier: null, match: null }} ReviewSelection
 */

/**
 * Strip trailing route parameters before looking up a model's provider and price.
 * @param {string} id Launch ID or upstream model ID.
 * @returns {string} Trimmed ID without bracketed suffixes such as `[effort=high]`.
 */
function upstream(id) {
  return id.replace(/(?:\[[^\[\]]*\])+$/, '').trim();
}

/**
 * Identify the model to which an access rejection applies.
 * @param {Candidate} candidate Inventory entry with a launch ID and optional upstream ID.
 * @returns {string} Key shared by variants of the same provider, family, version, and snapshot date.
 *   An unrecognized ID uses its trimmed value without route parameters.
 */
function modelKey(candidate) {
  const id = upstream(candidate.model ?? candidate.id);
  const model = parse(id);
  return model ? JSON.stringify([model.provider, model.name, model.version, model.date]) : id;
}

/**
 * Apply each denial to the same model on the same account. If either entry
 * omits its account, apply the denial only when the routes match.
 * @param {Candidate[]} candidates Validated inventory entries.
 * @returns {Candidate[]} Entries that remain after access checks, in input order.
 */
function allowedCandidates(candidates) {
  const denials = new Map();
  for (const candidate of candidates) {
    if (candidate.access !== 'denied') continue;
    const key = modelKey(candidate);
    if (!denials.has(key)) denials.set(key, []);
    denials.get(key).push(candidate);
  }
  return candidates.filter(candidate => {
    if (candidate.access === 'denied') return false;
    return !denials.get(modelKey(candidate))?.some(denied =>
      candidate.account && denied.account ? candidate.account === denied.account : candidate.route === denied.route);
  });
}

/**
 * Check the access state and identifiers before comparing inventory entries.
 * @param {Candidate} candidate Entry supplied by the caller.
 * @returns {void}
 * @throws {TypeError} If the entry lacks an ID or route, contains a blank or non-string identifier, or has an unknown access state.
 */
function validate(candidate) {
  if (!candidate || !['available', 'listed', 'denied'].includes(candidate.access)) {
    throw new TypeError('inventory.candidates[].access must be available, listed, or denied');
  }
  for (const key of ['id', 'route', 'account', 'model']) {
    if ((key === 'account' || key === 'model') && candidate[key] === undefined) continue;
    if (typeof candidate[key] !== 'string' || !candidate[key].trim()) {
      throw new TypeError('inventory.candidates[].' + key + ' must be a nonempty string');
    }
  }
}

/**
 * Select a reviewer outside the source provider and family. Try confirmed
 * candidates before catalog-only candidates. Within each group, prefer the
 * source price tier, then the native route. A listed selection still needs
 * access confirmation when the caller starts the review.
 *
 * @param {string} model ID or name of the model that produced the work.
 * @param {object} inventory Models within the caller's account, route, and budget limits.
 * @param {Candidate[]} inventory.candidates Entries from the caller's catalog and known access decisions.
 * @param {object} [options] Constraints on the selected reviewer.
 * @param {boolean} [options.strict=false] Require the source price tier in both access groups.
 * @returns {ReviewSelection | undefined} A match, or an object with `reviewer: null` when
 *   no candidate qualifies. Returns `undefined` when the source has no single known price tier.
 * @throws {TypeError} If `inventory.candidates` is not an array or an entry has invalid fields.
 *
 * @example
 * const result = reviewer('gpt-6.2-astra', { candidates: [
 *   { id: 'claude-fable-5-2', route: 'cursor', access: 'listed' },
 *   { id: 'grok-4.7', route: 'grok-build', access: 'available' },
 * ] });
 * // result.reviewer.id is 'grok-4.7' and result.match is 'cross-tier'.
 */
export function reviewer(model, inventory, { strict = false } = {}) {
  if (!Array.isArray(inventory?.candidates)) throw new TypeError('inventory.candidates must be an array');
  inventory.candidates.forEach(validate);
  if (typeof model !== 'string') return undefined;
  const source = upstream(model);
  const query = resolve(source);
  if (!query) return undefined;
  const eligible = allowedCandidates(inventory.candidates);

  for (const access of ['available', 'listed']) {
    const routes = eligible.filter(c => c.access === access);
    for (const fallback of strict ? [false] : [false, true]) {
      for (const pool of [routes.filter(c => c.route === 'native'), routes]) {
        if (!pool.length) continue;
        const ids = pool.map(c => upstream(c.model ?? c.id));
        const [id] = adversarial(source, ids, { fallback }).adversarial;
        if (!id) continue;
        const reviewerTier = resolve(id).tier;
        return { tier: query.tier, reviewer: pool[ids.indexOf(id)], reviewerTier,
          match: reviewerTier === query.tier ? 'same-tier' : 'cross-tier' };
      }
    }
  }
  return { tier: query.tier, reviewer: null, reviewerTier: null, match: null };
}
