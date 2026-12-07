import { spawnSync } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

const adapters = new Map([
  ['codex', { command: 'codex', args: ['debug', 'models'], ids: text => JSON.parse(text).models.map(model => model.slug) }],
  ['claude', { command: 'claude' }],
  ['gemini', { command: 'gemini' }],
  ['grok-build', { command: 'grok', args: ['models'], ids: text => [...text.matchAll(/^\s*[-*] (\S+)/gm)].map(match => match[1]) }],
  ['cursor', { command: 'cursor-agent', args: ['--list-models'], ids: text => [...text.matchAll(/^(\S+) - /gm)].map(match => match[1]) }],
  ['copilot', { command: 'copilot' }],
  ['opencode', { command: 'opencode', args: ['models'], ids: text => text.split(/\r?\n/).filter(id => /^\S+\/\S+$/.test(id)) }],
]);

function executable(command) {
  const suffixes = process.platform === 'win32' ? ['.exe', '.com'] : [''];
  for (const dir of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    for (const suffix of suffixes) {
      const path = join(dir, command + suffix);
      try {
        accessSync(path, constants.X_OK);
        if (statSync(path).isFile()) return path;
      } catch {
        // Continue the PATH search.
      }
    }
  }
}

/** Find local reviewer routes, or read the catalog for one route. Neither operation starts a model turn. */
export function discover(route) {
  if (route === undefined) {
    const routes = [];
    for (const [name, { command, args }] of adapters) {
      if (executable(command)) routes.push({ route: name, command, catalog: args ? 'cli' : 'session' });
    }
    return { routes };
  }
  const adapter = adapters.get(route);
  if (!adapter) throw new Error('Unknown discovery route: ' + route);
  const path = executable(adapter.command);
  if (!path) throw new Error('Reviewer executable missing: ' + adapter.command);
  if (!adapter.args) return { route, catalog: 'session', candidates: [] };

  const result = spawnSync(path, adapter.args, {
    encoding: 'utf8', timeout: 15_000, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error || result.status !== 0) {
    throw new Error(route + ' catalog failed: ' + (result.error?.code ?? result.signal ?? 'exit ' + result.status));
  }
  const ids = adapter.ids(stripVTControlCharacters(result.stdout));
  const candidates = [...new Set(ids)].filter(id => typeof id === 'string' && id && !['default', 'auto'].includes(id))
    .map(id => ({ id, route, access: 'listed' }));
  return { route, catalog: 'cli', candidates };
}
