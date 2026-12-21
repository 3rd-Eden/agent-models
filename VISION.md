# agent-models

## Vision

`agent-models` is a collection of reusable utilities for parsing model IDs
and choosing models and reasoning effort. Developers can use the same
decision logic in different agents, CLIs and applications. A list of model
IDs and the criteria for a choice should be enough to get started.

## Problem

Tools can give the same model different names and offer several effort
levels under similar IDs. Each application has to work out which parts
identify the model, which describe its settings and which ID to keep for
the eventual request. Duplicating those rules makes it easy for two tools
to make different choices from the same data.

## Principles

- Make each utility useful on its own. A developer can parse an ID or
  compare candidates without installing an agent or connecting to a provider.
- Keep model identity, reasoning effort and the ID a tool accepts distinct.
  Preserve the original ID when comparing candidates.
- Make the basis for a choice clear. Distinguish a catalog listing from
  confirmed access and a price tier from an estimate for a request.
- Work must serve an established responsibility and respect explicit exclusions.
  Do only what the current task requests. Resolve a new responsibility or a
  conflict with the user before proceeding.

## Scope

### In scope

- Parse model IDs into fields such as provider, name, version and reasoning
  effort. Format those fields for display.
- Compare models and select candidates using supplied information. Selection
  criteria can include price, budget, effort, provider and access. Choosing
  a reviewer from another provider is one use of this logic.
- Look up dated rates and estimate costs from token counts.

Offer these utilities through JavaScript modules and a JSON CLI.

### Out of scope

The integrating application supplies candidates and access evidence. It owns
connections to clients, agent harnesses and provider APIs. A separate tool
such as `discover-ai` can find routes and supply catalog entries. The
integrating application confirms account access and runs models.

## Success criteria

- Two tools can use the same parser to identify a model and its effort level.
  If the ID omits effort, both can detect that it was unspecified.
- A caller can compare price tiers and still distinguish the original IDs
  for different effort levels.
- The same list of candidates gives the same selection whether it came
  from a catalog tool or the caller’s own inventory.
- A caller can select a model from supplied candidates or detect that none
  qualify without making a network request or starting another tool.
- A caller can trace a cost estimate to a model, source and date or detect
  that the data is insufficient.
