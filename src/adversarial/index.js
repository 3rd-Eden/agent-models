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
 * Pick a same-band rival from another provider, and optionally a third provider as judge.
 * `model` is an id or a loose name such as `haiku 5.5`. Effort is ignored.
 * The queried provider and family name are omitted. A model with no price, or a name
 * that spans bands and has no version, returns `undefined`. A judge is chosen only
 * after a rival is selected. With no rival, `judge` is an empty list.
 *
 * @param {string} model Model id, or a loose name such as `haiku 5.5`.
 * @param {string[]} list Candidate model ids. The queried provider and family name are left out.
 * @param {{ judge?: boolean, fallback?: boolean }} [options] Enable a third provider as judge or allow another band when no same-band rival exists.
 * @returns {{ tier: 'default' | 'low' | 'mid' | 'high' | 'expensive', adversarial: string[], judge?: string[] } | undefined} The band, the rival ids, and judge ids when requested. Undefined when the model has no single price.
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
