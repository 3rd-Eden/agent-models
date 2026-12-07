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

Run `agent-models` after install, or `npx agent-models` without a global install. Each subcommand calls one export. Read stdout with `JSON.parse`. It is one JSON value followed by a newline.

When the function returns `undefined`, stdout is `null` and the process exits 0. `false` from `is-custom-rate-card` also exits 0. `--help` and a usage error go to stderr and exit non-zero. Stdout is empty in that case. A usage error is a missing required argument, `--model` together with `--parsed`, a count that is not a nonnegative number, JSON that does not parse, or a `--card` path that cannot be read.

In a shell, quote any argument that contains a space, `{`, `[`, or `"`. Pass each candidate model id as its own argument. A JSON array in one argument is a single id, and the list stays one item long. Token counts are plain numbers: `100000`. `100_000` and `100,000` are usage errors.

### `parse`

```text
agent-models parse <modelId>
```

| Argument | Required | Supply |
| --- | --- | --- |
| `modelId` | yes | One model id, such as `claude-haiku-5-5-max`. |

Prints the parsed object. An empty id, an id the parser cannot read, or an unknown provider prints `null`.

```bash
npx agent-models parse claude-haiku-5-5-max
# {"id":"claude-haiku-5-5-max","name":"Haiku","version":"5.5","effort":"max","provider":"Anthropic"}
```

### `format`

```text
agent-models format <template> --model <modelId>
agent-models format <template> --parsed <json>
agent-models format <template> < parsed.json
```

| Argument | Required | Supply |
| --- | --- | --- |
| `template` | yes | Text with `{model:key}` placeholders. Keys are `id`, `name`, `version`, `effort`, `provider`, and `date`. A `null` field or a missing date becomes an empty string. |
| `--model` | one model source | A model id. The command parses it, then fills the template. An id that does not parse prints `null`. |
| `--parsed` | one model source | One JSON object, the parsed model, as a single argument. |
| stdin | one model source | That same JSON object, used when neither flag is set. |

Pass one model source. The object uses the fields `parse` prints. `version` and `effort` are JSON `null` when the id has none. Include `date` when the id has one. Stdout is a JSON string, including the quotes.

```bash
npx agent-models format '{model:version} {model:name} - {model:provider}' --model gpt-6-luna
# "6 Luna - OpenAI"

npx agent-models parse gpt-6-luna | npx agent-models format '{model:name}'
# "Luna"

npx agent-models format '{model:name}' --parsed '{"id":"gpt-6-luna","name":"Luna","version":"6","effort":null,"provider":"OpenAI"}'
# "Luna"
```

### `tier`

```text
agent-models tier <model> [id ...]
```

| Argument | Required | Supply |
| --- | --- | --- |
| `model` | yes | The model to place. An id, or a loose name such as `haiku 5.5`. Quote a name that contains a space. |
| `id` | no | A candidate model id. Repeat the argument once per candidate. No ids means an empty list. |

The first argument is the model you asked about. Every later argument is a candidate. Prints `{ "tier", "models" }`. `models` keeps your list order and leaves the queried family out. A name that spans bands, or a model with no price, prints `null`.

```bash
npx agent-models tier "haiku 5.5" gpt-6-luna-high gpt-6-luna-low-fast claude-haiku-5-5-max gemini-3-flash claude-fable-5-2-max
# {"tier":"default","models":["gpt-6-luna-high","gpt-6-luna-low-fast"]}
```

### `adversarial`

```text
agent-models adversarial <model> [id ...]
agent-models adversarial <model> --judge [id ...]
```

| Argument | Required | Supply |
| --- | --- | --- |
| `model` | yes | The model a rival should review. Same values as `tier`: an id or a loose name. |
| `id` | no | A candidate model id. Repeat once per model in the pool. No ids means an empty pool. |
| `--judge` | no | A bare flag with no value. It asks for a third provider. Leave the flag out and the result has no `judge` field. |

The first argument is the model under review. Every later id is a model the command may choose. `--judge` can sit before those ids. Pass it alone. A word after it is another candidate id, so `--judge true` adds a candidate named `true`.

Prints `{ "tier", "adversarial" }`, and `judge` when the flag is set. A name that spans bands, or a model with no price, prints `null`. A known model with no rival prints `"adversarial": []`.

```bash
npx agent-models adversarial gpt-6.2-sol-high claude-sonnet-5-5-high claude-4.6-sonnet-medium gemini-4-neon-low gemini-3-flash gpt-5.6-terra-low kimi-k3-low
# {"tier":"mid","adversarial":["claude-sonnet-5-5-high","claude-4.6-sonnet-medium"]}

npx agent-models adversarial gpt-6.2-sol-high --judge claude-sonnet-5-5-high claude-4.6-sonnet-medium gemini-4-neon-low gemini-3-flash gpt-5.6-terra-low kimi-k3-low
# {"tier":"mid","adversarial":["claude-sonnet-5-5-high","claude-4.6-sonnet-medium"],"judge":["gemini-4-neon-low"]}
```

### `lookup-rate`

```text
agent-models lookup-rate <model>
agent-models lookup-rate <model> --card <file>
```

| Argument | Required | Supply |
| --- | --- | --- |
| `model` | yes | An exact id from the card, such as `xai/grok-4.7` or `grok-4.7`. A loose name such as `grok 4.7` matches nothing. |
| `--card` | no | A path to custom rate card JSON. `-` reads that JSON from stdin. Leave `--card` out to use the bundled card. |

Prints the rate object: `source`, `date`, `currency`, `per`, `unit`, and the priced buckets. An id the card does not list prints `null`.

```bash
npx agent-models lookup-rate xai/grok-4.7
# {"source":"https://docs.grok.com/developers/models/grok-4.7","date":"2026-12-07","currency":"USD","per":1000000,"unit":"tokens","output":6,"input":2,"cached":0.5,"maxInputTokens":200000}
```

### `cost`

```text
agent-models cost <model> --input <count> --output <count> --cached <count>
agent-models cost <model> --input <count> --output <count> --cached <count> --card <file>
```

| Argument | Required | Supply |
| --- | --- | --- |
| `model` | yes | An exact id, same rule as `lookup-rate`. |
| `--input` | for each bucket the rate prices | Uncached input tokens. Use `0` when that bucket had no usage. |
| `--output` | for each bucket the rate prices | Generated output tokens. |
| `--cached` | for each bucket the rate prices | Cache-read tokens. |
| `--card` | no | Same as `lookup-rate`. Leave it out to use the bundled card. |

The bundled card prices `input`, `output`, and `cached`. Pass all three counts, including zeros. A missing priced bucket prints `null` and exits 0. A negative count, or a count with `_` or `,`, exits non-zero.

```bash
npx agent-models cost xai/grok-4.7 --input 100000 --output 50000 --cached 0
# {"value":0.5,"currency":"USD","entries":null,"provenance":{"kind":"estimate","source":"https://docs.grok.com/developers/models/grok-4.7","date":"2026-12-07","currency":"USD","model":"xai/grok-4.7"}}
```

### `rate-card`

```text
agent-models rate-card
```

Takes no arguments. Prints the bundled card: `date`, `currency`, `unit`, `per`, and `rows`. Read `rows[].ids` for the exact ids `lookup-rate` and `cost` accept.

### `is-custom-rate-card`

```text
agent-models is-custom-rate-card --card <file>
```

| Argument | Required | Supply |
| --- | --- | --- |
| `--card` | yes | A path to rate card JSON, or `-` to read that JSON from stdin. |

Prints `true` or `false`.

### Custom rate card

`--card <file>` and `--card -` read this JSON. `source`, `date`, `currency`, and `models` are required. `per` is optional and defaults to `1000000`. Each key under `models` is the exact `<model>` you pass to `lookup-rate` or `cost`. Each row lists the buckets its source prices: any non-empty mix of `input`, `output`, and `cached`.

```json
{
  "source": "https://cursor.com/docs/models/grok-4-7",
  "date": "2026-12-07",
  "currency": "USD",
  "models": {
    "grok-4.7[context=256k,reasoning_effort=high,fast=true]": {
      "input": 4,
      "output": 12,
      "cached": 1
    }
  }
}
```

```bash
npx agent-models is-custom-rate-card --card ./card.json
# true

npx agent-models cost 'grok-4.7[context=256k,reasoning_effort=high,fast=true]' --input 1000000 --output 500000 --cached 0 --card ./card.json
# {"value":10,"currency":"USD","entries":null,"provenance":{"kind":"estimate","source":"https://cursor.com/docs/models/grok-4-7","date":"2026-12-07","currency":"USD","model":"grok-4.7[context=256k,reasoning_effort=high,fast=true]"}}

npx agent-models lookup-rate 'grok-4.7[context=256k,reasoning_effort=high,fast=true]' --card - < ./card.json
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

A name that spans bands, or a model with no price, returns `undefined`. A known model with no rival returns an empty `adversarial` list. With judge mode on and no third provider, `judge` is an empty list.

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
