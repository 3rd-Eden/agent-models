/**
 * @typedef {object} GatewayModel
 * @property {string} id Exact deployment ID accepted in a model request.
 * @property {string} [upstream_model] Model behind the deployment, if the gateway reports it.
 */

/**
 * @typedef {object} GatewayClient
 * @property {string} baseURL API root, including the tenant path and API version.
 * @property {{ list(): PromiseLike<{ data: GatewayModel[] }> }} models Client resource that reads the model catalog.
 */

/**
 * @typedef {object} GatewayOptions
 * @property {GatewayClient} [client] OpenAI-compatible client used for both the endpoint and catalog request.
 * @property {Record<string, string>} [aliases] Exact deployment ID to upstream model ID, for this endpoint only.
 */

/**
 * Resolve the effective custom API root without contacting the endpoint.
 * @param {GatewayClient} [client] Client whose base URL takes precedence over OPENAI_BASE_URL.
 * @returns {URL | undefined} Custom HTTP(S) endpoint, or undefined for the standard OpenAI service or no configuration.
 * @throws {TypeError} If the configured endpoint is not an absolute HTTP(S) URL.
 */
export function gatewayBaseURL(client) {
  const value = client?.baseURL ?? process.env.OPENAI_BASE_URL;
  if (!value) return undefined;
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol)) throw new TypeError('Expected an HTTP(S) gateway base URL');
  if (url.origin !== 'https://api.openai.com') return url;
}

/**
 * Read the OpenAI-compatible models collection under the configured API root.
 * @param {URL} baseURL Gateway root supplied through OPENAI_BASE_URL.
 * @returns {Promise<{ data: GatewayModel[] }>} The gateway's catalog response.
 * @throws {Error} If the request fails or the gateway returns an unsuccessful HTTP status.
 */
async function fetchModels(baseURL) {
  const url = new URL(baseURL);
  url.pathname = url.pathname.replace(/\/+$/, '') + '/models';
  const apiKey = process.env.OPENAI_API_KEY;
  const response = await fetch(url, {
    headers: apiKey ? { authorization: 'Bearer ' + apiKey } : {},
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('Gateway model catalog returned HTTP ' + response.status);
  return response.json();
}

/**
 * List advertised deployment IDs. A local alias mapping takes precedence over the gateway's
 * optional upstream_model field. Keep the deployment ID intact so the caller can send it back.
 * @param {GatewayOptions} options Client and upstream mappings for the active gateway.
 * @returns {Promise<import('./index.js').RouteCatalog>} Listed candidates from this gateway.
 * @throws {Error} If no gateway is configured, the catalog cannot be read, or its data is invalid.
 */
export async function gatewayCatalog({ client, aliases = {} }) {
  const baseURL = gatewayBaseURL(client);
  if (!baseURL) throw new Error('No custom OpenAI gateway configured. Set OPENAI_BASE_URL or supply a client.');
  if (!aliases || typeof aliases !== 'object' || Array.isArray(aliases)
    || Object.values(aliases).some(model => typeof model !== 'string' || !model.trim())) {
    throw new TypeError('aliases must map deployment IDs to nonempty upstream model IDs');
  }

  const page = client ? await client.models.list() : await fetchModels(baseURL);
  if (!Array.isArray(page?.data)) throw new TypeError('Expected a data array in the gateway model catalog');
  const route = 'openai-gateway';
  /** @type {import('./index.js').RouteCatalog['candidates']} */
  const candidates = [];
  const seen = new Set();
  for (const entry of page.data) {
    if (typeof entry?.id !== 'string' || !entry.id.trim()) throw new TypeError('Expected a deployment ID in the gateway model catalog');
    const { id } = entry;
    if (seen.has(id)) continue;
    seen.add(id);
    const upstream = Object.hasOwn(aliases, id) ? aliases[id] : entry.upstream_model;
    candidates.push({ id, route, access: 'listed', ...(typeof upstream === 'string' && upstream.trim() ? { model: upstream } : {}) });
  }
  return { route, catalog: 'api', candidates };
}
