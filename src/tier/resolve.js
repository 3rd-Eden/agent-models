import { PROVIDERS } from '../constants.js';
import { parse } from '../parse/index.js';
import { rateCard } from '../rates/card.js';

/** @typedef {'default' | 'low' | 'mid' | 'high' | 'expensive'} PriceTier Band for the price per million output tokens. */

const families = new Map();

for (const price of rateCard.rows) {
  const band = bandForOutput(price.output);
  const key = familyKey(price.provider, price.name);
  let family = families.get(key);
  if (!family) {
    family = { provider: price.provider, name: price.name, tiers: new Set(), versions: new Map() };
    families.set(key, family);
  }
  for (const version of price.versions) {
    family.versions.set(version, band);
    family.tiers.add(band);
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
 * Map an output price per million tokens to a cost band.
 * @param {number} output USD per million generated tokens.
 * @returns {PriceTier} The band that contains `output`.
 */
function bandForOutput(output) {
  if (output < 2) return 'default';
  if (output < 8) return 'low';
  if (output < 16) return 'mid';
  if (output < 32) return 'high';
  return 'expensive';
}

/**
 * Resolve a model id or a loose name to one cost band and the families it names.
 * @param {string} model Model id, or a loose name such as `haiku 5.5`.
 * @returns {{ tier: PriceTier, families: Array<{ provider: string, name: string }> } | undefined} The band and matching families, or undefined when the name spans bands or has no price.
 */
export function resolve(model) {
  const parsed = parse(model);
  if (parsed) {
    const band = bandFor(parsed.provider, parsed.name, parsed.version);
    return band ? { tier: band, families: [{ provider: parsed.provider, name: parsed.name }] } : undefined;
  }
  return loose(model);
}

/**
 * The cost band for one provider, family, and version.
 * An unversioned family maps only when every version of that family shares one band.
 * @param {string} provider Provider name, such as Anthropic.
 * @param {string} name Family name, such as Haiku.
 * @param {string | null} version Family version, or null when the caller did not name one.
 * @returns {PriceTier | undefined} The band, or undefined when the family is unknown or the version is required.
 */
export function bandFor(provider, name, version) {
  const family = families.get(familyKey(provider, name));
  if (!family) return undefined;
  if (version == null) return family.tiers.size === 1 ? family.tiers.values().next().value : undefined;
  return family.versions.get(version);
}

/**
 * A loose name such as `haiku 5.5` or `Haiku`. The longest model name that lands on one band wins.
 * A `v` prefix stays with its version, so `v5.6` is `5.6`. Words left over after the name,
 * version, and provider must be empty, so an unmapped family cannot inherit another price.
 * @param {string} model Loose name, such as `haiku 5.5` or `Haiku`.
 * @returns {{ tier: PriceTier, families: Array<{ provider: string, name: string }> } | undefined} The band and families for the longest matching name, or undefined when the name is ambiguous or unpriced.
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
 * Families whose display name is `name` and that land on one band.
 * @param {string} name Lowercased family name.
 * @param {string | null} version Version to require, or null to accept a family whose versions share one band.
 * @param {Set<string>} hints Provider names that must own the family. Empty means any provider.
 * @returns {{ tier: PriceTier, families: Array<{ provider: string, name: string }> } | undefined} The shared band and families, or undefined when none match or the bands disagree.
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
 * @param {string} token One word from a loose name.
 * @returns {string | undefined} The version, or undefined when the word is not a version.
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
 * @param {string} text Words left after the family name and version were removed.
 * @param {string} name Lowercased family name. It is not treated as its own alias.
 * @returns {boolean} Whether every remaining word names a provider.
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
 * Provider names mentioned beside the family name.
 * @param {string} text Words left after the family name was removed.
 * @param {string} name Lowercased family name. It is not treated as a provider hint.
 * @returns {Set<string>} Providers named by the remaining aliases.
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
 * Record `alias` as a loose-name word for `provider`. Aliases shorter than two characters are ignored.
 * @param {string} alias Provider name or id prefix.
 * @param {string} provider Provider stored on a parsed model.
 * @returns {void}
 */
function addAlias(alias, provider) {
  const key = normalize(alias);
  if (key.length < 2) return;
  const providers = aliases.get(key) ?? new Set();
  providers.add(provider);
  aliases.set(key, providers);
}

/**
 * Whether `name` appears as a whole phrase in `text`.
 * @param {string} text Normalized loose name.
 * @param {string} name Lowercased family name or alias.
 * @returns {boolean} True when `name` is bounded by spaces or the ends of `text`.
 */
function hasPhrase(text, name) {
  return phrasePattern(name).test(` ${text} `);
}

/**
 * Remove the first whole-phrase occurrence of `name` from `text`.
 * @param {string} text Normalized loose name.
 * @param {string} name Lowercased family name or alias.
 * @returns {string} `text` with that phrase removed and the spaces collapsed.
 */
function cutPhrase(text, name) {
  return ` ${text} `.replace(phrasePattern(name), ' ').replace(/\s+/g, ' ').trim();
}

/**
 * A pattern that matches `name` as a whole phrase.
 * @param {string} name Lowercased family name or alias. Spaces match any whitespace.
 * @returns {RegExp} Pattern with boundaries at the start, the end, or a space.
 */
function phrasePattern(name) {
  const body = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return new RegExp(`(?:^|\\s)${body}(?:\\s|$)`);
}

/**
 * Lowercase a loose name and turn separators into spaces.
 * @param {string} value Raw model id or loose name.
 * @returns {string} Words separated by single spaces.
 */
function normalize(value) {
  return value.trim().toLowerCase().replace(/[-_/]+/g, ' ').replace(/[^a-z0-9.\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Map key for one provider and family name.
 * @param {string} provider Provider name.
 * @param {string} name Family name, in its display case.
 * @returns {string} A key that cannot collide when a name contains the provider text.
 */
function familyKey(provider, name) {
  return `${provider}\0${name}`;
}
