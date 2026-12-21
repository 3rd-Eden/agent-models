/**
 * Region prefixes stripped from a Bedrock model id before it is parsed.
 * @type {readonly string[]}
 */
export const GEOS = Object.freeze(['global', 'us-gov', 'us', 'eu', 'au', 'jp', 'apac', 'in', 'ca']);

/**
 * One row per provider and brand. `prefixes` are the id segments that select it,
 * whether that segment is a gateway owner (`anthropic`) or a model family (`claude`).
 * A longer prefix wins.
 * @type {readonly { provider: string, brand: string, prefixes: readonly string[] }[]}
 */
export const PROVIDERS = Object.freeze([
  Object.freeze({ provider: 'Anthropic', brand: 'Claude', prefixes: Object.freeze(['anthropic', 'claude']) }),
  Object.freeze({ provider: 'Anthropic', brand: 'Sonnet', prefixes: Object.freeze(['claude-sonnet', 'cursor-sonnet']) }),
  Object.freeze({ provider: 'OpenAI', brand: 'GPT', prefixes: Object.freeze(['openai', 'gpt']) }),
  Object.freeze({ provider: 'OpenAI', brand: 'O', prefixes: Object.freeze(['o']) }),
  Object.freeze({ provider: 'OpenAI', brand: 'Omni Moderation', prefixes: Object.freeze(['omni-moderation']) }),
  Object.freeze({ provider: 'OpenAI', brand: 'Text Embedding', prefixes: Object.freeze(['text-embedding']) }),
  Object.freeze({ provider: 'Google', brand: 'Gemini', prefixes: Object.freeze(['google', 'gemini']) }),
  Object.freeze({ provider: 'Amazon', brand: 'Amazon', prefixes: Object.freeze(['amazon']) }),
  Object.freeze({ provider: 'Amazon', brand: 'Ergo', prefixes: Object.freeze(['ergo']) }),
  Object.freeze({ provider: 'Amazon', brand: 'Titan', prefixes: Object.freeze(['titan']) }),
  Object.freeze({ provider: 'Cursor', brand: 'Grok', prefixes: Object.freeze(['cursor-grok', 'grok']) }),
  Object.freeze({ provider: 'Cursor', brand: 'Composer', prefixes: Object.freeze(['composer']) }),
  Object.freeze({ provider: 'SpaceXAI', brand: 'Grok', prefixes: Object.freeze(['xai', 'x-ai', 'spacexai']) }),
  Object.freeze({ provider: 'Meta', brand: 'Muse', prefixes: Object.freeze(['muse']) }),
  Object.freeze({ provider: 'Meta', brand: 'Llama', prefixes: Object.freeze(['meta', 'meta-llama']) }),
  Object.freeze({ provider: 'Moonshot', brand: 'Kimi', prefixes: Object.freeze(['moonshot', 'moonshotai', 'kimi']) }),
  Object.freeze({ provider: 'Z.ai', brand: 'GLM', prefixes: Object.freeze(['zai', 'z-ai', 'zai-org', 'glm']) }),
  Object.freeze({ provider: 'DeepSeek', brand: 'DeepSeek', prefixes: Object.freeze(['deepseek', 'deepseek-ai']) }),
  Object.freeze({ provider: 'Mistral', brand: 'Codestral', prefixes: Object.freeze(['codestral']) }),
  Object.freeze({ provider: 'Mistral', brand: 'Mistral', prefixes: Object.freeze(['mistral', 'mistralai']) }),
  Object.freeze({ provider: 'Alibaba', brand: 'Qwen', prefixes: Object.freeze(['alibaba', 'qwen']) }),
  Object.freeze({ provider: 'Cohere', brand: 'Cohere', prefixes: Object.freeze(['cohere']) }),
  Object.freeze({ provider: 'NVIDIA', brand: 'Nemotron', prefixes: Object.freeze(['nvidia']) }),
  Object.freeze({ provider: 'Microsoft', brand: 'Microsoft', prefixes: Object.freeze(['microsoft']) }),
  Object.freeze({ provider: 'MiniMax', brand: 'MiniMax', prefixes: Object.freeze(['minimax']) }),
  Object.freeze({ provider: 'Perplexity', brand: 'Perplexity', prefixes: Object.freeze(['perplexity']) }),
  Object.freeze({ provider: 'ByteDance', brand: 'ByteDance', prefixes: Object.freeze(['bytedance', 'bytedance-seed']) }),
  Object.freeze({ provider: 'Writer', brand: 'Writer', prefixes: Object.freeze(['writer']) }),
  Object.freeze({ provider: 'TypeSafe', brand: 'Jev', prefixes: Object.freeze(['typesafe', 'jev']) }),
  Object.freeze({ provider: 'Cloudflare', brand: 'Clef', prefixes: Object.freeze(['cloudflare', 'clef']) }),
  Object.freeze({ provider: 'Parallel', brand: 'Parallel', prefixes: Object.freeze(['parallel']) }),
  Object.freeze({ provider: 'Span', brand: 'Span', prefixes: Object.freeze(['span']) }),
]);

/**
 * Single-token effort values recognized at the end of a model id.
 * `extra-high` is two tokens and is not in this list.
 * @type {readonly string[]}
 */
export const EFFORTS = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);

/**
 * Id token that is skipped. It does not change the name, version, effort, or provider.
 * @type {string}
 */
export const FAST = 'fast';

/**
 * Id token that is skipped. It does not change the name, version, effort, or provider.
 * @type {string}
 */
export const THINKING = 'thinking';

/**
 * First token of the two-token effort `extra-high`.
 * @type {string}
 */
export const EXTRA = 'extra';

/**
 * Effort stored when an id ends in the tokens `extra` and `high`.
 * @type {string}
 */
export const EXTRA_HIGH = 'extra-high';

/**
 * Verified weight metadata keyed by `provider/name` or `provider/name/version`.
 * A missing key means the weights are unknown, not closed.
 * @type {Readonly<Record<string, { access: 'open-weight' | 'closed-weight', license: string, source: string }>>}
 */
export const weights = Object.freeze({
  'Amazon/Ergo/1.0': Object.freeze({ access: 'open-weight', license: 'Amazon Ergo Open-Weights License', source: 'https://www.aboutamazon.com/amazon-ergo' }),
  'Amazon/Nova 2 Lite': Object.freeze({ access: 'closed-weight', license: 'Proprietary', source: 'https://docs.aws.amazon.com/ai/responsible-ai/nova-2-lite/overview.html' }),
  'Alibaba/235B A22B 2507/3': Object.freeze({ access: 'open-weight', license: 'Apache-2.0', source: 'https://huggingface.co/Qwen/Qwen3-235B-A22B-Instruct-2507' }),
  'DeepSeek/DeepSeek/3.2': Object.freeze({ access: 'open-weight', license: 'MIT', source: 'https://huggingface.co/deepseek-ai/DeepSeek-V3.2' }),
  'OpenAI/Oss 120B': Object.freeze({ access: 'open-weight', license: 'Apache-2.0', source: 'https://openai.com/index/gpt-oss-model-card/' }),
  'OpenAI/Oss 20B': Object.freeze({ access: 'open-weight', license: 'Apache-2.0', source: 'https://openai.com/index/gpt-oss-model-card/' }),
});
