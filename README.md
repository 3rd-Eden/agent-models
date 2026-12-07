# agent-models

`agent-models` turns an ID like `claude-haiku-5-5-max` into a name you can display or log. Given a list of available models, it can find alternatives in the same price range or pick a reviewer from another provider. It also estimates the token cost of a request using a bundled or custom rate card.

## Quick start

```bash
npm install agent-models
```

Import the function you need from its ES module, or use the [command line](#command-line).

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

`parse` keeps the original ID, trims surrounding whitespace, and ignores case when matching. It returns `undefined` for an empty string, an unreadable ID, or an unknown provider. If the ID omits the version or effort, that field is `null`.

### Make a display label

Pass the object from `parse` and a template to `format`. Use `{model:name}`, `{model:provider}`, or another field from the object. A `null` field or a missing date becomes an empty string.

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

For gateway IDs, dated snapshots, and weight licenses, see the [model ID reference](#model-id-reference).

## Find models in the same price range

`tier(model, list)` returns the model's price band and the IDs of other families in that band. The band depends on the standard USD price per million **output** tokens. Pass a model ID or a name such as `haiku 5.5`, followed by your list of candidate IDs. Use an empty list to look up the band alone.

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

Both Luna entries match Haiku 5.5 on price, even though their effort settings differ. The result keeps them in list order. It excludes the requested family at every version and skips unknown or unpriced candidates. Other families from the same provider can match.

If versions of a family fall in different bands, specify the version. For example, `haiku` returns `undefined` because Haiku 5.5 is `default` and Haiku 4.5 is `low`. An unpriced model also returns `undefined`.

<details>
<summary>Price bands and model examples</summary>

| Band | USD per million output tokens | Examples from the bundled card |
| --- | --- | --- |
| `default` | under $2 | Luna, Haiku 5.5, Nano, DeepSeek V4.1 Flash |
| `low` | $2 to less than $8 | Terra 6.1, Haiku 4.5, Mini, Gemini 3 and 3.8 Flash, Hydrogen, Grok 4.7, GLM 5.2 |
| `mid` | $8 to less than $16 | Sol 6.x, Sonnet, Neon, Gemini 3.1 Pro, Terra 5.6, GPT-5.1, GPT-5.2, GPT-5.4, Gemini 3.5 Flash, Kimi K3 |
| `high` | $16 to less than $32 | Opus 4.5 through 5.5, Carbon, Argon, Sol 5.6, GPT-5.5 |
| `expensive` | $32 and above | Astra, Fable, Opus 4 and 4.1 |

`sol` also needs a version. Sol 6.2 is `mid` and Sol 5.6 is `high`. `luna` resolves to `default` because both priced versions share that band. The card places Gemini 3 Flash, Gemini 3.8 Flash, and Hydrogen in `low`. It has no Gemini entry in `default`.

Composer, Auto, Codex, Grok 4.5 and 4.6, Muse, and Kimi K2.7 Code have no price in the bundled card.

</details>

## Discover a reviewer

Run `agent-models discover` to find supported CLIs on PATH and a configured OpenAI-compatible gateway. Listing routes is offline. Read a catalog with a command such as `agent-models discover --route grok-build`. Each catalog entry has access `listed` until the caller confirms access for that account.

The PATH search covers executable files on POSIX and native .exe and .com files on Windows. Add host-only tools and Windows script shims to the inventory from the session. For a route with `catalog: "session"`, get exact IDs from the host's session. Include callable native reviewers with route `native`.

Pass one inventory to the selector. The same functions are available from `agent-models/discover` and `agent-models/reviewer`.

```sh
agent-models reviewer --model gpt-6.2-astra --inventory '{"candidates":[{"id":"claude-fable-5-2","route":"cursor","access":"listed"},{"id":"grok-4.7","route":"grok-build","access":"available"}]}'
```

This returns Grok 4.7 with `tier: "expensive"`, `reviewerTier: "low"`, and `match: "cross-tier"`. Set `available` only with evidence for that route and account. A user statement or a successful review can supply this evidence. Mark an entitlement rejection `denied`. Set the same optional `account` label on wrappers that share the entitlement. A denial then applies to that model across those wrappers. Without a label it applies to the route alone. Omit candidates outside the user's allowed set.

The selector checks available models first. Within each access group it prefers the source price tier, then native dispatch. It uses the provider order below to break ties. A catalog-only choice keeps its `listed` status. Use `--strict` to require the same price tier. A known source with no eligible rival returns `reviewer: null`. An unknown source returns JSON `null`. The output preserves the route and full launch ID. Supply the optional upstream `model` for gateway IDs.

### OpenAI-compatible gateways

Discovery uses the OpenAI client's `baseURL` when you supply a client. Otherwise it reads `OPENAI_BASE_URL`. A custom HTTP or HTTPS endpoint adds the `openai-gateway` route. An unset URL or the standard OpenAI endpoint leaves that route out.

Some gateways advertise a deployment name such as `review-prod`. Map that name to its upstream model so the selector can compare providers and price tiers. An explicit mapping takes precedence over the optional `upstream_model` field in a gateway's catalog. If neither supplies a mapping, the selector uses the advertised ID. An opaque ID with no known price tier stays in the catalog.

```js
import OpenAI from 'openai';
import { discover } from 'agent-models/discover';
import { reviewer } from 'agent-models/reviewer';

const client = new OpenAI({ baseURL: 'https://gateway.example.com/tenant/v1' });
const catalog = await discover('openai-gateway', {
  client,
  aliases: { 'review-prod': 'claude-fable-5-2' },
});
const match = reviewer('gpt-6.2-astra', catalog, { strict: true });
if (match?.reviewer) {
  await client.chat.completions.create({
    model: match.reviewer.id, // The gateway accepts review-prod.
    messages: [{ role: 'user', content: 'Review this proposed change.' }],
  });
}
```

With a client, discovery calls `client.models.list()` with the client's authentication. From the CLI, set `OPENAI_BASE_URL` to the full API root, including any tenant path and API version. Discovery sends `GET` to the `models` collection under that root and uses `OPENAI_API_KEY` for bearer authentication when set.

```sh
agent-models discover --route openai-gateway --aliases '{"review-prod":"claude-fable-5-2"}'
```

## Choose a reviewer

Use `adversarial(model, list)` to choose a model to review another model's work. It accepts the same inputs as `tier` and returns matching IDs from one other provider in the same band. It skips the original family even when another provider offers it, as with Grok. The JavaScript option `{ fallback: true }` also permits another band if no same-band rival exists. Use `reviewer` when you have per-route access evidence.

For example, if Sol 6.2 wrote the answer and your list contains Sonnet 5.5 and Neon, the function selects Sonnet for review. Pass `{ judge: true }` as the third argument to include Neon as a tie-breaker. Each array keeps your original list order.

<details>
<summary>Reviewer and judge examples in JavaScript</summary>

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

</details>

| Original provider | Reviewer providers to try first |
| --- | --- |
| OpenAI | Anthropic, then Google |
| Anthropic | OpenAI, then Google |
| Google | Anthropic, then OpenAI |
| Other providers | Anthropic, then OpenAI, then Google |

If none of these providers has a match, the function tries the remaining providers in list order. For the judge, it prefers Google when available. It returns same-band IDs from the chosen third provider if possible. Otherwise, it returns that provider's eligible priced IDs across bands.

If the original model has no single price band, the function returns `undefined`. If it has a band but no reviewer qualifies, `adversarial` is an empty array. The `judge` field appears only when requested and is empty if either the reviewer or the third provider is missing.

## Estimate the cost of a request

Use `lookupRate(id)` to see the rates for an exact model ID. Use `cost(tokens, rateCard, id)` to estimate one request at those rates. For example, the bundled card prices `xai/grok-4.7` at $2 per million uncached input tokens and $6 per million output tokens. The request below costs an estimated $0.50.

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

| Count | What to include |
| --- | --- |
| `input` | Uncached input tokens. If your provider includes cache hits in its input total, subtract the hits first. |
| `output` | Tokens the model generated. |
| `cached` | Input tokens read from cache. |

Supply a count for each rate, including `0` for unused categories. To estimate several requests, calculate each one separately and add the estimates.

<details>
<summary>Which requests can the bundled card price?</summary>

The card contains a dated snapshot of standard, short-context text rates. Each row lists the exact IDs it covers. For example, `grok-4.7` selects Cursor pricing and `xai/grok-4.7` selects SpaceXAI API pricing. `lookupRate` returns `undefined` for an unknown ID.

`cost` returns `null` if a rate or count is missing, or if `input + cached` exceeds the row's `maxInputTokens`. Some rows supply only an output price for assigning bands. Estimates exclude cache writes, storage, tools, surcharges, currency conversion, and provider rounding.

</details>

### Use historical or custom prices

Pass your card to `lookupRate(id, card)` or `cost(tokens, card, id)` for historical, accelerated, long-context, or platform-specific prices. Give the card a `source`, `date`, `currency`, and a `models` object keyed by exact IDs. `per` sets the number of tokens each rate covers and defaults to 1,000,000.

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

`isCustomRateCard(card)` checks the whole card. `cost` uses only the supplied card and returns `null` if the ID is absent. A row can price any subset of `input`, `output`, and `cached`. Supply a count for each category the row prices, even when its rate is zero.

## Command line

Use Node.js 22.12 or later for the CLI. Run `npx agent-models schema` for the fields and a working example for every command. You can pass individual flags, supply a JSON object with `--json`, or pipe the same object to standard input when you pass no flags.

```bash
npx agent-models schema

npx agent-models adversarial --json '{"model":"gpt-6.2-sol-high","list":["claude-sonnet-5-5-high","gemini-4-neon-low"],"judge":true}'

npx agent-models cost --json '{"model":"xai/grok-4.7","input":100000,"output":50000,"cached":0}'

npx agent-models parse --model claude-haiku-5-5-max
```

| Command | Arguments |
| --- | --- |
| `parse` | `model` is the ID to parse. |
| `format` | Pass `template` and exactly one of `model` or `parsed`. `parsed` is the object that `parse` prints. |
| `tier`, `adversarial` | `model` is the starting model. `list` holds the candidate IDs and defaults to `[]`. For `adversarial`, `judge` requests a third provider. |
| `discover` | Omit `route` to list installed CLIs and the configured gateway. Supply a route to read its catalog. For `openai-gateway`, `aliases` maps deployment IDs to upstream models. |
| `reviewer` | Pass the source `model` and an `inventory` with candidates. Set `strict` to require the same price tier. |
| `lookup-rate`, `cost` | `model` is an exact ID. Both commands use the bundled card unless you supply `card`. For `cost`, pass a count for each category the card prices. |
| `rate-card` | Prints the bundled card, including the exact IDs. |
| `is-custom-rate-card` | Pass `card` to check a custom card. |

In JSON, use an array of strings for `list` and numbers for token counts. With flags, repeat `--list` once per ID. The `--parsed`, `--inventory`, `--aliases`, and `--card` flags accept inline JSON or a file such as `@./file.json`.

A successful command writes one JSON value followed by a newline. Scripts can read it with `JSON.parse`. A JavaScript result of `undefined` appears as `null` with exit code 0. Invalid fields cause a nonzero exit. The error names the field and shows an example argument object.

## Model ID reference

An explicit owner selects the provider. For example, `xai/grok-4.7` and `us.xai.grok-4.7` both resolve to SpaceXAI. For a bare ID, the longest matching family prefix selects the provider. Both `cursor-grok` and `grok` identify Cursor.

| ID | Name | Version | Effort | Provider |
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

<details>
<summary>Version, effort, date, and deployment markers</summary>

- A version can be a single number (`5`), a dotted pair (`5.5`), or two numbers separated by a hyphen (`5-5` or `4-6`). The parser also reads `v3.2` as `3.2` and `v41` as `4.1`. Digits in names such as `K3` and `K2.7 Code` stay in the name.
- `effort` can be `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `extra-high`, `max`, or `null`. The parser skips the trailing `thinking` and `fast` modifiers.
- A hyphenated eight-digit snapshot date appears in `date` as `YYYY-MM-DD`. An `@YYYYMMDD` suffix or `@default` is a deployment marker that the parser drops.
- Other deployment markers include a leading `~` on a gateway owner (as in `~anthropic/claude-sonnet-5`), `:batch`, `:free`, `:tee`, and numeric revisions such as `:0`. The parser also strips `-latest`, `-maas`, `-batch`, and trailing `-v1` revisions. Titan keeps the version number.
- The parser recognizes the Bedrock region prefixes `global`, `us`, `us-gov`, `eu`, `au`, `jp`, `apac`, `in`, and `ca`.

</details>

<details>
<summary>Unknown IDs and provider-specific aliases</summary>

```js
parse('');
parse('not-a-model');
parse('fish-audio/s1');
parse('auto');
// undefined
```

`auto` is a model name when a known provider owns it.

```js
parse('openai/auto');
// { id: 'openai/auto', name: 'Auto', version: null, effort: null, provider: 'OpenAI' }

parse('anthropic/auto');
// { id: 'anthropic/auto', name: 'Auto', version: null, effort: null, provider: 'Anthropic' }
```

</details>

<details>
<summary>Model weights and licenses</summary>

When the package has weight data for a provider, name, and version, `parse` includes the access type, license, and source in `weights`. If it omits `weights`, access is unknown.

```js
const model = parse('ergo-1.0');
model.weights;
// { access: 'open-weight', license: 'Amazon Ergo Open-Weights License', source: 'https://www.aboutamazon.com/amazon-ergo' }
```

</details>

<details>
<summary>Recognized provider prefixes</summary>

| Provider | Prefixes |
| --- | --- |
| Anthropic | `anthropic`, `claude`, `claude-sonnet`, `cursor-sonnet` |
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

</details>

## License

[MIT](LICENSE)
