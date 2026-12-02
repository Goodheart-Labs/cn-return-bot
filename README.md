# Community Notes Writer

Writes sourced Community Notes for X and runs Common Notes for web pages, podcasts,
and videos.

## Setup

Install [Bun](https://bun.sh/) and gitleaks (`brew install gitleaks` on macOS), then:

```sh
bun install
cp .env.example .env
```

Fill in the required credentials in `.env`. Never commit credentials.

## Development

```sh
bun test
bun run check
```

`check` runs the TypeScript checks, ESLint and knip's unused-code analysis. The
type checks use TypeScript 7, the Go rewrite of the compiler, which checks all
three projects in a few seconds. ESLint and knip keep caches, so a repeat run
only looks at files that changed. The pre-commit hook runs `check` and also
scans staged changes for secrets. CI runs the same checks on every PR.

To try the note pipeline without submitting to X:

```sh
bun run src/local/tryoutNotes.ts <tweet-url-or-id>
```

This makes paid API calls and writes run results. See the script's flags for
replaying saved inputs and forcing experiment variants.

Dashboard commands and builds are in [package.json](package.json).

For an isolated Windows environment and manual-note testing with the browser
extension, see [Windows local notes](docs/windows-local-notes.md). The root
`Test-Manual-Notes.cmd` opens the prepared local test browser.

The [extension performance report](docs/performance/extension-windows-2026-11-17.md)
records before/after measurements on this Windows PC and commands to repeat them.

The [Signal group bot](scripts/signal-bot/README.md) checks pasted tweets, drafts and
discusses notes, and submits the current draft when someone says “yes post”.
Run `bun src/signal-bot/main.ts --help` for local usage and setup requirements.

If the Community Notes account cannot read individual tweets, configure a separate
reader with `X_READ_API_KEY`, `X_READ_API_KEY_SECRET`, `X_READ_ACCESS_TOKEN`, and
`X_READ_ACCESS_TOKEN_SECRET`. Set all four together. Direct tweet lookups use that
reader; Community Notes requests use the standard `X_*` writer keys. A partial
reader configuration fails instead of mixing credentials. The deployed Signal
worker reads its server environment file, so changing your Mac's `.env` alone does
not update the worker.

[CLAUDE.md](CLAUDE.md) covers repository operations, including Common Notes ingestion,
the extension, and the scraper.

## Production

Our notes on X go out from the WSDM Cup notewriter account, written by the
`cn-x-watch` daemon on the services machine ([ops/README.md](ops/README.md)).
[src/production/runPipeline.ts](src/production/runPipeline.ts) is the older X
pipeline of the first account, which X paused on 2026-11-25. Run it only with
`--local`; use the tryout script for development.

Supabase migrations live in [migrations/](migrations/) and are applied separately.

## License

MIT — see [LICENSE](LICENSE). Third-party content in the repository, including
captured tweets, belongs to its respective authors and is not covered by this license.
