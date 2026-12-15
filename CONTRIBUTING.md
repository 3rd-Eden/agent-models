# Contributing to agent-models

Read the [project vision](VISION.md) for the responsibilities of the package and its callers.

Use Node.js 22.12 or later. From the repository root, install the development dependencies and run the tests.

```sh
npm install
npm test
```

The gateway tests use a local HTTP server. The CLI tests use temporary executables. Keep credentials and personal catalogs out of fixtures.

## Reproduce the reviewer demo

In a new directory, follow the [quick start](README.md#quick-start) to install the package. Save the [reviewer inventory](README.md#choose-a-reviewer) as `desk.json`. The demo uses `jq` only to indent the CLI output.

```sh
npx agent-models reviewer \
  --model gpt-6.2-astra \
  --inventory @desk.json | jq
```

Repeat the command with `--strict` before the pipe. Check both selections against the table in the README. Keep the access state and launch ID visible when you record the result.
