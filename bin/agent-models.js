#!/usr/bin/env node

import { readFileSync } from 'node:fs';

import { Command, InvalidArgumentError } from 'commander';

import { adversarial } from '../src/adversarial/index.js';
import { discover } from '../src/discover/index.js';
import { reviewer } from '../src/reviewer/index.js';
import { format } from '../src/format/index.js';
import { parse } from '../src/parse/index.js';
import { cost, isCustomRateCard, lookupRate, rateCard } from '../src/rates/index.js';
import { escalate, pick, select } from '../src/select/index.js';
import { bandOf, effortRank, tier, tierRank } from '../src/tier/index.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const recordedModel = 'grok-4.7[context=256k,reasoning_effort=high,fast=true]';
const recordedCard = {
  source: 'https://cursor.com/docs/models/grok-4-7',
  date: '2026-12-07',
  currency: 'USD',
  models: { [recordedModel]: { input: 4, output: 12, cached: 1 } },
};

/**
 * Schema for one command field.
 * @typedef {object} ArgField
 * @property {'string' | 'string[]' | 'boolean' | 'number' | 'json'} type Value `--json` and stdin must supply.
 * @property {boolean} [required] When true, a missing field is a usage error.
 * @property {string} description Text shown in `schema` and `--help`.
 */

/**
 * One CLI command bound to an export. `--json`, stdin, and flags all fill `args`.
 * @typedef {object} CommandSpec
 * @property {string} name Subcommand name.
 * @property {string} description Text shown in `schema` and `--help`.
 * @property {Record<string, unknown>} example Working `--json` payload. A usage error repeats it.
 * @property {Record<string, ArgField>} args Fields the command accepts.
 * @property {(args: Record<string, any>) => unknown} run Calls the export and returns its result. `undefined` is printed as `null`.
 */

/**
 * Contract printed by `agent-models schema`.
 * @typedef {object} CliSchema
 * @property {string} call How to pass the argument object.
 * @property {string} stdin When stdin is that object.
 * @property {string} flags How the same fields are flags.
 * @property {string} stdout What a successful command writes, and which exit code a mismatch uses.
 * @property {Record<string, { description: string, example: Record<string, unknown>, fields: Record<string, { type: string, required: boolean, description: string }> }>} commands One entry per export.
 */

/** @type {CommandSpec[]} */
const commands = [
  {
    name: 'parse',
    description: 'Split a model id into name, version, effort, and provider.',
    example: { model: 'claude-haiku-5-5-max' },
    args: {
      model: { type: 'string', required: true, description: 'Model id, such as claude-haiku-5-5-max.' },
    },
    run: ({ model }) => parse(model),
  },
  {
    name: 'format',
    description: 'Fill {model:key} placeholders. Pass template, and model or parsed.',
    example: { template: '{model:version} {model:name} - {model:provider}', model: 'gpt-6-luna' },
    args: {
      template: { type: 'string', required: true, description: 'Text with {model:key} placeholders. Keys: id, name, version, effort, provider, date.' },
      model: { type: 'string', description: 'Model id to parse, then format. Pass model or parsed.' },
      parsed: { type: 'json', description: 'Parsed model object, the shape parse prints. Pass model or parsed.' },
    },
    run: ({ template, model, parsed }) => {
      if (parsed) return format(parsed, template);
      const value = parse(model);
      return value ? format(value, template) : undefined;
    },
  },
  {
    name: 'tier',
    description: 'Place a model in a cost band and return the other families from list in that band.',
    example: { model: 'haiku 5.5', list: ['gpt-6-luna-high', 'gemini-3-flash'] },
    args: {
      model: { type: 'string', required: true, description: 'Model id or loose name, such as haiku 5.5.' },
      list: { type: 'string[]', description: 'Candidate model ids. Defaults to [].' },
    },
    run: ({ model, list }) => tier(model, list),
  },
  {
    name: 'band',
    description: 'Return the price band of one model id, or null when it is unpriced.',
    example: { model: 'claude-haiku-5-5-max' },
    args: {
      model: { type: 'string', required: true, description: 'Model id, such as claude-haiku-5-5-max. Route parameters are ignored.' },
    },
    run: ({ model }) => bandOf(model),
  },
  {
    name: 'tier-rank',
    description: 'Return the position of a price band in default, low, mid, high, expensive. Unknown values return -1.',
    example: { tier: 'mid' },
    args: {
      tier: { type: 'string', required: true, description: 'Price band, such as mid.' },
    },
    run: ({ tier: band }) => tierRank(band),
  },
  {
    name: 'effort-rank',
    description: 'Return the rank of a reasoning effort. xhigh and extra-high share a rank. Unknown values return -1.',
    example: { effort: 'high' },
    args: {
      effort: { type: 'string', required: true, description: 'Reasoning effort, such as high.' },
    },
    run: ({ effort }) => effortRank(effort),
  },
  {
    name: 'select',
    description: 'Choose up to count candidates from the lowest populated price band within minTier and maxTier.',
    example: {
      inventory: { candidates: [
        { id: 'claude-opus-5-5-high', route: 'cursor', access: 'listed' },
        { id: 'gpt-6.2-sol', route: 'native', access: 'available' },
      ] },
      minTier: 'high',
    },
    args: {
      inventory: { type: 'json', required: true, description: 'Object with candidates. Each has id, route and access (available, listed, denied). Optional account scopes a denial. Optional model identifies the upstream model.' },
      minTier: { type: 'string', description: 'Lowest band to return. Defaults to default.' },
      maxTier: { type: 'string', description: 'Highest band to return. Defaults to expensive.' },
      effort: { type: 'string', description: 'Reasoning effort to match. Base ids with no effort also match.' },
      exclude: { type: 'json', description: 'Object with author (a model id), providers and families to skip.' },
      count: { type: 'number', description: 'Maximum candidates to return, from distinct providers. Defaults to 1.' },
    },
    run: ({ inventory, minTier, maxTier, effort, exclude, count }) => select(inventory, {
      minTier, maxTier, effort, exclude, count,
    }),
  },
  {
    name: 'pick',
    description: 'Choose up to count candidates from distinct providers, priced or not. Unreadable ids are skipped.',
    example: {
      inventory: { candidates: [
        { id: 'typesafe/jev-1.14', route: 'native', access: 'available' },
        { id: 'openai/gpt-6-luna-decisions', route: 'native', access: 'available' },
        { id: 'google/gemini-decision-1', route: 'native', access: 'available' },
      ] },
      count: 3,
    },
    args: {
      inventory: { type: 'json', required: true, description: 'Object with candidates. Each has id, route and access (available, listed, denied). Optional account scopes a denial. Optional model identifies the upstream model.' },
      effort: { type: 'string', description: 'Reasoning effort to match. Base ids with no effort also match.' },
      exclude: { type: 'json', description: 'Object with author (a model id), providers and families to skip.' },
      count: { type: 'number', description: 'Maximum candidates to return, from distinct providers. Defaults to 1.' },
    },
    run: ({ inventory, effort, exclude, count }) => pick(inventory, { effort, exclude, count }),
  },
  {
    name: 'escalate',
    description: 'Choose the next band above a failed tier or failed candidate. Pass tier or failed, not both.',
    example: {
      inventory: { candidates: [
        { id: 'gpt-6.2-astra', route: 'native', access: 'listed' },
      ] },
      tier: 'mid',
    },
    args: {
      inventory: { type: 'json', required: true, description: 'Object with candidates. Each has id, route and access (available, listed, denied).' },
      tier: { type: 'string', description: 'Price band that failed, such as mid. Pass tier or failed.' },
      failed: { type: 'json', description: 'Failed candidate object with id and optional model. Pass tier or failed.' },
      maxTier: { type: 'string', description: 'Highest band to return. Defaults to expensive.' },
      effort: { type: 'string', description: 'Reasoning effort to match. Base ids with no effort also match.' },
      exclude: { type: 'json', description: 'Object with author (a model id), providers and families to skip.' },
      count: { type: 'number', description: 'Maximum candidates to return, from distinct providers. Defaults to 1.' },
    },
    run: ({ inventory, tier: band, failed, maxTier, effort, exclude, count }) => {
      if ((band === undefined) === (failed === undefined)) throw new TypeError('escalate needs exactly one of tier or failed');
      return escalate(inventory, band ?? failed, { maxTier, effort, exclude, count });
    },
  },
  {
    name: 'discover',
    description: 'Find reviewer CLIs and the configured OpenAI gateway. Supply a route to read its model catalog.',
    example: {},
    args: {
      route: { type: 'string', description: 'Route from discover. Use openai-gateway for OPENAI_BASE_URL.' },
      aliases: { type: 'json', description: 'For openai-gateway, map exact deployment IDs to upstream model IDs.' },
    },
    run: ({ route, aliases }) => discover(route, { aliases }),
  },
  {
    name: 'reviewer',
    description: 'Choose an independent reviewer from a discovered inventory.',
    example: { model: 'gpt-6.2-astra', inventory: { candidates: [{ id: 'grok-4.7', route: 'grok-build', access: 'available' }] } },
    args: {
      model: { type: 'string', required: true, description: 'Source model ID or name.' },
      inventory: { type: 'json', required: true, description: 'Object with candidates. Each has id, route and access (available, listed, denied). Optional account scopes a denial. Optional model identifies the upstream model.' },
      strict: { type: 'boolean', description: 'Require the same price tier.' },
    },
    run: ({ model, inventory, strict }) => reviewer(model, inventory, { strict }),
  },
  {
    name: 'adversarial',
    description: 'Pick a same-band rival from another provider in list.',
    example: { model: 'gpt-6.2-sol-high', list: ['claude-sonnet-5-5-high', 'gemini-4-neon-low'], judge: true },
    args: {
      model: { type: 'string', required: true, description: 'Model to review. An id or a loose name.' },
      list: { type: 'string[]', description: 'Candidate model ids. Defaults to [].' },
      judge: { type: 'boolean', description: 'When true, also return a third provider as judge.' },
    },
    run: ({ model, list, judge }) => adversarial(model, list, judge === true ? { judge: true } : undefined),
  },
  {
    name: 'lookup-rate',
    description: 'Look up rates for an exact model id.',
    example: { model: 'xai/grok-4.7' },
    args: {
      model: { type: 'string', required: true, description: 'Exact model id from the card, such as xai/grok-4.7.' },
      card: { type: 'json', description: 'Custom rate card. Omit for the bundled card. Needs source, date, currency, and models.' },
    },
    run: ({ model, card }) => lookupRate(model, card),
  },
  {
    name: 'cost',
    description: 'Estimate token cost. Pass a count for every bucket the card prices, using 0 when unused.',
    example: { model: 'xai/grok-4.7', input: 100000, output: 50000, cached: 0 },
    args: {
      model: { type: 'string', required: true, description: 'Exact model id from the card, such as xai/grok-4.7.' },
      input: { type: 'number', description: 'Uncached input tokens. Use 0 when that bucket had no usage.' },
      output: { type: 'number', description: 'Generated output tokens. Use 0 when that bucket had no usage.' },
      cached: { type: 'number', description: 'Cache-read tokens. Use 0 when that bucket had no usage.' },
      card: { type: 'json', description: 'Custom rate card. Omit for the bundled card.' },
    },
    run: ({ model, input, output, cached, card }) => {
      const tokens = {};
      if (input !== undefined) tokens.input = input;
      if (output !== undefined) tokens.output = output;
      if (cached !== undefined) tokens.cached = cached;
      return cost(tokens, card ?? rateCard, model);
    },
  },
  {
    name: 'rate-card',
    description: 'Print the bundled standard rate card. rows[].ids are the exact ids lookup-rate and cost accept.',
    example: {},
    args: {},
    run: () => rateCard,
  },
  {
    name: 'is-custom-rate-card',
    description: 'Check that card is a custom rate card.',
    example: { card: recordedCard },
    args: {
      card: { type: 'json', required: true, description: 'Rate card JSON. Requires source, date, currency, and models.' },
    },
    run: ({ card }) => isCustomRateCard(card),
  },
];

const program = new Command();

program
  .name('agent-models')
  .description('Discover model catalogs, select reviewers, parse IDs, and look up rates. Run "agent-models schema" for the JSON fields and a working example of each command.')
  .version(pkg.version)
  .configureOutput({
    writeOut: (str) => process.stderr.write(str),
  });

for (const spec of commands) {
  const command = program.command(spec.name).description(spec.description);
  command.option('--json <object>', 'Arguments as one JSON object. Fields are listed by "agent-models schema".');
  for (const [key, field] of Object.entries(spec.args)) {
    if (field.type === 'boolean') command.option(`--${key}`, field.description);
    else if (field.type === 'string[]') command.option(`--${key} <value>`, field.description, (value, previous) => previous.concat(value), []);
    else if (field.type === 'number') command.option(`--${key} <count>`, field.description, parseCount);
    else if (field.type === 'json') command.option(`--${key} <json>`, `${field.description} Inline JSON, or @path to a JSON file.`);
    else command.option(`--${key} <value>`, field.description);
  }
  /**
   * Run this command's export and print the result.
   * @param {Record<string, unknown>} options Flags parsed by commander.
   * @returns {Promise<void>}
   */
  command.action(async function action(options) {
    emit(await spec.run(await resolveArgs(spec, options, this)));
  });
}

program
  .command('schema')
  .description('Print the JSON fields and a working example for every command.')
  .action(() => {
    emit(schema());
  });

/**
 * Write one JSON value and a newline to stdout. `undefined` is written as `null`.
 * @param {unknown} value Function result.
 * @returns {void}
 */
function emit(value) {
  process.stdout.write(`${value === undefined ? 'null' : JSON.stringify(value)}\n`);
}

/**
 * Build the JSON contract for every command.
 * @returns {CliSchema} Fields, descriptions, and a working example per command.
 */
function schema() {
  return {
    call: 'agent-models <command> --json <object>',
    stdin: 'The same object, when you pass no flags.',
    flags: 'The same fields. Repeat a string[] flag once per value. A json flag is an object or @path.',
    stdout: 'One JSON value and a newline. undefined is null. Exit 0. A schema mismatch exits non-zero and names the field.',
    commands: Object.fromEntries(commands.map((spec) => [spec.name, {
      description: spec.description,
      example: spec.example,
      fields: Object.fromEntries(Object.entries(spec.args).map(([key, field]) => [key, {
        type: field.type,
        required: field.required === true,
        description: field.description,
      }])),
    }])),
  };
}

/**
 * Parse a flag count. Underscores and commas are rejected.
 * @param {string} value Token text from the command line.
 * @returns {number} A nonnegative finite number.
 * @throws {InvalidArgumentError} When the text is not a nonnegative number.
 */
function parseCount(value) {
  if (!/^(?:\d+|\d*\.\d+)$/.test(value)) throw new InvalidArgumentError('expected a nonnegative number');
  return Number(value);
}

/**
 * Parse a JSON string, or exit with a usage error.
 * @param {string} text JSON text.
 * @param {string} label Flag or stream name included in the error.
 * @returns {unknown} The parsed value.
 */
function readJson(text, label) {
  try {
    return JSON.parse(text);
  } catch {
    program.error(`error: ${label} is not JSON`);
  }
}

/**
 * Parse inline JSON, or a `@path` to a JSON file.
 * @param {string} value Inline JSON, or `@` plus a file path.
 * @param {string} label Flag name included in the error.
 * @returns {unknown} The parsed value.
 */
function readJsonValue(value, label) {
  if (value.startsWith('@')) {
    const path = value.slice(1);
    try {
      return readJson(readFileSync(path, 'utf8'), label);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error) program.error(`error: could not read ${label}: ${path}`);
      throw error;
    }
  }
  return readJson(value, label);
}

/**
 * Read stdin until it closes.
 * @returns {Promise<string>} The stream decoded as UTF-8.
 */
function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on('data', (chunk) => chunks.push(chunk));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', reject);
  });
}

/**
 * Read stdin when it is a pipe. A terminal is left unread.
 * @returns {Promise<string | null>} The trimmed text, or null when stdin is a terminal or empty.
 */
async function readStdinIfPiped() {
  if (process.stdin.isTTY) return null;
  const text = (await readStdin()).trim();
  return text || null;
}

/**
 * Exit with a usage error that names the command and repeats its example payload.
 * @param {CommandSpec} spec Command that rejected the payload.
 * @param {string} message What is wrong with the payload, without the `error:` prefix.
 * @returns {never}
 */
function fail(spec, message) {
  program.error(`error: ${spec.name} ${message}. Example: ${JSON.stringify(spec.example)}`);
}

/**
 * Build the command's argument object from `--json`, stdin, or flags.
 * `--json` and flags together are a usage error. Stdin is read only when no flag was set.
 * `format` must receive `model` or `parsed`, and not both.
 * @param {CommandSpec} spec Command being run.
 * @param {Record<string, unknown>} options Flags parsed by commander. `json` is the `--json` string.
 * @param {Command} command Commander command, used to tell set flags from defaults.
 * @returns {Promise<Record<string, unknown>>} Arguments passed to `spec.run`.
 */
async function resolveArgs(spec, options, command) {
  const explicit = Object.keys(spec.args).filter((key) => command.getOptionValueSource(key) === 'cli');
  if (options.json !== undefined && explicit.length) fail(spec, 'takes --json or flags, not both');

  /** @type {unknown} */
  let input;
  if (options.json !== undefined) input = readJson(options.json, '--json');
  else if (explicit.length === 0) {
    const piped = await readStdinIfPiped();
    input = piped === null ? fromFlags(spec, options) : readJson(piped, 'stdin');
  } else input = fromFlags(spec, options);

  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(spec, 'expects a JSON object');
  const args = validate(spec, input);
  if (spec.name === 'format') {
    const hasModel = args.model !== undefined;
    const hasParsed = args.parsed !== undefined;
    if (hasModel && hasParsed) fail(spec, 'accepts model or parsed');
    if (!hasModel && !hasParsed) fail(spec, 'requires model or parsed');
  }
  return args;
}

/**
 * Copy the flags the user set into an argument object. JSON fields are parsed.
 * @param {CommandSpec} spec Command being run.
 * @param {Record<string, unknown>} options Flags parsed by commander.
 * @returns {Record<string, unknown>} Set fields only. An omitted flag, or an empty repeatable flag, is absent.
 */
function fromFlags(spec, options) {
  /** @type {Record<string, unknown>} */
  const input = {};
  for (const [key, field] of Object.entries(spec.args)) {
    const value = options[key];
    if (value === undefined) continue;
    if (field.type === 'string[]' && value.length === 0) continue;
    input[key] = field.type === 'json' ? readJsonValue(value, `--${key}`) : value;
  }
  return input;
}

/**
 * Check that `input` has the command's fields and types.
 * @param {CommandSpec} spec Command being run.
 * @param {Record<string, unknown>} input Object from `--json`, stdin, or flags.
 * @returns {Record<string, unknown>} A copy of the valid fields. A missing `string[]` becomes `[]`.
 */
function validate(spec, input) {
  /** @type {Record<string, unknown>} */
  const args = {};
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(spec.args, key)) {
      const fields = Object.keys(spec.args);
      fail(spec, `has no field "${key}". Fields: ${fields.length ? fields.join(', ') : 'none'}`);
    }
  }
  for (const [key, field] of Object.entries(spec.args)) {
    if (!Object.hasOwn(input, key) || input[key] === undefined) {
      if (field.required) fail(spec, `requires "${key}" (${field.type})`);
      if (field.type === 'string[]') args[key] = [];
      continue;
    }
    args[key] = check(spec, key, field, input[key]);
  }
  return args;
}

/**
 * Check one field against its schema type.
 * @param {CommandSpec} spec Command being run. Its example is included when the check fails.
 * @param {string} key Field name.
 * @param {ArgField} field Schema for the field.
 * @param {unknown} value Value supplied for the field.
 * @returns {unknown} `value` when it matches `field.type`.
 */
function check(spec, key, field, value) {
  if (field.type === 'string') {
    if (typeof value !== 'string') fail(spec, `field "${key}" must be a string`);
    return value;
  }
  if (field.type === 'string[]') {
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) fail(spec, `field "${key}" must be an array of strings`);
    return value;
  }
  if (field.type === 'boolean') {
    if (typeof value !== 'boolean') fail(spec, `field "${key}" must be a boolean`);
    return value;
  }
  if (field.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) fail(spec, `field "${key}" must be a nonnegative number`);
    return value;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(spec, `field "${key}" must be a JSON object`);
  return value;
}

try {
  await program.parseAsync(process.argv);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
  process.exit(1);
}
