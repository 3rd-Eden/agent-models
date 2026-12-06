import replaces from 'replaces';

const fields = /\{model(\W+)([^}]+?)\}/g;

/**
 * Format parsed model fields with `{model:key}` placeholders.
 * @param {{ id: string, name: string, version: string | null, effort: string | null, provider: string, date?: string, weights?: { access: 'open-weight' | 'closed-weight', license: string, source: string } }} parsed
 * @param {string} template
 * @returns {string}
 */
export function format(parsed, template) {
  const values = { date: '', ...Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, value ?? ''])) };
  return replaces(template, fields, values);
}
