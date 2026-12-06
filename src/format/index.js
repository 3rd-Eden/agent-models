import replaces from 'replaces';

const fields = /\{model(\W+)([^}]+?)\}/g;

/** Format parsed model fields with {model:key} placeholders. */
export function format(parsed, template) {
  const values = { date: '', ...Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, value ?? ''])) };
  return replaces(template, fields, values);
}
