# agent-models

Parse an AI model id into its name, version, effort, provider, and known weight data. Format parsed results with a template. Find other models in the same cost band.

This package is ESM. It exports `agent-models/parse`, `agent-models/format`, and `agent-models/tier`.

## Install

```bash
npm install agent-models
```

```js
import { parse } from 'agent-models/parse';

parse('claude-haiku-5-5-max');
// {
//   id: 'claude-haiku-5-5-max',
//   name: 'Haiku',
//   version: '5.5',
//   effort: 'max',
//   provider: 'Anthropic'
// }
```

## `parse(modelId)`

`modelId` is a string. Matching ignores case. The returned `id` is the trimmed input.

| Field | Value |
| --- | --- |
| `provider` | The company. Claude ids resolve to Anthropic. Ergo ids resolve to Amazon. |
| `name` | The model name, such as `Haiku`, `Ergo`, or `Grok`. |
| `version` | A version string such as `5.5` or `1.0`, or `null` when the id has none. |
| `effort` | `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `extra-high`, `max`, or `null`. |
| `weights` | Weight access, license, and source, when known. Missing means unknown. |

An empty id, an id the parser cannot read, or an unknown provider returns `undefined`.

```js
parse('');
parse('not-a-model');
parse('fish-audio/s1');
parse('auto');
// undefined
```

`auto` is a model name when a known provider owns it:

```js
parse('openai/auto');
// { id: 'openai/auto', name: 'Auto', version: null, effort: null, provider: 'OpenAI' }

parse('anthropic/auto');
// { id: 'anthropic/auto', name: 'Auto', version: null, effort: null, provider: 'Anthropic' }
```

## Ids

The same model can show up under several id shapes. `parse` reads all of these.

| Id | Name | Version | Effort | Provider |
| --- | --- | --- | --- | --- |
| `claude-haiku-5-5-max` | Haiku | 5.5 | max | Anthropic |
| `claude-4.6-sonnet-medium-thinking` | Sonnet | 4.6 | medium | Anthropic |
| `gpt-5.5-extra-high` | GPT | 5.5 | extra-high | OpenAI |
| `grok-4.7-xhigh-fast` | Grok | 4.7 | xhigh | Cursor |
| `composer-2.5` | Composer | 2.5 | `null` | Cursor |
| `kimi-k2.7-code` | K2.7 Code | `null` | `null` | Moonshot |
| `global.amazon.ergo-1.0` | Ergo | 1.0 | `null` | Amazon |
| `us.xai.grok-4.7` | Grok | 4.7 | `null` | SpaceXAI |
| `claude-haiku-5-5@default` | Haiku | 5.5 | `null` | Anthropic |
| `amazon/ergo-1.0` | Ergo | 1.0 | `null` | Amazon |
| `openai/auto` | Auto | `null` | `null` | OpenAI |

A version is a token like `5`, `5.5`, or `4.6`. Two trailing integers are one version, so `5-5` is `5.5` and `4-6` is `4.6`. A leading `v` is a version too: `v3.2` is `3.2`, and `v41` is `4.1`. Digits that are part of the name stay in the name, so `kimi-k3-low` is K3 and `kimi-k2.7-code` is K2.7 Code.

`thinking` and `fast` are skipped. They leave the name, version, effort, and provider unchanged.

These suffixes are deployment pins, and `parse` drops them before reading the model:

- a leading `~` on a gateway owner, as in `~anthropic/claude-sonnet-5`
- `@default` and `@YYYYMMDD`
- `:batch`, `:free`, `:tee`, and a numeric revision such as `:0`
- `-latest`, `-v1` (except Titan model versions), `-maas`, and `-batch`

An 8-digit date is returned as `date` in `YYYY-MM-DD` form. It is removed before the parser reads the model name and version.

A region prefix on a Bedrock id is also dropped. The regions are `global`, `us`, `us-gov`, `eu`, `au`, `jp`, `apac`, `in`, and `ca`.

When the id names an owner, that owner selects the provider. `xai/grok-4.7` and `us.xai.grok-4.7` are SpaceXAI. A bare `grok-4.7-xhigh-fast` is Cursor. The longer prefix wins, so `cursor-grok` is chosen ahead of `grok`.

## Format a parsed model

Import `format` from `agent-models/format`. Use `{model:key}` placeholders for fields in the parsed result. A `null` field or a missing date becomes an empty string.

```js
import { parse } from 'agent-models/parse';
import { format } from 'agent-models/format';

const model = parse('gpt-6-luna');
format(model, '{model:version} {model:name} - {model:provider}');
// '6 Luna - OpenAI'

format(model, 'GPT-{model:version} {model:name} · {model:provider}');
// 'GPT-6 Luna · OpenAI'

format(parse('claude-haiku-4-5-20251001'), 'Claude {model:name} {model:version} ({model:date}) · {model:provider}');
// 'Claude Haiku 4.5 (2025-10-01) · Anthropic'
```

Known weight data is included on the parsed result. It matches provider, name, and version. Missing `weights` means unknown, not closed.

```js
const model = parse('ergo-1.0');
model.weights;
// { access: 'open-weight', license: 'Amazon Ergo Open-Weights License', source: 'https://www.aboutamazon.com/amazon-ergo' }
```

## Find models in the same cost band

Import `tier` from `agent-models/tier`. `tier(model, list)` reads `model` as an id or a loose name such as `haiku 5.5`. It returns the cost band and every entry of `list` in that band.

The band is the standard output price per 1M tokens.

| Band | Output price | Examples |
| --- | --- | --- |
| `default` | under $2 | Luna, Haiku 5.5, Nano, DeepSeek V4.1 Flash |
| `low` | $2 up to $8 | Terra 6.1, Haiku 4.5, Mini, Gemini 3 and 3.8 Flash, Hydrogen, Grok 4.7, GLM 5.2 |
| `mid` | $8 up to $16 | Sol 6.x, Sonnet, Neon, Gemini 3.1 Pro, Terra 5.6, GPT-5.1 through 5.4, Gemini 3.5 Flash, Kimi K3 |
| `high` | $16 up to $32 | Opus 4.5 through 5.5, Carbon, Argon, Sol 5.6, GPT-5.5 |
| `expensive` | $32 and above | Astra, Fable, Opus 4 and 4.1 |

A version stays on the row that matches its price. Haiku 5.5 is `default` and Haiku 4.5 is `low`. Sol 6.2 is `mid` and Sol 5.6 is `high`. No current Gemini model is priced with Luna. Gemini 3 Flash, Gemini 3.8 Flash, and Hydrogen are `low`.

`models` keeps the list order. The queried family is left out, including its other versions. Another family from the same provider stays. An entry that does not parse, or that has no price, is skipped. Effort is ignored, as it is in `parse`.

A name that spans bands needs a version. `sol` and `haiku` return `undefined`. `luna` returns `default`, because both Luna prices are in that band. Composer, Auto, Codex, Grok 4.5 and 4.6, Muse, and Kimi K2.7 Code have no row, so they return `undefined`.

```js
import { tier } from 'agent-models/tier';

tier('haiku 5.5', [
  'gpt-6-luna-high',
  'gpt-6-luna-low-fast',
  'claude-haiku-5-5-max',
  'gemini-3-flash',
  'claude-fable-5-2-max',
]);
// { tier: 'default', models: ['gpt-6-luna-high', 'gpt-6-luna-low-fast'] }

tier('claude-fable-5-2-max', []);
// { tier: 'expensive', models: [] }
```

## Known providers

An id resolves when one of these prefixes matches the owner or the model family.

| Provider | Prefixes |
| --- | --- |
| Anthropic | `anthropic`, `claude`, `cursor-sonnet` |
| OpenAI | `openai`, `gpt`, `o<digit>`, `omni-moderation`, `text-embedding` |
| Google | `google`, `gemini` |
| Amazon | `amazon`, `ergo`, `titan` |
| Cursor | `cursor-grok`, `grok`, `composer` |
| SpaceXAI | `xai`, `x-ai`, `spacexai` |
| Meta | `muse`, `meta`, `meta-llama` |
| Moonshot | `moonshot`, `moonshotai`, `kimi` |
| Z.ai | `zai`, `z-ai`, `zai-org`, `glm` |
| DeepSeek | `deepseek`, `deepseek-ai` |
| Mistral | `codestral`, `mistral`, `mistralai` |
| Alibaba | `alibaba`, `qwen` |
| Cohere | `cohere` |
| NVIDIA | `nvidia` |
| Microsoft | `microsoft` |
| MiniMax | `minimax` |
| Perplexity | `perplexity` |
| ByteDance | `bytedance`, `bytedance-seed` |
| Writer | `writer` |

## License

MIT
