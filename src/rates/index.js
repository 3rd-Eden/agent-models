import { rateCard } from './card.js';

export { rateCard };

/**
 * @typedef {object} TokenBuckets
 * @property {number} [input] Uncached input.
 * @property {number} [output] Generated output.
 * @property {number} [cached] Input served from cache.
 */

/**
 * @typedef {object} RateMetadata
 * @property {string} source Pricing source or reference.
 * @property {string} date Date of the pricing snapshot.
 * @property {string} currency Currency used by the rates.
 */

/**
 * @typedef {RateMetadata & { per?: number | null, models: Record<string, TokenBuckets> }} CustomRateCard
 * Exact model IDs mapped to prices per `per` tokens. A null or omitted `per` means one million tokens.
 */

/**
 * @typedef {RateMetadata & TokenBuckets & { per: number, unit: 'tokens', maxInputTokens?: number }} ModelRate
 * Rates for a single model. The context limit, when present, counts uncached input and cache reads together.
 */

/**
 * @typedef {object} CostEstimate
 * @property {number} value Estimated total in the given currency.
 * @property {string} currency Currency used by the estimate.
 * @property {null} entries The estimate contains no provider-reported line items.
 * @property {RateMetadata & { kind: 'estimate', model: string }} provenance Pricing metadata and exact model ID.
 */

const fields = ['input', 'output', 'cached'];
const bundledRates = new Map(
  rateCard.rows.flatMap(row => row.ids.map(id => [id, row])),
);

/**
 * Validate a caller-supplied rate table. Model IDs are exact keys and each row
 * may declare any non-empty subset of input, output, and cached rates.
 *
 * @param {unknown} prices Value to validate as a custom rate card.
 * @returns {boolean} Whether the metadata and every row are valid.
 */
export function isCustomRateCard(prices) {
  return hasMetadata(prices) && Object.values(prices.models).every(isModelRate);
}

/**
 * Find the bundled standard rates for an exact ID, or use an exact entry from
 * a caller's rate table.
 *
 * @param {string} model Exact model ID.
 * @param {CustomRateCard | typeof rateCard} [prices=rateCard] Card to search.
 * @returns {ModelRate | undefined} The matching rates and their metadata, or undefined if unavailable.
 */
export function lookupRate(model, prices) {
  if (typeof model !== 'string' || model.length === 0) return undefined;
  if (prices === undefined || prices === rateCard) {
    const row = bundledRates.get(model);
    if (!row) return undefined;
    const { source, input, output, cached, maxInputTokens } = row;
    const { date, currency, per, unit } = rateCard;
    return {
      source, date, currency, per, unit, output,
      ...(input === undefined ? {} : { input, cached, maxInputTokens }),
    };
  }

  if (!hasMetadata(prices) || !Object.hasOwn(prices.models, model)) return undefined;
  const row = prices.models[model];
  if (!isModelRate(row)) return undefined;
  const { source, date, currency, per } = prices;
  return { ...row, source, date, currency, per: per ?? rateCard.per, unit: rateCard.unit };
}

/**
 * Estimate a cost from separately counted uncached input, output, and cache
 * reads. Each priced bucket requires a finite, nonnegative count, including zero
 * for known unused buckets. Bundled rates require all three buckets and usage
 * within the model's standard pricing context limit.
 *
 * @param {TokenBuckets} tokens Counts for uncached input, generated output, and cache reads.
 * @param {CustomRateCard | typeof rateCard | undefined} prices Pricing snapshot, supplied explicitly.
 * @param {string} model Exact model ID.
 * @returns {CostEstimate | null} The estimate with pricing provenance, or null when it cannot be calculated.
 */
export function cost(tokens, prices, model) {
  if (prices === undefined || !tokens) return null;
  const rate = lookupRate(model, prices);
  if (!rate) return null;
  if (prices === rateCard && fields.some(field => rate[field] === undefined)) return null;

  let total = 0;
  for (const field of fields) {
    if (rate[field] === undefined) continue;
    const count = tokens[field];
    if (!Number.isFinite(count) || count < 0) return null;
    total += count / rate.per * rate[field];
  }
  if (!Number.isFinite(total)) return null;
  if (rate.maxInputTokens !== undefined && tokens.input + tokens.cached > rate.maxInputTokens) return null;

  const { source, date, currency } = rate;
  return {
    value: total,
    currency,
    entries: null,
    provenance: { kind: 'estimate', source, date, currency, model },
  };
}

/**
 * Whether `prices` has the metadata and `models` object a custom card requires.
 * Row contents are checked separately.
 * @param {unknown} prices Value checked as a custom rate card.
 * @returns {boolean} True when source, date, currency, per, and models have the required shape.
 */
function hasMetadata(prices) {
  return isRecord(prices)
    && typeof prices.source === 'string'
    && typeof prices.date === 'string'
    && typeof prices.currency === 'string'
    && (prices.per == null || (Number.isFinite(prices.per) && prices.per > 0))
    && isRecord(prices.models);
}

/**
 * Whether one card row prices a non-empty subset of input, output, and cached.
 * @param {unknown} rate Row stored under a model id.
 * @returns {boolean} True when every key is a nonnegative finite bucket rate.
 */
function isModelRate(rate) {
  if (!isRecord(rate)) return false;
  const keys = Object.keys(rate);
  return keys.length > 0 && keys.every(field =>
    fields.includes(field) && Number.isFinite(rate[field]) && rate[field] >= 0);
}

/**
 * Whether `value` is a plain object.
 * @param {unknown} value Value to test.
 * @returns {boolean} True for `{}` and `Object.create(null)`. Arrays and class instances are false.
 */
function isRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
}
