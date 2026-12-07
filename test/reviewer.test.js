import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/agent-models.js', import.meta.url));

/**
 * Run the CLI with empty stdin and parse its JSON output. A nonzero exit fails the test.
 * @param {string[]} args Arguments following the CLI path.
 * @param {NodeJS.ProcessEnv} [env=process.env] Environment for the child process, including its search path.
 * @returns {any} JSON value printed by the requested command.
 */
function call(args, env = process.env) {
  const result = spawnSync(process.execPath, [cli, ...args], { env, input: '', encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}
const astra = 'gpt-6.2-astra';
const fable = { id: 'claude-fable-5-2', route: 'cursor', account: 'shared', access: 'listed' };
const grok = { id: 'grok-4.7', route: 'grok-build', account: 'shared', access: 'available' };

/**
 * Run reviewer selection against the Astra source used by these fixtures.
 * @param {object[]} candidates Raw inventory entries to pass through the CLI's validator.
 * @param {boolean} [strict=false] Require a same-tier reviewer.
 * @returns {import('../src/reviewer/index.js').ReviewSelection} CLI selection for this known source tier.
 */
function pick(candidates, strict = false) {
  return call(['reviewer', '--json', JSON.stringify({ model: astra, inventory: { candidates }, strict })]);
}

test('discover the installed route and list models without starting a review', { skip: process.platform === 'win32' }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'reviewer-path-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bin = join(dir, 'grok');
  writeFileSync(bin, '#!/bin/sh\n[ "$1" = models ] || exit 9\nprintf "%s\\n" "Available models:" "  - default" "  - claude-fable-5-2" "  * grok-4.7 (default)"\n');
  chmodSync(bin, 0o755);
  const env = { ...process.env, PATH: dir, OPENAI_BASE_URL: '' };
  assert.deepEqual(call(['discover'], env).routes.map(r => r.route), ['grok-build']);
  assert.deepEqual(call(['discover', '--route', 'grok-build'], env).candidates, [
    { id: fable.id, route: 'grok-build', access: 'listed' },
    { id: grok.id, route: 'grok-build', access: 'listed' },
  ]);
  const claude = join(dir, 'claude');
  writeFileSync(claude, '#!/bin/sh\nexit 9\n');
  chmodSync(claude, 0o755);
  assert.deepEqual(call(['discover', '--route', 'claude'], env), { route: 'claude', catalog: 'session', candidates: [] });
});

test('Astra selects usable Grok over advertised Fable and labels the cross-tier match', () => {
  assert.deepEqual(pick([fable, grok]), { tier: 'expensive', reviewer: grok, reviewerTier: 'low', match: 'cross-tier' });
  assert.equal(pick([fable, grok, { ...fable, route: 'grok-build', access: 'denied' }], true).reviewer, null);
});

test('prefer an available same-tier reviewer and retain its exact launch ID', () => {
  const offered = { ...fable, id: 'claude-fable-5-2[context=300k,effort=high]', access: 'available' };
  assert.deepEqual(pick([grok, offered]), { tier: 'expensive', reviewer: offered, reviewerTier: 'expensive', match: 'same-tier' });
});

test('denial follows an account across routes without excluding another account', () => {
  const denied = { ...fable, id: fable.id + '[effort=high]', route: 'grok-build', access: 'denied' };
  const account2 = { ...fable, account: 'other', access: 'available' };
  assert.equal(pick([denied, { ...fable, access: 'available' }, grok]).reviewer.id, grok.id);
  assert.deepEqual(pick([denied, fable, account2, grok]).reviewer, account2);
  const unlabeled = { id: fable.id, route: denied.route, access: 'available' };
  assert.deepEqual(pick([denied, unlabeled, grok]).reviewer, grok);
  assert.deepEqual(pick([denied, { ...account2, route: denied.route }]).reviewer, { ...account2, route: denied.route });
});

test('never choose the source provider or an unknown band; a listed candidate stays unverified', () => {
  assert.equal(pick([{ ...grok, id: 'gpt-5.6-luna' }, { ...grok, id: 'unknown' }]).reviewer, null);
  assert.equal(pick([fable]).reviewer.access, 'listed');
});

test('prefer a confirmed external peer over a confirmed native model in another band', () => {
  const native = { ...grok, route: 'native' };
  const peer = { ...fable, access: 'available' };
  assert.deepEqual(pick([native, peer]).reviewer, peer);
  const nativePeer = { ...peer, route: 'native' };
  assert.deepEqual(pick([peer, nativePeer]).reviewer, nativePeer);
  assert.equal(pick([grok], true).reviewer, null);
});

test('preserve a gateway launch ID and apply a denial only to its known scope', () => {
  const gateway = { id: 'my-gateway/peer', model: fable.id, route: 'opencode', access: 'available' };
  assert.deepEqual(pick([gateway]).reviewer, gateway);
  const denied = { ...gateway, access: 'denied', route: 'cursor' };
  assert.deepEqual(pick([denied, gateway]).reviewer, gateway);
  assert.equal(pick([{ ...denied, route: gateway.route }, gateway]).reviewer, null);
});

test('reject invalid evidence and report an unpriced source', () => {
  const result = spawnSync(process.execPath, [cli, 'reviewer', '--model', astra, '--inventory',
    JSON.stringify({ candidates: [{ ...grok, access: 'installed' }] })], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /inventory.candidates\[\].access/);
  assert.equal(call(['reviewer', '--model', 'unknown', '--inventory', '{"candidates":[]}']), null);
});

test('read Cursor, Codex and OpenCode catalogs without changing the model IDs', { skip: process.platform === 'win32' }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'reviewer-catalogs-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cases = [
    ['cursor', 'cursor-agent', '--list-models', 'Available models\nauto - Auto\ngrok-4.7[context=256k] - Grok', 'grok-4.7[context=256k]'],
    ['codex', 'codex', 'debug models', '{"models":[{"slug":"gpt-6.2-astra"}]}', astra],
    ['opencode', 'opencode', 'models', 'my-gateway/grok-4.7', 'my-gateway/grok-4.7'],
  ];
  for (const [route, command, args, catalog, id] of cases) {
    const file = join(dir, command);
    writeFileSync(file, '#!/bin/sh\n[ "$*" = "' + args + '" ] || exit 9\nprintf "%s\\n" \'' + catalog + '\'\n');
    chmodSync(file, 0o755);
    assert.deepEqual(call(['discover', '--route', route], { ...process.env, PATH: dir }).candidates,
      [{ id, route, access: 'listed' }]);
  }
});
