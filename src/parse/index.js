import { EFFORTS, EXTRA, EXTRA_HIGH, FAST, GEOS, PROVIDERS, THINKING, weights } from '../constants.js';

const ID_PATTERN = /^[~a-z0-9]+(?:[./:@-][~a-z0-9]+)*$/;
const GEO_PATTERN = new RegExp(`^(?:${GEOS.join('|')})\\.([a-z0-9-]+)\\.(.+)$`);

/**
 * Known weight access for one parsed model. Absent `weights` means unknown, not closed.
 * @typedef {object} ModelWeights
 * @property {'open-weight' | 'closed-weight'} access Whether the weights are published.
 * @property {string} license License name.
 * @property {string} source Page that states the access and license.
 */

/**
 * A model id split into display fields.
 * @typedef {object} ParsedModel
 * @property {string} id Trimmed input.
 * @property {string} name Display name, such as Haiku or Grok.
 * @property {string | null} version Version such as `5.5`, or null when the id has none.
 * @property {string | null} effort `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `extra-high`, `max`, or null.
 * @property {string} provider Company that owns the model.
 * @property {string} [date] Snapshot date as `YYYY-MM-DD`, present when the id contains an 8-digit date.
 * @property {ModelWeights} [weights] Known weight access.
 */

/**
 * Split a model id into the model name, version, effort, and provider.
 * `claude-haiku-5-5-max` is Haiku 5.5 at effort max, from Anthropic.
 * `global.amazon.ergo-1.0` is Ergo 1.0, from Amazon.
 *
 * @param {string} modelId Model id. Matching ignores case.
 * @returns {ParsedModel | undefined} The parsed fields, or undefined when the id is empty, unreadable, or from an unknown provider.
 */
export function parse(modelId) {
  const id = modelId.trim();
  const key = id.toLowerCase();
  if (!key || !ID_PATTERN.test(key)) return undefined;

  let route = null;
  const slash = key.indexOf('/');
  if (slash > 0) {
    const known = findProvider(key.slice(0, slash).replace(/^~/, ''), true);
    if (!known) return undefined;
    route = { ...known, slug: key.slice(slash + 1) };
  } else {
    const geo = GEO_PATTERN.exec(key);
    if (geo) {
      const known = findProvider(geo[1], true);
      if (!known) return undefined;
      route = { ...known, slug: geo[2] };
    } else {
      const dotted = /^([a-z0-9-]+)\.(.+)$/.exec(key);
      const known = dotted && findProvider(dotted[1], true);
      if (known) route = { ...known, slug: dotted[2] };
    }
  }

  const modelSlug = route ? route.slug : key;
  const titan = modelSlug.startsWith('titan-');
  const dateToken = /-(\d{8})(?=-|$)/.exec(modelSlug)?.[1];
  const date = dateToken ? `${dateToken.slice(0, 4)}-${dateToken.slice(4, 6)}-${dateToken.slice(6)}` : null;
  const slug = modelSlug
    .replace(/@(?:default|\d{8})$/, '')
    .replace(/:(?:batch|free|tee|\d+)$/, '')
    .replace(/-v(\d+)$/, (_, version) => (titan ? '-' + version : ''))
    .replace(/-(?:maas|batch|latest)$/, '')
    .replace(/-\d{8}(?=-|$)/g, '');

  const family = findProvider(slug, false);
  const brand = family?.brand ?? route?.brand ?? '';
  let name = family?.prefix === slug ? family.brand : '';
  let version = null;
  let effort = null;

  if (family?.prefix !== slug) {
    const suffix = family && family.prefix !== slug ? slug.slice(family.prefix.length).replace(/^-/, '') : slug;
    const parts = suffix.split('-');
    if (parts.at(-1) === FAST) parts.pop();
    if (parts.at(-1) === THINKING) {
      parts.pop();
      effort = takeEffort(parts);
    } else {
      effort = takeEffort(parts);
      if (parts.at(-1) === THINKING) parts.pop();
    }

    if (parts.some((part) => part === '')) return undefined;

    // `5-5` in an id is version 5.5. A dotted token stays as written. `v41` is version 4.1.
    const dotted = /^v(\d+\.\d+)$/.exec(parts[0]);
    const smashed = /^v(\d)(\d+)$/.exec(parts[0]);
    if (dotted) {
      name = title(parts.slice(1)) || brand;
      version = dotted[1];
    } else if (smashed) {
      name = title(parts.slice(1));
      version = `${smashed[1]}.${smashed[2]}`;
    } else if (parts.length >= 2 && isInt(parts[0]) && isInt(parts[1])) {
      name = title(parts.slice(2)) || brand;
      version = parts[0] + '.' + parts[1];
    } else if (isVersion(parts[0])) {
      name = title(parts.slice(1)) || brand;
      version = parts[0];
    } else if (parts.length >= 2 && isInt(parts.at(-2)) && isInt(parts.at(-1))) {
      name = title(parts.slice(0, -2));
      version = `${parts.at(-2)}.${parts.at(-1)}`;
    } else if (isVersion(parts.at(-1))) {
      name = title(parts.slice(0, -1));
      version = parts.at(-1);
    } else {
      name = title(parts) || brand;
    }
  }

  const provider = route?.provider ?? family?.provider;
  if (!name || !provider) return undefined;

  const weightKey = [provider, name, version].filter((part) => part !== null).join('/');
  return { id, name, version, effort, provider, ...(date ? { date } : {}), ...(weights[weightKey] ? { weights: weights[weightKey] } : {}) };
}

/**
 * The provider whose prefix matches `value`. A longer prefix wins, so `cursor-grok` matches before `grok`.
 * @param {string} value Owner segment or model slug, already lowercased.
 * @param {boolean} exact Match the whole value. Otherwise also match a `prefix-` start.
 * @returns {{ provider: string, brand: string, prefix: string } | undefined} The winning provider, or undefined when no prefix matches.
 */
function findProvider(value, exact) {
  let found;
  for (const entry of PROVIDERS) {
    for (const prefix of entry.prefixes) {
      const gluedVersion = (prefix === 'o' && /^o\d/.test(value)) || (prefix === 'qwen' && /^qwen\d/.test(value));
      const matched = exact ? value === prefix : value === prefix || value.startsWith(`${prefix}-`) || gluedVersion;
      if (!matched) continue;
      if (found && found.prefix.length >= prefix.length) continue;
      found = { provider: entry.provider, brand: entry.brand, prefix };
    }
  }
  return found;
}

/**
 * Remove a trailing effort token from the id parts.
 * `extra-high` is two tokens. Any other effort is one token from `EFFORTS`.
 * @param {string[]} parts Id segments. The effort tokens are removed when one is found.
 * @returns {string | null} The effort that was removed, or null when the tail is not an effort.
 */
function takeEffort(parts) {
  if (parts.at(-2) === EXTRA && parts.at(-1) === 'high') {
    parts.pop();
    parts.pop();
    return EXTRA_HIGH;
  }

  const last = parts.at(-1);
  if (last && EFFORTS.includes(last)) {
    parts.pop();
    return last;
  }

  return null;
}

/**
 * Join id segments into a display name. Size tokens such as `k2.7` stay uppercase.
 * @param {string[]} parts Id segments that belong to the name.
 * @returns {string} The segments joined with spaces, each word capitalized.
 */
function title(parts) {
  return parts.map((part) => /^(?:[ak]\d[\d.]*[bm]?|\d+[bm])$/i.test(part)
    ? part.toUpperCase()
    : part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

/**
 * A version token is an integer or a dotted pair, such as `5` or `5.5`.
 * @param {string} token One id segment.
 * @returns {boolean} Whether `token` is a version.
 */
function isVersion(token) {
  return /^\d+(?:\.\d+)?$/.test(token);
}

/**
 * An integer token. Two of these in a row are a split version, so `5-5` is `5.5`.
 * @param {string} token One id segment.
 * @returns {boolean} Whether `token` is only digits.
 */
function isInt(token) {
  return /^\d+$/.test(token);
}
