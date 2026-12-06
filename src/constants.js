export const GEOS = Object.freeze(['global', 'us-gov', 'us', 'eu', 'au', 'jp', 'apac', 'in', 'ca']);

/**
 * One row per provider and brand. `prefixes` are the id segments that select it,
 * whether that segment is a gateway owner (`anthropic`) or a model family (`claude`).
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
]);

export const EFFORTS = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);

export const FAST = 'fast';
export const THINKING = 'thinking';
export const EXTRA = 'extra';
export const EXTRA_HIGH = 'extra-high';
