import { parse } from '../parse/index.js';
import { upstream } from '../shared/candidates.js';
import { bandFor, resolve } from './resolve.js';

/**
 * Price bands, cheapest first.
 * @type {readonly ('default' | 'low' | 'mid' | 'high' | 'expensive')[]}
 */
export const TIERS = Object.freeze(['default', 'low', 'mid', 'high', 'expensive']);

/**
 * Reasoning effort values, lowest first. `xhigh` and `extra-high` have the same rank.
 * @type {readonly string[]}
 */
export const EFFORTS = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'extra-high', 'max']);

const TIER_RANK = new Map(TIERS.map((band, rank) => [band, rank]));
const EFFORT_RANK = new Map([
  ['none', 0],
  ['minimal', 1],
  ['low', 2],
  ['medium', 3],
  ['high', 4],
  ['xhigh', 5],
  ['extra-high', 5],
  ['max', 6],
]);

/**
 * Place `model` in a cost band and return the other families from `list` in that band.
 * `model` is an id or a loose name such as `haiku 5.5`. Effort is ignored.
 * The queried family is omitted. A model with no price, or a name that spans bands and has no version, returns `undefined`.
 *
 * @param {string} model Model id, or a loose name such as `haiku 5.5`.
 * @param {string[]} list Candidate model ids. Entries that do not parse, or that have no price, are skipped.
 * @returns {{ tier: import('./resolve.js').PriceTier, models: string[] } | undefined} The band and the other families in it, in list order. Undefined when the model has no single price.
 */
export function tier(model, list) {
  if (typeof model !== 'string' || !Array.isArray(list)) return undefined;
  const query = resolve(model);
  if (!query) return undefined;

  const models = [];
  for (const entry of list) {
    if (typeof entry !== 'string') continue;
    const parsed = parse(entry);
    if (!parsed) continue;
    const band = bandFor(parsed.provider, parsed.name, parsed.version);
    if (band !== query.tier) continue;
    if (query.families.some((family) => family.provider === parsed.provider && family.name === parsed.name)) continue;
    models.push(entry);
  }

  return { tier: query.tier, models };
}

/**
 * Position of a price band in `TIERS`. Lower numbers cost less.
 * @param {string} tier Price band, such as `mid`.
 * @returns {number} The index in `TIERS`, or -1 when the value is not a band.
 */
export function tierRank(tier) {
  return TIER_RANK.get(tier) ?? -1;
}

/**
 * Position of a reasoning effort in `EFFORTS`. `xhigh` and `extra-high` share one rank.
 * @param {string} effort Reasoning effort, such as `high`.
 * @returns {number} The rank, or -1 when the value is not an effort.
 */
export function effortRank(effort) {
  return EFFORT_RANK.get(effort) ?? -1;
}

/**
 * The price band of one model ID. Route parameters such as `[effort=high]` are ignored.
 * @param {string} model Model ID, such as `claude-haiku-5-5-max`.
 * @returns {import('./resolve.js').PriceTier | null} The band, or null when the ID is unreadable or unpriced.
 */
export function bandOf(model) {
  if (typeof model !== 'string') return null;
  const parsed = parse(upstream(model));
  if (!parsed) return null;

  return bandFor(parsed.provider, parsed.name, parsed.version) ?? null;
}
