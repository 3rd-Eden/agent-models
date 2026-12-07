#!/usr/bin/env node

import { readFileSync } from 'node:fs';

import { Command, InvalidArgumentError } from 'commander';

import { adversarial } from '../src/adversarial/index.js';
import { format } from '../src/format/index.js';
import { parse } from '../src/parse/index.js';
import { cost, isCustomRateCard, lookupRate, rateCard } from '../src/rates/index.js';
import { tier } from '../src/tier/index.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const program = new Command();

program
  .name('agent-models')
  .description('Parse model ids, format them, find cost-band peers, pair an adversarial reviewer, and estimate token cost.')
  .version(pkg.version)
  .configureOutput({
    writeOut: (str) => process.stderr.write(str),
  });

/**
 * @param {unknown} value
 */
function emit(value) {
  process.stdout.write(`${value === undefined ? 'null' : JSON.stringify(value)}\n`);
}

/**
 * @param {string} text
 * @param {string} label
 */
function readJson(text, label) {
  try {
    return JSON.parse(text);
  } catch {
    program.error(`error: ${label} is not JSON`);
  }
}

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on('data', (chunk) => chunks.push(chunk));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', reject);
  });
}

/**
 * @param {string} path
 */
function readCardFile(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    program.error(`error: could not read card: ${path}`);
  }
}

async function readCard(path) {
  if (path === '-') {
    if (process.stdin.isTTY) program.error('error: pass a rate card on stdin');
    const text = (await readStdin()).trim();
    if (!text) program.error('error: pass a rate card on stdin');
    return readJson(text, 'stdin');
  }
  return readJson(readCardFile(path), path);
}

/**
 * @param {string} value
 */
function parseCount(value) {
  if (!/^(?:\d+|\d*\.\d+)$/.test(value)) throw new InvalidArgumentError('expected a nonnegative number');
  return Number(value);
}

/**
 * @param {{ input?: number, output?: number, cached?: number }} options
 */
function tokenBuckets(options) {
  const tokens = {};
  for (const field of ['input', 'output', 'cached']) {
    if (options[field] !== undefined) tokens[field] = options[field];
  }
  return tokens;
}

program
  .command('parse')
  .description('Split a model id into name, version, effort, and provider.')
  .argument('<modelId>', 'Model id')
  .action((modelId) => {
    emit(parse(modelId));
  });

program
  .command('format')
  .description('Fill {model:key} placeholders from a parsed model.')
  .argument('<template>', 'Template with {model:key} placeholders')
  .option('--model <modelId>', 'Model id to parse, then format')
  .option('--parsed <json>', 'Parsed model as JSON')
  .action(async (template, options) => {
    if (options.model && options.parsed) program.error('error: pass either --model or --parsed');

    /** @type {unknown} */
    let parsed;
    if (options.model) {
      parsed = parse(options.model);
      if (!parsed) {
        emit(undefined);
        return;
      }
    } else if (options.parsed) {
      parsed = readJson(options.parsed, '--parsed');
    } else {
      if (process.stdin.isTTY) program.error('error: pass --model, --parsed, or a parsed model on stdin');
      const text = (await readStdin()).trim();
      if (!text) program.error('error: pass --model, --parsed, or a parsed model on stdin');
      parsed = readJson(text, 'stdin');
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) program.error('error: parsed model must be an object');
    emit(format(parsed, template));
  });

program
  .command('tier')
  .description('Place a model in a cost band and return the other families from the list in that band.')
  .argument('<model>', 'Model id or loose name')
  .argument('[list...]', 'Candidate model ids')
  .action((model, list) => {
    emit(tier(model, list));
  });

program
  .command('adversarial')
  .description('Pick a same-band rival from another provider.')
  .argument('<model>', 'Model id or loose name')
  .argument('[list...]', 'Candidate model ids')
  .option('--judge', 'Add a third provider as a tie-breaker')
  .action((model, list, options) => {
    emit(options.judge ? adversarial(model, list, { judge: true }) : adversarial(model, list));
  });

program
  .command('lookup-rate')
  .description('Look up standard rates for an exact model id.')
  .argument('<model>', 'Exact model id')
  .option('--card <file>', 'Custom rate card JSON file, or - for stdin')
  .action(async (model, options) => {
    emit(lookupRate(model, options.card === undefined ? undefined : await readCard(options.card)));
  });

program
  .command('cost')
  .description('Estimate token cost from a rate card.')
  .argument('<model>', 'Exact model id')
  .option('--input <count>', 'Uncached input tokens', parseCount)
  .option('--output <count>', 'Generated output tokens', parseCount)
  .option('--cached <count>', 'Cache-read tokens', parseCount)
  .option('--card <file>', 'Custom rate card JSON file, or - for stdin')
  .action(async (model, options) => {
    const prices = options.card === undefined ? rateCard : await readCard(options.card);
    emit(cost(tokenBuckets(options), prices, model));
  });

program
  .command('is-custom-rate-card')
  .description('Check that a JSON value is a custom rate card.')
  .requiredOption('--card <file>', 'Rate card JSON file, or - for stdin')
  .action(async (options) => {
    emit(isCustomRateCard(await readCard(options.card)));
  });

program
  .command('rate-card')
  .description('Print the bundled standard rate card.')
  .action(() => {
    emit(rateCard);
  });

try {
  await program.parseAsync(process.argv);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
  process.exit(1);
}
