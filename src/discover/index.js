import { spawnSync } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import { gatewayBaseURL, gatewayCatalog } from './gateway.js';

/** @typedef {import('./gateway.js').GatewayOptions} GatewayOptions */
/** @typedef {'codex' | 'claude' | 'gemini' | 'grok-build' | 'cursor' | 'copilot' | 'opencode'} CliRoute */

/**
 * @typedef {object} InstalledRoute
 * @property {CliRoute} route Adapter name accepted by `discover(route)`.
 * @property {string} command Executable found on PATH.
 * @property {'cli' | 'session'} catalog Where to read model IDs. A session catalog requires the host's model picker.
 */

/**
 * @typedef {{ routes: Array<InstalledRoute | { route: 'openai-gateway', catalog: 'api' }> }} RouteInventory
 * Installed CLIs and the configured HTTP gateway. Listing these routes makes no model or catalog request.
 */

/**
 * @typedef {object} RouteCatalog
 * @property {string} route Adapter that supplied the catalog.
 * @property {'cli' | 'session' | 'api'} catalog Source of the model IDs.
 * @property {{ id: string, route: string, access: 'listed', model?: string }[]} candidates Advertised launch IDs.
 *   A mapped gateway deployment also carries its upstream model ID for pairing.
 *   A session catalog returns an empty array. Account access still needs confirmation for each listed ID.
 */

/**
 * A CLI catalog supplies both the list command arguments and a parser for its output.
 * A session catalog only needs the executable name.
 * @typedef {{ command: string, args: string[], ids: (stdout: string) => string[] }
 *   | { command: string, args?: undefined, ids?: undefined }} CatalogAdapter
 */

const adapters = new Map(/** @type {Array<[CliRoute, CatalogAdapter]>} */ ([
  ['codex', { command: 'codex', args: ['debug', 'models'], ids: text => JSON.parse(text).models.map(model => model.slug) }],
  ['claude', { command: 'claude' }],
  ['gemini', { command: 'gemini' }],
  ['grok-build', { command: 'grok', args: ['models'], ids: text => [...text.matchAll(/^\s*[-*] (\S+)/gm)].map(match => match[1]) }],
  ['cursor', { command: 'cursor-agent', args: ['--list-models'], ids: text => [...text.matchAll(/^(\S+) - /gm)].map(match => match[1]) }],
  ['copilot', { command: 'copilot' }],
  ['opencode', { command: 'opencode', args: ['models'], ids: text => text.split(/\r?\n/).filter(id => /^\S+\/\S+$/.test(id)) }],
]));

/**
 * Find the first executable file with this name on PATH.
 * @param {string} command CLI name without a directory.
 * @returns {string | undefined} Path to the executable, or `undefined` when the search finds none.
 */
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

/**
 * @template {string | undefined} Route
 * @typedef {Route extends undefined ? RouteInventory : Route extends CliRoute ? RouteCatalog :
 *   Route extends 'openai-gateway' ? Promise<RouteCatalog> : RouteCatalog | Promise<RouteCatalog>} DiscoveryResult
 */

/**
 * Find installed reviewer CLIs and the configured gateway without reading their catalogs.
 * @overload
 * @param {undefined} [route] Omit to list routes.
 * @param {GatewayOptions} [options] Client whose base URL takes precedence over OPENAI_BASE_URL.
 * @returns {RouteInventory} Routes and their catalog sources.
 */
/**
 * Read the catalog for a route. CLI catalogs are synchronous. Await the result for a gateway.
 * @template {string | undefined} Route
 * @overload
 * @param {Route} route Name from the route inventory.
 * @param {GatewayOptions} [options] Gateway client and deployment-to-upstream mappings.
 * @returns {DiscoveryResult<Route>} Listed candidates for the route, or the inventory if the route is undefined.
 */
/**
 * @param {string} [route] Installed CLI or configured gateway.
 * @param {GatewayOptions} [options] Gateway client and deployment-to-upstream mappings.
 * @returns {RouteInventory | RouteCatalog | Promise<RouteCatalog>} Only gateway catalog reads are asynchronous.
 * @throws {Error} If the route is unknown or its catalog cannot be read. Gateway failures reject the promise.
 */
export function discover(route, options = {}) {
  if (route === undefined) {
    /** @type {RouteInventory['routes']} */
    const routes = [];
    for (const [name, { command, args }] of adapters) {
      if (executable(command)) routes.push({ route: name, command, catalog: args ? 'cli' : 'session' });
    }
    if (gatewayBaseURL(options.client)) routes.push({ route: 'openai-gateway', catalog: 'api' });
    return { routes };
  }
  if (route === 'openai-gateway') return gatewayCatalog(options);
  const adapter = adapters.get(/** @type {CliRoute} */ (route));
  if (!adapter) throw new Error('Unknown discovery route: ' + route);
  const path = executable(adapter.command);
  if (!path) throw new Error('Reviewer executable missing: ' + adapter.command);
  if (!adapter.args) return { route, catalog: 'session', candidates: [] };

  /** @type {import('node:child_process').SpawnSyncReturns<string> & { error?: NodeJS.ErrnoException }} */
  const result = spawnSync(path, adapter.args, {
    encoding: 'utf8', timeout: 15_000, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error || result.status !== 0) {
    throw new Error(route + ' catalog failed: ' + (result.error?.code ?? result.signal ?? 'exit ' + result.status));
  }
  const ids = adapter.ids(stripVTControlCharacters(result.stdout));
  /** @type {RouteCatalog['candidates']} */
  const candidates = [...new Set(ids)].filter(id => typeof id === 'string' && id && !['default', 'auto'].includes(id))
    .map(id => ({ id, route, access: 'listed' }));
  return { route, catalog: 'cli', candidates };
}
