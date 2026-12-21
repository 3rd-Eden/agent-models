# ![agent-models — An owl compares two portraits of the same pigeon.](docs/images/header.png)

**Build a model picker without writing a parser for every provider.** `agent-models` turns LLM IDs into names, versions and reasoning effort. It finds alternatives in the same price tier and keeps the exact IDs your application needs.

For example, `gpt-6-luna-low` and `gpt-6-luna-high` both match Haiku 5.5 on output price. They give you two effort settings for the same model.

Use the utilities separately to [format labels](#parse-and-format-model-ids), [compare models](#find-models-in-the-same-price-range), [choose a reviewer](#choose-a-reviewer) or [estimate token costs](#estimate-the-cost-of-a-request).

## Install

Use Node.js 22.12 or later and npm. The package includes a JSON CLI and JavaScript ES modules.

```sh
npm install agent-models
```

## Quick start

Same pigeon, different feathers. The `high` in `gpt-6-luna-high` tells you the reasoning effort. The model name is still Luna.

Run these commands offline after installation. You need no API key, model client or agent harness.

```sh
npx agent-models parse \
  --model gpt-6-luna-high
```

```json
{
  "id": "gpt-6-luna-high",
  "name": "Luna",
  "version": "6",
  "effort": "high",
  "provider": "OpenAI"
}
```

Now find alternatives to Haiku 5.5 in a list of IDs.

```sh
npx agent-models tier \
  --model "haiku 5.5" \
  --list gpt-6-luna-low \
  --list gpt-6-luna-high \
  --list gemini-3-flash
```

```json
{
  "tier": "default",
  "models": [
    "gpt-6-luna-low",
    "gpt-6-luna-high"
  ]
}
```

Both Luna IDs match. Gemini 3 Flash is in a different tier. **`tier` compares output prices and ignores effort.** An agent can read `models`, parse each ID and keep the one with the requested effort.

<details>
<summary>Watch both CLI commands</summary>

The recording uses `jq` to indent the JSON.

<img width="540" src="docs/images/models.gif" alt="The CLI reads high effort from the Luna ID and returns both low and high Luna IDs in Haiku’s price tier.">

</details>

### Pick the effort you want

In JavaScript, combine `tier` and `parse` with `find`. Save this as `pick.mjs` and run `node pick.mjs`.

```js
import { parse }
  from 'agent-models/parse';
import { tier }
  from 'agent-models/tier';

const candidates = [
  'gpt-6-luna-low',
  'gpt-6-luna-high',
  'gemini-3-flash',
];

const matches = tier(
  'haiku 5.5', candidates
);
const id = matches?.models.find(
  candidate =>
    parse(candidate)?.effort === 'high'
);

console.log(id);
// gpt-6-luna-high
```

Here, your `find` condition chooses high effort. If the source has no single known tier or no candidate matches, `id` is `undefined`. Version 0.4.0 does not recommend an effort level or enforce a spending limit.


## Parse and format model IDs

Use a short label in a log and keep the original ID for the next call. Import each utility from its own subpath. Save JavaScript examples as separate `.mjs` files and run them with Node.js. The parser recognizes IDs from tools such as Amazon Bedrock, Vertex AI, OpenRouter and Vercel AI Gateway.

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

format(
  parse('claude-haiku-4-5-20251001'),
  'Claude {model:name} {model:version} ({model:date}) · {model:provider}'
);
// 'Claude Haiku 4.5 (2025-10-01) · Anthropic'
```

Check the character before the date. A hyphen gives you a snapshot date. An `@` marks a deployment, so `parse` omits `date` and `format` leaves `{model:date}` empty.

<img width="700" src="docs/images/snapshot.png" alt="claude-haiku-4-5-20251001 returns the date 2025-10-01. claude-haiku-4-5@20251001 has no date field.">

See the [model ID reference](#model-id-reference) for more examples.

## Find models in the same price range

`tier(model, list)` returns the model's price band and the IDs of other families in that band. The band depends on the bundled card’s standard USD price per million **output** tokens. Pass a model ID or a name such as `haiku 5.5`, followed by your list of candidate IDs. Use an empty list to look up the band alone.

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

The `fast` suffix stays in the returned ID. Both Luna entries match Haiku 5.5 on price, even though their effort settings differ. The result keeps them in list order. It excludes the requested family at every version and skips unknown or unpriced candidates. Other families from the same provider can match.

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

## Select candidates within price bounds

`select(inventory, options)` chooses candidates from the lowest populated price band inside `minTier` and `maxTier`. It reads the same `{ candidates }` inventory as `reviewer`. It never returns a candidate below `minTier`, so it cannot downgrade. If nothing qualifies, `tier` is `null` and `candidates` is empty.

```js
import { select } from 'agent-models/select';

const result = select({ candidates: [
  { id: 'claude-opus-5-5-high', route: 'cursor', access: 'listed' },
  { id: 'gemini-4-carbon-high', route: 'native', access: 'available' },
  { id: 'gpt-6-luna-high', route: 'native', access: 'available' },
] }, { minTier: 'high', count: 2 });

result.tier;
// 'high'
result.candidates.map((candidate) => candidate.id);
// ['gemini-4-carbon-high', 'claude-opus-5-5-high']
result.found;
// 2
```

The result has three fields:

- `candidates` holds the original inventory entries from the chosen band. It has at most `count` entries, and each comes from a different provider.
- `found` is the number of entries in `candidates`. A value below `count` means a shortfall.
- `eligible` lists every eligible entry in the chosen band, in preference order. Each item has `candidate`, `model`, `provider`, `family`, and `tier`. Use it to apply your own ranking.

| Option | Default | Meaning |
| --- | --- | --- |
| `minTier` | `default` | Lowest band to return. |
| `maxTier` | `expensive` | Highest band to return. |
| `effort` | none | Reasoning effort to match. A base ID with no effort also matches. A route parameter such as `[effort=low]` sets the effort of its ID. |
| `exclude` | none | `{ author, providers, families }`. The `author` model ID excludes its own provider and family. Names compare without case. |
| `count` | `1` | Maximum number of candidates. Each comes from a different provider. |

Inside the chosen band, confirmed (`available`) entries come before `listed` entries. Within each group, the input order applies. Unpriced candidates never qualify. A `denied` entry blocks effort variants of the same model on the same account, as `reviewer` does. Invalid options throw a `TypeError`.

### Escalate after a failure

`escalate(inventory, failed, options)` returns the next populated band strictly above a failed attempt, within `maxTier`. Pass a band name, such as `'mid'`, or the failed candidate, such as `{ id: 'claude-sonnet-5-5-medium' }`. An effort variant of the failed model stays in the same band, so it is never a step. The result never comes from a lower band. At the ceiling, or when a failed candidate has no price, `tier` is `null` and `candidates` is empty.

```js
import { escalate } from 'agent-models/select';

const inventory = { candidates: [
  { id: 'claude-sonnet-5-5-medium', route: 'native', access: 'available' },
  { id: 'claude-sonnet-5-5-high', route: 'native', access: 'available' },
  { id: 'claude-opus-5-5-high', route: 'native', access: 'available' },
] };

escalate(inventory, { id: 'claude-sonnet-5-5-medium' }).candidates.map((candidate) => candidate.id);
// ['claude-opus-5-5-high']

escalate(inventory, 'high', { maxTier: 'high' }).tier;
// null
```

### Pick without prices

`pick(inventory, options)` chooses up to `count` candidates from distinct providers. It has no price rule. It accepts every ID that `parse` reads, priced or not, and skips unreadable IDs. Use it when the candidates have no price in the bundled card, such as decision models. Denials, `effort`, and `exclude` work as they do for `select`. `pick` takes no `minTier` or `maxTier`. Each entry in `eligible` has `tier: null` when the model is unpriced.

```js
import { pick } from 'agent-models/select';

const result = pick({ candidates: [
  { id: 'typesafe/jev-1.14', route: 'native', access: 'available' },
  { id: 'openai/gpt-6-luna-decisions', route: 'native', access: 'available' },
  { id: 'google/gemini-decision-1', route: 'native', access: 'available' },
] }, { count: 3 });

result.candidates.map((candidate) => candidate.id);
// ['typesafe/jev-1.14', 'openai/gpt-6-luna-decisions', 'google/gemini-decision-1']
result.found;
// 3
```

Confirmed (`available`) entries come before `listed` entries. Within each group, the input order applies. If only two providers are readable, `found` is 2.

### Compare bands and efforts

`TIERS` lists the price bands from cheapest to most expensive. `EFFORTS` lists the reasoning efforts in order. `tierRank` and `effortRank` return a position in those lists, or `-1` for an unknown value. `xhigh` and `extra-high` share a rank. `bandOf` returns the band of one model ID, or `null` when the ID is unreadable or unpriced.

```js
import { EFFORTS, TIERS, bandOf, effortRank, tierRank } from 'agent-models/tier';

TIERS;
// ['default', 'low', 'mid', 'high', 'expensive']
bandOf('claude-haiku-5-5-max');
// 'default'
bandOf('composer-2.5');
// null
tierRank('mid');
// 2
effortRank('xhigh') === effortRank('extra-high');
// true
```

## Choose a reviewer

Use `reviewer` when you have candidates with access information. It selects a model from another provider and family. Your application supplies the inventory and runs the review.

Astra wrote the draft. Fable is in Astra’s price tier, but all you have is a catalog entry. You know your account can use Grok. Which one gets the red pencil?

Save this sample inventory as `desk.json`. Each route identifies the tool that accepts the ID. The selector only reads the supplied data.

```json
{
  "candidates": [
    {
      "id": "claude-fable-5-2",
      "route": "cursor",
      "access": "listed"
    },
    {
      "id": "grok-4.7",
      "route": "grok-build",
      "access": "available"
    }
  ]
}
```

```sh
npx agent-models reviewer \
  --model gpt-6.2-astra \
  --inventory @desk.json
```

Grok gets the pencil. The CLI prints one JSON value, shown here with indentation.

```json
{
  "tier": "expensive",
  "reviewer": {
    "id": "grok-4.7",
    "route": "grok-build",
    "access": "available"
  },
  "reviewerTier": "low",
  "match": "cross-tier"
}
```

<details>
<summary>Watch the CLI select a reviewer (5 seconds)</summary>

The demo pipes the output through `jq` for indentation.

<img width="520" src="docs/images/reviewer.gif" alt="The reviewer command reads desk.json and selects the available Grok model through grok-build across price tiers.">

</details>

**Add `--strict` to require the same price tier.** The flag only changes the price constraint. A listed reviewer still needs access confirmation.

| Reviewer | Mode | Result |
| --- | --- | --- |
| <img src="docs/images/available.png" width="72" alt="Owl with key"> | Default | `grok-4.7` is `available`. The match is `cross-tier`. |
| <img src="docs/images/listed.png" width="72" alt="Heron portrait"> | `--strict` | `claude-fable-5-2` is `listed`. The match is `same-tier`. |

Pass the ID of the model that **wrote the draft**. Stop on a command error, a `null` result or a `null` reviewer. Check `reviewer.access` before you use `reviewer.id` on `reviewer.route`. If the account rejects the model, mark it `denied` and select again.

### Describe the candidates

Keep candidates within the limits of your application. Use route `native` for a built-in model.

- **`listed`** means the catalog advertises the ID. The listing alone cannot confirm account access.
- **`available`** means the user confirmed access or a call succeeded on that route and account.
- **`denied`** records an access rejection. Give routes that share access the same optional `account` label. A denial then covers that model across those routes. If either entry lacks a label, the denial applies only on the same route.

### How the selector decides

The reviewer must have a known price tier and differ from the author in both provider and family. The selector checks available candidates before listed ones. It ignores trailing settings such as `[effort=high]` during comparison and keeps them in the returned ID. Within each group, it prefers the source tier, then the native route, then [provider order](#provider-order). A different tier can cost more or less.

If no rival qualifies, you get the source tier with `reviewer`, `reviewerTier` and `match` all set to `null`. If the source has no single known tier, the CLI prints `null` and JavaScript returns `undefined`. An invalid inventory causes a command error or a JavaScript `TypeError`.

<details>
<summary>Run the same selection in JavaScript</summary>

Save this as `review.mjs` beside `desk.json` and run `node review.mjs`. It prints the same result as the reviewer command above. Pass `{ strict: true }` as a third argument to require the same tier.

```js
import { reviewer } from 'agent-models/reviewer';
import inventory from './desk.json' with { type: 'json' };

const selection = reviewer('gpt-6.2-astra', inventory);
console.log(JSON.stringify(selection, null, 2));
```

</details>

## Use a gateway deployment ID

One owl, two badges. Use `model` to compare providers and price tiers. Send `id` back to the gateway when you start the review.

![The owl’s lookup badge says model, grok-4.7. Its key is attached to the deployment badge, id, review-prod.](docs/images/gateway.png)

Here is an offline example for a gateway that calls Grok `review-prod`.

```js
import { reviewer } from 'agent-models/reviewer';

const selection = reviewer('gpt-6.2-astra', {
  candidates: [{
    id: 'review-prod',
    model: 'grok-4.7',
    route: 'openai-gateway',
    access: 'listed',
  }],
});

console.log(selection);
// {
//   tier: 'expensive',
//   reviewer: {
//     id: 'review-prod', model: 'grok-4.7',
//     route: 'openai-gateway', access: 'listed'
//   },
//   reviewerTier: 'low',
//   match: 'cross-tier'
// }
```

If you omit `model`, the selector uses `id` for comparison. An opaque deployment name with no known price tier cannot qualify.

## Pick a reviewer and a judge from a list

If you have only IDs, pass the author’s model ID or name and a list of candidates to `adversarial(model, list)`. It returns matching IDs from one other provider in the same price tier. It skips the original family even when another provider offers it, as with Grok. The JavaScript option `{ fallback: true }` also permits another band if no same-band rival exists. Use `reviewer` when you have per-route access evidence.

For example, if Sol 6.2 wrote the answer and your list contains Sonnet 5.5 and Neon, the function selects Sonnet for review. Pass `{ judge: true }` as the third argument to include Neon as a tie-breaker. Each array keeps your original list order.

```sh
npx agent-models adversarial --model gpt-6.2-sol-high \
  --list claude-sonnet-5-5-high --list gemini-4-neon-low --judge
```

```json
{
  "tier": "mid",
  "adversarial": ["claude-sonnet-5-5-high"],
  "judge": ["gemini-4-neon-low"]
}
```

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

### Provider order

| Original provider | Reviewer providers to try first |
| --- | --- |
| OpenAI | Anthropic, then Google |
| Anthropic | OpenAI, then Google |
| Google | Anthropic, then OpenAI |
| Other providers | Anthropic, then OpenAI, then Google |

If none of these providers has a match, the function tries the remaining providers in list order. For the judge, it prefers Google when available. It returns same-band IDs from the chosen third provider if possible. Otherwise, it returns that provider's eligible priced IDs across bands.

If the original model has no single price band, the function returns `undefined`. If it has a band but no reviewer qualifies, `adversarial` is an empty array. The `judge` field appears only when requested and is empty if either the reviewer or the third provider is missing.

## Estimate the cost of a request

A tier compares output prices. To estimate token costs, count uncached input, output and cache reads separately. Use the exact ID from the rate card. The card caps `grok-4.7` at 256,000 input tokens and `xai/grok-4.7` at 200,000.

![100,000 uncached input tokens cost $0.20, 50,000 output tokens cost $0.30 and zero cache reads cost $0.00. The estimate is $0.50.](docs/images/estimate.png)

Use `lookupRate(id)` to see the rates for an exact model ID. Use `cost(tokens, rateCard, id)` to estimate one request at those rates. The bundled card prices `xai/grok-4.7` at $2 per million uncached input tokens and $6 per million output tokens. The estimate is $0.50 on the December 7, 2026 card. Your provider determines the final charge.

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

Pass your card to `lookupRate(id, card)` or `cost(tokens, card, id)` for historical, accelerated, long-context, or platform-specific prices. Custom rates affect lookup and cost estimates only. Tier comparisons still use the bundled card. Give the card a `source`, `date`, `currency`, and a `models` object keyed by exact IDs. `per` sets the number of tokens each rate covers and defaults to 1,000,000.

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

Run `npx agent-models schema` for the fields and a working example for every command. You can pass individual flags, supply a JSON object with `--json`, or pipe the same object to standard input when you pass no flags.

```bash
npx agent-models schema

npx agent-models adversarial --json \
  '{"model":"gpt-6.2-sol-high","list":["claude-sonnet-5-5-high","gemini-4-neon-low"],"judge":true}'

npx agent-models cost --json \
  '{"model":"xai/grok-4.7","input":100000,"output":50000,"cached":0}'

npx agent-models parse --model claude-haiku-5-5-max
```

<details>
<summary>Command arguments and defaults</summary>

| Command | Arguments |
| --- | --- |
| `parse` | `model` is the ID to parse. |
| `format` | Pass `template` and exactly one of `model` or `parsed`. `parsed` is the object that `parse` prints. |
| `tier`, `adversarial` | `model` is the starting model. `list` holds the candidate IDs and defaults to `[]`. For `adversarial`, `judge` requests a third provider. |
| `band` | `model` is one model ID. Route parameters are ignored. Returns `null` when the ID is unpriced. |
| `tier-rank`, `effort-rank` | `tier` or `effort` is one value. Returns its position, or `-1` when unknown. |
| `pick` | `inventory` has the same shape as `reviewer`. Priced or unpriced IDs are accepted. `effort`, `exclude` (JSON), and `count` are optional. |
| `select` | `inventory` has the same shape as `reviewer`. `minTier`, `maxTier`, `effort`, `exclude` (JSON), and `count` are optional. |
| `escalate` | `inventory` is required. Pass exactly one of `tier` (a band name) or `failed` (a JSON object with `id` and optional `model`). `maxTier`, `effort`, `exclude`, and `count` are optional. |
| `discover` | Omit `route` to list installed CLIs and the configured gateway. Supply a route to read its catalog. For `openai-gateway`, `aliases` maps deployment IDs to upstream models. |
| `reviewer` | Pass the source `model` and an `inventory` with candidates. Set `strict` to require the same price tier. |
| `lookup-rate`, `cost` | `model` is an exact ID. Both commands use the bundled card unless you supply `card`. For `cost`, pass a count for each category the card prices. |
| `rate-card` | Prints the bundled card, including the exact IDs. |
| `is-custom-rate-card` | Pass `card` to check a custom card. |

In JSON, use an array of strings for `list` and numbers for token counts. With flags, repeat `--list` once per ID. The `--parsed`, `--inventory`, `--aliases`, and `--card` flags accept inline JSON or a file such as `@./file.json`.

</details>

A successful command writes one JSON value followed by a newline. Scripts can read it with `JSON.parse`. A JavaScript result of `undefined` appears as `null` with exit code 0. Invalid fields cause a nonzero exit. The error names the field and shows an example argument object.

### Catalog discovery in 0.4.0

Parsing, selection and cost estimates work on supplied data. Version 0.4.0 also ships a separate `discover` command that can run other tools or contact a gateway. Skip it if your application manages these connections.

<details>
<summary>Existing discovery routes, credentials and side effects</summary>

Run `npx agent-models discover` to list supported tools on `PATH` and any configured OpenAI-compatible gateway. This step is offline. In JavaScript, call `discover()` from `agent-models/discover`.

Read the `catalog` field on each route to decide what to do next.

| Catalog | Routes | Get the IDs |
| --- | --- | --- |
| `cli` | `codex`, `cursor`, `grok-build`, `opencode` | Use a command such as `npx agent-models discover --route grok-build`. This runs the installed tool’s catalog command. |
| `session` | `claude`, `gemini`, `copilot` | Read the host’s model picker. Discovery returns an empty `candidates` array for these routes. |
| `api` | `openai-gateway` | Read the gateway catalog with an HTTP request. |

Discovery checks executable files on POSIX and native `.exe` and `.com` files on Windows. Add host-only tools and Windows script shims from the session. Catalog entries have access `listed`. An unknown route or a failed CLI catalog read throws an error. For a gateway, the promise rejects.

For a real catalog, set `OPENAI_BASE_URL` to the trusted gateway’s full API root, including the tenant path and API version. The CLI sends `GET` to the `models` collection there. It sends `OPENAI_API_KEY` as a bearer token if set. The standard OpenAI endpoint and an unset URL both leave this route out.

```sh
npx agent-models discover --route openai-gateway \
  --aliases '{"review-prod":"grok-4.7"}'
```

An explicit alias takes precedence over the gateway’s `upstream_model` field. Otherwise the selector tries the advertised ID. An opaque ID without a known tier stays in the catalog but cannot win.

**With an OpenAI client**

For this example, install the optional client with `npm install openai`. Set the gateway URL and key first. The client’s `baseURL` takes precedence over the environment. Discovery calls `client.models.list()` with the client’s authentication. Only a gateway catalog read returns a promise.

```js
import OpenAI from 'openai';
import { discover } from 'agent-models/discover';
import { reviewer } from 'agent-models/reviewer';

const client = new OpenAI({ baseURL: process.env.OPENAI_BASE_URL });
const catalog = await discover('openai-gateway', {
  client,
  aliases: { 'review-prod': 'grok-4.7' },
});
const selection = reviewer('gpt-6.2-astra', catalog);
console.log(selection);
```

The result depends on the catalog. Filter it to the allowed candidates before selection in your application. For a catalog with only `review-prod`, the result matches the [offline gateway example](#use-a-gateway-deployment-id). After you confirm access, pass `selection.reviewer.id` as the `model` in your own request.

</details>

## Model ID reference

An explicit owner selects the provider. For example, `xai/grok-4.7` and `us.xai.grok-4.7` both resolve to SpaceXAI. For a bare ID, the longest matching family prefix selects the provider. Both `cursor-grok` and `grok` identify Cursor.

<details>
<summary>Examples of model IDs and parsed fields</summary>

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

</details>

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

These fragments use the `parse` import above.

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

When the package has weight data for a provider, name, and version, `parse` includes the access type, license, and source in `weights`. If it omits `weights`, weight access is unknown. This fragment uses the `parse` import above.

```js
const model = parse('ergo-1.0');
model.weights;
// {
//   access: 'open-weight',
//   license: 'Amazon Ergo Open-Weights License',
//   source: 'https://www.aboutamazon.com/amazon-ergo'
// }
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
| TypeSafe | `typesafe`, `jev` |
| Cloudflare | `cloudflare`, `clef` |
| Parallel | `parallel` |
| Span | `span` |

</details>

## Help and license

These examples use `agent-models` 0.4.0. Catalogs and account access can change. Check the date on the bundled card before using an estimate.

[Report an issue](https://github.com/3rd-Eden/agent-models/issues) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
