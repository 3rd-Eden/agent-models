import { PROVIDERS } from '../constants.js';
import { parse } from '../parse/index.js';

/**
 * Standard output price per 1M tokens, short context.
 * `default` is under $2, `low` is $2 up to $8, `mid` is $8 up to $16,
 * `high` is $16 up to $32, and `expensive` is $32 and above.
 * A comment is the output price for that row.
 */
const PRICES = Object.freeze([
  row('OpenAI', 'Luna', ['6'], 'default'), // $0.50
  row('OpenAI', 'Luna', ['5.6'], 'default'), // $1.20
  row('Anthropic', 'Haiku', ['5.5'], 'default'), // $0.50
  row('OpenAI', 'Nano', ['5'], 'default'), // $0.40
  row('OpenAI', 'Nano', ['5.4'], 'default'), // $1.25
  row('DeepSeek', 'Flash 1017', ['4.1'], 'default'), // $1.20

  row('OpenAI', 'Terra', ['6.1'], 'low'), // $5
  row('Anthropic', 'Haiku', ['4.5'], 'low'), // $5
  row('OpenAI', 'Mini', ['5'], 'low'), // $2
  row('OpenAI', 'Mini', ['5.4'], 'low'), // $4.50
  row('Google', 'Flash', ['3'], 'low'), // $3
  row('Google', 'Flash', ['3.8'], 'low'), // $3.75
  row('Google', 'Hydrogen', ['4'], 'low'), // $7.50
  row('Cursor', 'Grok', ['4.7'], 'low'), // $6
  row('SpaceXAI', 'Grok', ['4.7'], 'low'), // $6
  row('Z.ai', 'GLM', ['5.2'], 'low'), // $4.40

  row('OpenAI', 'Sol', ['6', '6.1', '6.2'], 'mid'), // $10
  row('Anthropic', 'Sonnet', ['5', '5.5'], 'mid'), // $10
  row('Anthropic', 'Sonnet', ['4', '4.5', '4.6'], 'mid'), // $15
  row('Google', 'Neon', ['4'], 'mid'), // $15
  row('Google', 'Pro', ['3.1'], 'mid'), // $12
  row('OpenAI', 'Terra', ['5.6'], 'mid'), // $12
  row('OpenAI', 'GPT', ['5.1'], 'mid'), // $10
  row('OpenAI', 'GPT', ['5.2'], 'mid'), // $14
  row('OpenAI', 'GPT', ['5.4'], 'mid'), // $15
  row('Google', 'Flash', ['3.5'], 'mid'), // $9
  row('Moonshot', 'K3', [null], 'mid'), // $15

  row('Anthropic', 'Opus', ['5.5'], 'high'), // $20
  row('Anthropic', 'Opus', ['5', '4.8', '4.7', '4.6', '4.5'], 'high'), // $25
  row('Google', 'Carbon', ['4'], 'high'), // $20
  row('Google', 'Argon', ['4'], 'high'), // $20
  row('OpenAI', 'Sol', ['5.6'], 'high'), // $30
  row('OpenAI', 'GPT', ['5.5'], 'high'), // $30

  row('OpenAI', 'Astra', ['6.2'], 'expensive'), // $40
  row('OpenAI', 'Astra', ['6'], 'expensive'), // $50
  row('Anthropic', 'Fable', ['5.2'], 'expensive'), // $40
  row('Anthropic', 'Fable', ['5.1', '5'], 'expensive'), // $50
  row('Anthropic', 'Opus', ['4', '4.1'], 'expensive'), // $75
]);

const families = new Map();

for (const price of PRICES) {
  const key = familyKey(price.provider, price.name);
  let family = families.get(key);
  if (!family) {
    family = { provider: price.provider, name: price.name, tiers: new Set(), versions: new Map() };
    families.set(key, family);
  }
  for (const version of price.versions) {
    family.versions.set(version, price.tier);
    family.tiers.add(price.tier);
  }
}

const names = [...new Set([...families.values()].map((family) => family.name.toLowerCase()))];
names.sort((left, right) => right.length - left.length);

const aliases = new Map();
for (const entry of PROVIDERS) {
  addAlias(entry.provider, entry.provider);
  for (const prefix of entry.prefixes) addAlias(prefix, entry.provider);
}
const aliasNames = [...aliases.keys()].sort((left, right) => right.length - left.length);

/**
 * Place `model` in a cost band and return the other families from `list` in that band.
 * `model` is an id or a loose name such as `haiku 5.5`. Effort is ignored.
 * The queried family is omitted. A model with no price, or a name that spans bands and has no version, returns `undefined`.
 *
 * @param {string} model
 * @param {string[]} list
 * @returns {{ tier: 'default' | 'low' | 'mid' | 'high' | 'expensive', models: string[] } | undefined}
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
 * @param {string} provider
 * @param {string} name
 * @param {Array<string | null>} versions
 * @param {'default' | 'low' | 'mid' | 'high' | 'expensive'} tierName
 */
function row(provider, name, versions, tierName) {
  return Object.freeze({ provider, name, versions: Object.freeze(versions), tier: tierName });
}

/**
 * @param {string} model
 * @returns {{ tier: string, families: Array<{ provider: string, name: string }> } | undefined}
 */
function resolve(model) {
  const parsed = parse(model);
  if (parsed) {
    const band = bandFor(parsed.provider, parsed.name, parsed.version);
    return band ? { tier: band, families: [{ provider: parsed.provider, name: parsed.name }] } : undefined;
  }
  return loose(model);
}

/**
 * @param {string} provider
 * @param {string} name
 * @param {string | null} version
 * @returns {string | undefined}
 */
function bandFor(provider, name, version) {
  const family = families.get(familyKey(provider, name));
  if (!family) return undefined;
  if (version == null) return family.tiers.size === 1 ? family.tiers.values().next().value : undefined;
  return family.versions.get(version);
}

/**
 * A loose name such as `haiku 5.5` or `Haiku`. The longest model name that lands on one band wins.
 * A `v` prefix stays with its version, so `v5.6` is `5.6`. Words left over after the name,
 * version, and provider must be empty, so an unmapped family cannot inherit another price.
 * @param {string} model
 * @returns {{ tier: string, families: Array<{ provider: string, name: string }> } | undefined}
 */
function loose(model) {
  const text = normalize(model);
  if (!text) return undefined;

  const candidates = [];
  for (const name of names) {
    if (!hasPhrase(text, name)) continue;
    const rest = cutPhrase(text, name);
    const versions = [];
    const words = [];
    for (const token of rest ? rest.split(' ') : []) {
      const version = readVersion(token);
      if (version) versions.push(version);
      else words.push(token);
    }
    if (versions.length > 1 || !explained(words.join(' '), name)) continue;
    const version = versions.length === 1 ? versions[0] : null;
    const hints = hintsIn(words.join(' '), name);
    const match = matchName(name, version, hints);
    if (!match) continue;
    candidates.push({ length: name.length, ...match });
  }

  if (!candidates.length) return undefined;
  candidates.sort((left, right) => right.length - left.length);
  const best = candidates.filter((candidate) => candidate.length === candidates[0].length);
  const bands = new Set(best.map((candidate) => candidate.tier));
  if (bands.size !== 1) return undefined;

  const seen = new Set();
  const matched = [];
  for (const candidate of best) {
    for (const family of candidate.families) {
      const key = familyKey(family.provider, family.name);
      if (seen.has(key)) continue;
      seen.add(key);
      matched.push(family);
    }
  }
  return { tier: best[0].tier, families: matched };
}

/**
 * @param {string} name
 * @param {string | null} version
 * @param {Set<string>} hints
 * @returns {{ tier: string, families: Array<{ provider: string, name: string }> } | undefined}
 */
function matchName(name, version, hints) {
  const matched = [];
  const bands = new Set();
  for (const family of families.values()) {
    if (family.name.toLowerCase() !== name) continue;
    if (hints.size && !hints.has(family.provider)) continue;
    if (version != null) {
      const band = family.versions.get(version);
      if (!band) continue;
      bands.add(band);
    } else {
      for (const band of family.tiers) bands.add(band);
    }
    matched.push({ provider: family.provider, name: family.name });
  }
  if (!matched.length || bands.size !== 1) return undefined;
  return { tier: bands.values().next().value, families: matched };
}

/**
 * `v5.6` is version 5.6. `v41` is version 4.1, the same split `parse` uses for an id token.
 * @param {string} token
 * @returns {string | undefined}
 */
function readVersion(token) {
  const dotted = /^v(\d+\.\d+)$/.exec(token);
  if (dotted) return dotted[1];
  const smashed = /^v(\d)(\d+)$/.exec(token);
  if (smashed) return `${smashed[1]}.${smashed[2]}`;
  if (/^\d+(?:\.\d+)?$/.test(token)) return token;
  return undefined;
}

/**
 * True when every remaining word is a provider alias.
 * @param {string} text
 * @param {string} name
 * @returns {boolean}
 */
function explained(text, name) {
  let rest = text;
  while (rest) {
    const alias = aliasNames.find((candidate) => candidate !== name && hasPhrase(rest, candidate));
    if (!alias) return false;
    rest = cutPhrase(rest, alias);
  }
  return true;
}

/**
 * @param {string} text
 * @param {string} name
 * @returns {Set<string>}
 */
function hintsIn(text, name) {
  const found = new Set();
  const padded = ` ${text} `;
  for (const [alias, providers] of aliases) {
    if (alias === name) continue;
    if (!padded.includes(` ${alias} `)) continue;
    for (const provider of providers) found.add(provider);
  }
  return found;
}

/**
 * @param {string} alias
 * @param {string} provider
 */
function addAlias(alias, provider) {
  const key = normalize(alias);
  if (key.length < 2) return;
  const providers = aliases.get(key) ?? new Set();
  providers.add(provider);
  aliases.set(key, providers);
}

/**
 * @param {string} text
 * @param {string} name
 * @returns {boolean}
 */
function hasPhrase(text, name) {
  return phrasePattern(name).test(` ${text} `);
}

/**
 * @param {string} text
 * @param {string} name
 * @returns {string}
 */
function cutPhrase(text, name) {
  return ` ${text} `.replace(phrasePattern(name), ' ').replace(/\s+/g, ' ').trim();
}

/**
 * @param {string} name
 * @returns {RegExp}
 */
function phrasePattern(name) {
  const body = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return new RegExp(`(?:^|\\s)${body}(?:\\s|$)`);
}

/**
 * @param {string} value
 * @returns {string}
 */
function normalize(value) {
  return value.trim().toLowerCase().replace(/[-_/]+/g, ' ').replace(/[^a-z0-9.\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * @param {string} provider
 * @param {string} name
 * @returns {string}
 */
function familyKey(provider, name) {
  return `${provider}\0${name}`;
}
