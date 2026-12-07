import replaces from 'replaces';

const fields = /\{model(\W+)([^}]+?)\}/g;

/**
 * A parsed model. Fields match `parse` in `agent-models/parse`.
 * @typedef {import('../parse/index.js').ParsedModel} ParsedModel
 */

/**
 * Format parsed model fields with `{model:key}` placeholders.
 * A null field or a missing date becomes an empty string.
 *
 * @param {ParsedModel} parsed Result of `parse`.
 * @param {string} template Text with `{model:key}` placeholders.
 * @returns {string} The template with each placeholder replaced.
 */
export function format(parsed, template) {
  const values = { date: '', ...Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, value ?? ''])) };
  return replaces(template, fields, values);
}
