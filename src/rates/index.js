import { rateCard } from './card.js';

export { rateCard };

const fields = ['input', 'output', 'cached'];
const bundledRates = new Map(
  rateCard.rows.flatMap(row => row.ids.map(id => [id, row])),
);

/**
 * Validate a caller-supplied rate table. Model IDs are exact keys and each row
 * may declare any non-empty subset of input, output, and cached rates.
 */
export function isCustomRateCard(prices) {
  return hasMetadata(prices) && Object.values(prices.models).every(isModelRate);
}

/**
 * Find the bundled standard rates for an exact ID, or use an exact entry from
 * a caller's rate table. Return undefined when the lookup is unavailable.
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
 * reads. Every priced field requires a count, including zero-rated fields.
 */
export function estimateCost(tokens, prices, model) {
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

function hasMetadata(prices) {
  return isRecord(prices)
    && typeof prices.source === 'string'
    && typeof prices.date === 'string'
    && typeof prices.currency === 'string'
    && (prices.per == null || (Number.isFinite(prices.per) && prices.per > 0))
    && isRecord(prices.models);
}

function isModelRate(rate) {
  if (!isRecord(rate)) return false;
  const keys = Object.keys(rate);
  return keys.length > 0 && keys.every(field =>
    fields.includes(field) && Number.isFinite(rate[field]) && rate[field] >= 0);
}

function isRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
}
