# agent-models

Parse an AI model id into its name, version, effort, provider, and known weight data. Format parsed results with a template. Find peers in the same cost band, pair an adversarial reviewer, and estimate token costs.

This package is ESM. It exports `agent-models/parse`, `agent-models/format`, `agent-models/tier`, `agent-models/adversarial`, and `agent-models/rates`. The `agent-models` command exposes the same functions.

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

## CLI

`agent-models <command> --json '<object>'` calls that export. `agent-models schema` prints every command's fields and a working example. Pass that example to `--json`.

Stdout is one JSON value and a newline. Read it with `JSON.parse`. When the function returns `undefined`, stdout is `null` and the exit code is 0. A payload that does not match the schema exits non-zero. The error names the field and repeats the example object.

Pipe the same object on stdin when you pass no flags. In `--json` and on stdin, `list` is an array of strings and counts are numbers. The same fields are flags: repeat `--list` once per id. A `json` field is inline JSON, or `@./file.json`.

```bash
npx agent-models schema

npx agent-models adversarial --json '{"model":"gpt-6.2-sol-high","list":["claude-sonnet-5-5-high","gemini-4-neon-low"],"judge":true}'

npx agent-models cost --json '{"model":"xai/grok-4.7","input":100000,"output":50000,"cached":0}'

npx agent-models parse --model claude-haiku-5-5-max
```

`format` needs `template` and either `model` (an id to parse) or `parsed` (the object `parse` prints). `tier` and `adversarial` take the model under review in `model` and the pool in `list`. `list` defaults to `[]`. `judge` adds a third provider, and the result includes `judge` only when it is true. `lookup-rate` and `cost` use the bundled card unless `card` is set. For those two, `model` is an exact id from the card. Pass `input`, `output`, and `cached` for every bucket that card prices, using `0` when a bucket had no usage. A missing priced bucket returns `null`.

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

The band uses the standard USD output price per million tokens from the bundled rate card.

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

## Pair an adversarial reviewer

Import `adversarial` from `agent-models/adversarial`. `adversarial(model, list)` reads `model` the same way `tier` does. It returns one other provider from that cost band, the rival that reviews or builds beside the named model.

The queried provider is left out, so Sol stays apart from Terra. A shared family name is left out across providers, so SpaceXAI Grok stays apart from Cursor Grok. Every matching id from the chosen provider is returned, in list order. Effort is ignored.

| Input provider | Rival order |
| --- | --- |
| OpenAI | Anthropic, then Google, then the rest of the list |
| Anthropic | OpenAI, then Google, then the rest of the list |
| Google | Anthropic, then OpenAI, then the rest of the list |
| Anyone else | Anthropic, then OpenAI, then Google, then the rest of the list |

Pass `{ judge: true }` to add a third provider as a tie-breaker. The judge is a provider other than the named model and other than the rival. Google is preferred. The judge uses its same-band ids when it has any. Otherwise every priced id from that provider in the list is returned, in list order, so Neon can judge Luna and Haiku.

A name that spans bands, or a model with no price, returns `undefined`. A known model with no rival returns an empty `adversarial` list. A judge is a third provider, so judge mode with no rival also returns an empty `judge` list. With a rival and no third provider, `judge` is an empty list.

```js
import { adversarial } from 'agent-models/adversarial';

adversarial('gpt-6.2-sol-high', [
  'claude-sonnet-5-5-high',
  'claude-4.6-sonnet-medium',
  'gemini-4-neon-low',
  'gemini-3-flash',
  'gpt-5.6-terra-low',
  'kimi-k3-low',
]);
// { tier: 'mid', adversarial: ['claude-sonnet-5-5-high', 'claude-4.6-sonnet-medium'] }

adversarial('gpt-6.2-sol-high', [
  'claude-sonnet-5-5-high',
  'claude-4.6-sonnet-medium',
  'gemini-4-neon-low',
  'gemini-3-flash',
  'gpt-5.6-terra-low',
  'kimi-k3-low',
], { judge: true });
// {
//   tier: 'mid',
//   adversarial: ['claude-sonnet-5-5-high', 'claude-4.6-sonnet-medium'],
//   judge: ['gemini-4-neon-low'],
// }

adversarial('haiku 5.5', ['gpt-6-luna-high', 'gemini-4-neon-low', 'gemini-3-flash'], { judge: true });
// { tier: 'default', adversarial: ['gpt-6-luna-high'], judge: ['gemini-4-neon-low', 'gemini-3-flash'] }
```

## Look up rates and estimate cost

`rateCard` contains a dated snapshot of short-context, standard text rates. Its rows list supported model IDs and the source of each rate. `lookupRate(id)` returns a row's rates, currency, token unit, denominator, source, and date. Some rows have only a reference output price for cost bands.

```js
import { cost, lookupRate, rateCard } from 'agent-models/rates';

lookupRate('xai/grok-4.7');
// { source: 'https://docs.grok.com/developers/models/grok-4.7',
//   date: '2026-12-07', currency: 'USD', per: 1000000, unit: 'tokens',
//   input: 2, output: 6, cached: 0.5, maxInputTokens: 200000 }

cost({ input: 100_000, output: 50_000, cached: 0 }, rateCard, 'xai/grok-4.7');
// { value: 0.5, currency: 'USD', entries: null,
//   provenance: { kind: 'estimate', source: 'https://docs.grok.com/developers/models/grok-4.7',
//                 date: '2026-12-07', currency: 'USD', model: 'xai/grok-4.7' } }
```

Pass uncached input tokens as `input`, generated tokens as `output`, and cache hits as `cached`. If your usage reports total input inclusive of cache hits, subtract those hits from input before estimating. Provide an explicit zero for each priced bucket you know had no usage. A missing count or an incomplete bundled rate returns `null`. Cache writes, storage, tools, surcharges, currency conversions, and provider rounding are outside this calculation.

Pass `rateCard` explicitly to estimate usage you know qualifies for standard rates. Apply the bundled card per request. The estimator returns `null` if uncached input plus cache hits exceeds the row's `maxInputTokens`. You can add the separate estimates for multiple eligible requests.

Bundled lookup uses the exact listed IDs. `grok-4.7` selects standard Cursor rates, and `xai/grok-4.7` selects the SpaceXAI API rate. Use a customized card for different rates, including accelerated, long-context, or platform-specific prices.

### Use historical or custom rates

Supply a card to `lookupRate(id, card)` or `cost(tokens, card, id)`. The card must have a source, date, currency, and a `models` object keyed by exact IDs. `per` defaults to 1,000,000 tokens. Use `isCustomRateCard(card)` to validate the shape of the complete card.

```js
import { cost } from 'agent-models/rates';

const model = 'grok-4.7[context=256k,reasoning_effort=high,fast=true]';
const card = {
  source: 'https://cursor.com/docs/models/grok-4-7',
  date: '2026-12-07',
  currency: 'USD',
  models: { [model]: { input: 4, output: 12, cached: 1 } },
};

cost({ input: 1_000_000, output: 500_000, cached: 0 }, card, model).value;
// 10
```

A custom card is used on its own. An exact model ID absent from the card returns `null` for estimation. A row may list only the buckets that its source prices. The estimator sums those buckets and requires a count for each listed rate, including zero rates.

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
