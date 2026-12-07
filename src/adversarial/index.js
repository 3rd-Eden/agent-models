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
 * that spans bands and has no version, returns `undefined`.
 *
 * @param {string} model
 * @param {string[]} list
 * @param {{ judge?: boolean }} [options]
 * @returns {{ tier: 'default' | 'low' | 'mid' | 'high' | 'expensive', adversarial: string[], judge?: string[] } | undefined}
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
  const rival = firstProvider(preferred, grouped, selfProviders, (group) => group.same.length);
  const result = { tier: query.tier, adversarial: grouped.get(rival)?.same ?? [] };
  if (options?.judge === true) {
    const lead = selfProviders.has('Google') ? preferred : ['Google', ...preferred];
    const judge = firstProvider(lead, grouped, selfProviders, (group) => group.same.length || group.other.length, rival);
    const group = judge ? grouped.get(judge) : undefined;
    result.judge = group ? (group.same.length ? group.same : group.other) : [];
  }
  return result;
}

/**
 * @param {Set<string>} selfProviders
 * @returns {string[]}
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
 * @param {readonly string[]} preferred
 * @param {Map<string, { same: string[], other: string[] }>} grouped
 * @param {Set<string>} selfProviders
 * @param {(group: { same: string[], other: string[] }) => number | boolean} ready
 * @param {string} [skip]
 * @returns {string | undefined}
 */
function firstProvider(preferred, grouped, selfProviders, ready, skip) {
  const seen = new Set();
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
