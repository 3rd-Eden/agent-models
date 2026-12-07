import { adversarial } from '../adversarial/index.js';
import { parse } from '../parse/index.js';
import { resolve } from '../tier/resolve.js';

/**
 * @typedef {object} Candidate
 * @property {string} id Exact ID used to dispatch the review.
 * @property {string} route Native tool or adapter that offers the ID.
 * @property {'listed'|'available'|'denied'} access Evidence for this route and account.
 * @property {string} [account] Shared entitlement scope across adapters.
 * @property {string} [model] Upstream ID when the launch ID names a gateway.
 */

function upstream(id) {
  return id.replace(/(?:\[[^\[\]]*\])+$/, '').trim();
}

function modelKey(candidate) {
  const id = upstream(candidate.model ?? candidate.id);
  const model = parse(id);
  return model ? JSON.stringify([model.provider, model.name, model.version, model.date]) : id;
}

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
 * Pick a reviewer using access evidence for each route. Preserve the exact dispatch ID.
 * @param {string} model Source model ID or name.
 * @param {{candidates: Candidate[]}} inventory Candidates that meet the user's restrictions.
 * @param {{strict?: boolean}} [options] Require a peer in the same price tier.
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
