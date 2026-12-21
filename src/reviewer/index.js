import { adversarial } from '../adversarial/index.js';
import { upstream, usableCandidates } from '../shared/candidates.js';
import { resolve } from '../tier/resolve.js';

/** @typedef {import('../tier/resolve.js').PriceTier} PriceTier */
/** @typedef {import('../shared/candidates.js').Candidate} Candidate */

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
  const eligible = usableCandidates(inventory);
  if (typeof model !== 'string') return undefined;
  const source = upstream(model);
  const query = resolve(source);
  if (!query) return undefined;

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
