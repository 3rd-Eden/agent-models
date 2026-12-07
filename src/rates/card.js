const openaiModels = 'https://developers.openai.com/api/docs/models/';
const anthropic = 'https://platform.claude.com/docs/en/about-claude/pricing';
const google = 'https://ai.google.dev/gemini-api/docs/pricing';
const cursor = 'https://cursor.com/docs/models/grok-4-7';
const xai = 'https://docs.grok.com/developers/models/grok-4.7';

/**
 * @typedef {object} RateRow
 * @property {string} provider Model provider used by tier matching.
 * @property {string} name Model family used by tier matching.
 * @property {readonly (string | null)[]} versions Model versions, with null for an unversioned family.
 * @property {readonly string[]} ids Exact model IDs covered by these rates.
 * @property {string} source Pricing source or tier reference.
 * @property {number} output Price per million generated tokens.
 * @property {number} [input] Price per million uncached input tokens.
 * @property {number} [cached] Price per million cache-read tokens.
 * @property {number} [maxInputTokens] Maximum combined uncached input and cache-read tokens at these rates.
 */

/**
 * Dated standard text prices in USD per million tokens. Full rates use the
 * short-context price where a provider sets thresholds. Output-only rows are
 * reference prices for tier classification.
 * @type {Readonly<{ date: string, currency: string, unit: 'tokens', per: number, rows: readonly RateRow[] }>}
 */
export const rateCard = Object.freeze({
  date: '2026-12-07',
  currency: 'USD',
  unit: 'tokens',
  per: 1_000_000,
  rows: Object.freeze([
    row('OpenAI', 'Luna', ['6'], ['gpt-6-luna'], 0.5, openaiModels + 'gpt-6-luna', 0.1, 0.01, 272_000),
    row('OpenAI', 'Luna', ['5.6'], ['gpt-5.6-luna'], 1.2),
    row('Anthropic', 'Haiku', ['5.5'], ['claude-haiku-5-5'], 0.5, anthropic, 0.1, 0.01, 100_000),
    row('OpenAI', 'Nano', ['5'], ['gpt-5-nano'], 0.4),
    row('OpenAI', 'Nano', ['5.4'], ['gpt-5.4-nano'], 1.25),
    row('DeepSeek', 'Flash 1017', ['4.1'], ['deepseek-v4.1-flash-1017'], 1.2),

    row('OpenAI', 'Terra', ['6.1'], ['gpt-6.1-terra'], 5),
    row('Anthropic', 'Haiku', ['4.5'], ['claude-haiku-4-5'], 5, anthropic, 1, 0.1, 200_000),
    row('OpenAI', 'Mini', ['5'], ['gpt-5-mini'], 2),
    row('OpenAI', 'Mini', ['5.4'], ['gpt-5.4-mini'], 4.5, openaiModels + 'gpt-5.4-mini', 0.75, 0.075, 400_000),
    row('Google', 'Flash', ['3'], ['gemini-3-flash'], 3),
    row('Google', 'Flash', ['3.8'], ['gemini-3.8-flash'], 3.75, google, 0.75, 0.075, 1_048_576),
    row('Google', 'Hydrogen', ['4'], ['gemini-4-hydrogen'], 7.5),
    row('Cursor', 'Grok', ['4.7'], ['grok-4.7'], 6, cursor, 2, 0.5, 256_000),
    row('SpaceXAI', 'Grok', ['4.7'], ['xai/grok-4.7'], 6, xai, 2, 0.5, 200_000),
    row('Z.ai', 'GLM', ['5.2'], ['glm-5.2'], 4.4),

    row('OpenAI', 'Sol', ['6', '6.1', '6.2'], ['gpt-6-sol', 'gpt-6.1-sol', 'gpt-6.2-sol'], 10),
    row('Anthropic', 'Sonnet', ['5', '5.5'], ['claude-sonnet-5', 'claude-sonnet-5-5'], 10),
    row('Anthropic', 'Sonnet', ['4', '4.5', '4.6'], ['claude-sonnet-4', 'claude-sonnet-4-5', 'claude-sonnet-4-6'], 15),
    row('Google', 'Neon', ['4'], ['gemini-4-neon'], 15),
    row('Google', 'Pro', ['3.1'], ['gemini-3.1-pro'], 12),
    row('OpenAI', 'Terra', ['5.6'], ['gpt-5.6-terra'], 12),
    row('OpenAI', 'GPT', ['5.1'], ['gpt-5.1'], 10),
    row('OpenAI', 'GPT', ['5.2'], ['gpt-5.2'], 14),
    row('OpenAI', 'GPT', ['5.4'], ['gpt-5.4'], 15),
    row('Google', 'Flash', ['3.5'], ['gemini-3.5-flash'], 9),
    row('Moonshot', 'K3', [null], ['kimi-k3'], 15),

    row('Anthropic', 'Opus', ['5.5'], ['claude-opus-5-5'], 20),
    row('Anthropic', 'Opus', ['5', '4.8', '4.7', '4.6', '4.5'], ['claude-opus-5', 'claude-opus-4-8', 'claude-opus-4-7', 'claude-opus-4-6', 'claude-opus-4-5'], 25),
    row('Google', 'Carbon', ['4'], ['gemini-4-carbon'], 20),
    row('Google', 'Argon', ['4'], ['gemini-4-argon'], 20),
    row('OpenAI', 'Sol', ['5.6'], ['gpt-5.6-sol'], 30),
    row('OpenAI', 'GPT', ['5.5'], ['gpt-5.5'], 30),

    row('OpenAI', 'Astra', ['6.2'], ['gpt-6.2-astra'], 40),
    row('OpenAI', 'Astra', ['6'], ['gpt-6-astra'], 50),
    row('Anthropic', 'Fable', ['5.2'], ['claude-fable-5-2'], 40),
    row('Anthropic', 'Fable', ['5.1', '5'], ['claude-fable-5-1', 'claude-fable-5'], 50),
    row('Anthropic', 'Opus', ['4', '4.1'], ['claude-opus-4', 'claude-opus-4-1'], 75),
  ]),
});

/**
 * Build a frozen rate row.
 *
 * @param {string} provider Model provider used by tier matching.
 * @param {string} name Model family used by tier matching.
 * @param {(string | null)[]} versions Model versions covered by the row.
 * @param {string[]} ids Exact IDs covered by the row.
 * @param {number} output Price per million generated tokens.
 * @param {string} [source='agent-models tier reference'] Pricing source or tier reference.
 * @param {number} [input] Price per million uncached input tokens.
 * @param {number} [cached] Price per million cache-read tokens.
 * @param {number} [maxInputTokens] Input limit for standard pricing.
 * @returns {Readonly<RateRow>} Frozen rates for the given models.
 */
function row(provider, name, versions, ids, output, source = 'agent-models tier reference', input, cached, maxInputTokens) {
  return Object.freeze({
    provider,
    name,
    versions: Object.freeze(versions),
    ids: Object.freeze(ids),
    source,
    output,
    ...(input === undefined ? {} : { input, cached, maxInputTokens }),
  });
}
