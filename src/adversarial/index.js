import { parse } from '../parse/index.js';
import { bandFor, resolve } from '../tier/resolve.js';

// Same-band rival order. A provider outside these three starts at Anthropic.
const PREFERENCE = new Map([
  ['OpenAI', ['Anthropic', 'Google']],
  ['Anthropic', ['OpenAI', 'Google']],
  ['Google', ['Anthropic', 'OpenAI']],
]);
const DEFAULT_ORDER = ['Anthropic', 'OpenAI', 'Google'];

/**
 * @typedef {object} AdversarialResult
 * @property {import('../tier/resolve.js').PriceTier} tier Price tier of the source model.
 * @property {string[]} adversarial Rival IDs from one provider, in input order. Empty when no rival qualifies.
 * @property {string[]} [judge] IDs from a third provider. Present when requested and empty if no judge qualifies.
 */

/**
 * Choose a rival from a different provider and model family. Prefer rivals in
 * the source model's price tier. Effort settings do not affect the choice.
 *
 * @param {string} model Source model ID or name, such as `haiku 5.5`.
 * @param {string[]} list Candidate IDs. Only models with a known price tier qualify.
 * @param {object} [options] Rules for selecting the rival and judge.
 * @param {boolean} [options.fallback=false] Allow a rival in another tier if no same-tier rival exists.
 * @param {boolean} [options.judge=false] After selecting a rival, look for a judge from a third provider.
 * @returns {AdversarialResult | undefined} The selection, or `undefined` if the source has no single known tier.
 */
export function adversarial(model, list, options) {
  if (typeof model !== 'string' || !Array.isArray(list)) return undefined;
  const query = resolve(model);
  if (!query) return undefined;

  const selfProviders = new Set(query.families.map((family) => family.provider));
  const selfNames = new Set(query.families.map((family) => family.name));
  /** @type {Map<string, { same: string[], other: string[] }>} */
  const grouped = new Map();

  for (const entry of list) {
    if (typeof entry !== 'string') continue;
    const parsed = parse(entry);
    if (!parsed) continue;
    if (selfProviders.has(parsed.provider) || selfNames.has(parsed.name)) continue;
    const band = bandFor(parsed.provider, parsed.name, parsed.version);
    if (!band) continue;

    let group = grouped.get(parsed.provider);
    if (!group) {
      group = { same: [], other: [] };
      grouped.set(parsed.provider, group);
    }
    (band === query.tier ? group.same : group.other).push(entry);
  }

  const preferred = preference(selfProviders);
  let band = 'same';
  let rival = firstProvider(preferred, grouped, selfProviders, (group) => group.same.length);
  if (!rival && options?.fallback === true) {
    band = 'other';
    rival = firstProvider(preferred, grouped, selfProviders, (group) => group.other.length);
  }
  const result = { tier: query.tier, adversarial: grouped.get(rival)?.[band] ?? [] };
  if (options?.judge === true) {
    result.judge = [];
    if (rival) {
      const lead = selfProviders.has('Google') ? preferred : ['Google', ...preferred];
      const judge = firstProvider(lead, grouped, selfProviders, (group) => group.same.length || group.other.length, rival);
      const group = judge ? grouped.get(judge) : undefined;
      result.judge = group ? (group.same.length ? group.same : group.other) : [];
    }
  }
  return result;
}

/**
 * Rival providers to try first for the queried provider.
 * A provider outside OpenAI, Anthropic, and Google starts at Anthropic.
 * @param {Set<string>} selfProviders Providers named by the queried model.
 * @returns {string[]} Provider names in the order a rival should be chosen, excluding the queried provider.
 */
function preference(selfProviders) {
  const majors = ['OpenAI', 'Anthropic', 'Google'].filter((provider) => selfProviders.has(provider));
  if (majors.length === 1) return PREFERENCE.get(majors[0]);
  return DEFAULT_ORDER.filter((provider) => !selfProviders.has(provider));
}

/**
 * First provider in preference order, then list order, that `ready` accepts.
 * `skip` is the rival already chosen for the other role.
 *
 * @param {readonly string[]} preferred Providers to try before the rest of the list.
 * @param {Map<string, { same: string[], other: string[] }>} grouped Candidate ids grouped by provider. `same` shares the queried band.
 * @param {Set<string>} selfProviders Providers that cannot be chosen.
 * @param {(group: { same: string[], other: string[] }) => number | boolean} ready Whether a provider's group can fill this role.
 * @param {string} [skip] Provider already chosen for the other role.
 * @returns {string | undefined} The chosen provider, or undefined when no group is ready.
 */
function firstProvider(preferred, grouped, selfProviders, ready, skip) {
  const seen = new Set();
  /**
   * @param {string | undefined} provider Provider to consider.
   * @returns {string | undefined} `provider` when its group is ready and still available.
   */
  const visit = (provider) => {
    if (!provider || provider === skip || selfProviders.has(provider) || seen.has(provider)) return undefined;
    seen.add(provider);
    const group = grouped.get(provider);
    return group && ready(group) ? provider : undefined;
  };

  for (const provider of preferred) {
    const found = visit(provider);
    if (found) return found;
  }
  for (const provider of grouped.keys()) {
    const found = visit(provider);
    if (found) return found;
  }
  return undefined;
}
