import { parse } from '../parse/index.js';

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
 * Strip trailing route parameters before looking up a model's provider and price.
 * @param {string} id Launch ID or upstream model ID.
 * @returns {string} Trimmed ID without bracketed suffixes such as `[effort=high]`.
 */
export function upstream(id) {
  return id.replace(/(?:\[[^\[\]]*\])+$/, '').trim();
}

/**
 * Check the inventory and return the entries that remain after access checks.
 * Each denial removes the same model on the same account. If either entry omits
 * its account, the denial applies only when the routes match. The caller's array is not changed.
 *
 * @param {{ candidates: Candidate[] }} inventory Models within the caller's account, route, and budget limits.
 * @returns {Candidate[]} Entries that remain after access checks, in input order.
 * @throws {TypeError} If `inventory.candidates` is not an array or an entry has invalid fields.
 */
export function usableCandidates(inventory) {
  if (!Array.isArray(inventory?.candidates)) throw new TypeError('inventory.candidates must be an array');
  for (const candidate of inventory.candidates) {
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

  const denials = new Map();
  for (const candidate of inventory.candidates) {
    if (candidate.access !== 'denied') continue;
    const key = modelKey(candidate);
    if (!denials.has(key)) denials.set(key, []);
    denials.get(key).push(candidate);
  }
  return inventory.candidates.filter((candidate) => {
    if (candidate.access === 'denied') return false;
    return !denials.get(modelKey(candidate))?.some((denied) =>
      candidate.account && denied.account ? candidate.account === denied.account : candidate.route === denied.route);
  });
}

/**
 * Identify the model to which an access rejection applies.
 * @param {{ id: string, model?: string }} candidate Inventory entry with a launch ID and optional upstream ID.
 * @returns {string} Key shared by variants of the same provider, family, version, and snapshot date.
 *   An unrecognized ID uses its trimmed value without route parameters.
 */
function modelKey(candidate) {
  const id = upstream(candidate.model ?? candidate.id);
  const model = parse(id);
  return model ? JSON.stringify([model.provider, model.name, model.version, model.date]) : id;
}
