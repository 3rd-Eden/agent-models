import { weights } from '../constants.js';

export { weights };

/**
 * Look up known weight data by parsed provider, name, and version.
 * @param {{ provider: string, name: string, version: string | null }} parsed
 * @returns {{ access: 'open-weight' | 'closed-weight', license: string, source: string } | undefined}
 */
export function getWeights(parsed) {
  const key = [parsed.provider, parsed.name, parsed.version].filter((part) => part !== null).join('/');
  return weights[key];
}
