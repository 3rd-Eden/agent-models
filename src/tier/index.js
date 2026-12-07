import { parse } from '../parse/index.js';
import { bandFor, resolve } from './resolve.js';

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
