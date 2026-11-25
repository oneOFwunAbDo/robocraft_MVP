# Friday (جمعة)

An autonomous AI business partner for small businesses. It runs the business with the owner, acts on its own within limits the owner sets, and calls the owner when it needs a decision.

- Architecture: [docs/architecture/](docs/architecture/README.md)
- Decisions: [docs/adr/](docs/adr/README.md)

## Develop

Needs Node 24 (22.18+ works) and pnpm 12.

```sh
pnpm install
pnpm check        # lint + dependency rules + typecheck + tests
pnpm test         # tests only
pnpm build
```

## Layout

| Path                   | What                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------- |
| `packages/contracts`   | Zod schemas shared by every app: policy tiers, chat events, brain protocol             |
| `packages/adapter-kit` | Ports, `definePlugin` / `defineAdapter` / `defineTool`, registry, resolver, decorators |
| `packages/test-kit`    | In-memory fakes for every port, and the contract suites real adapters must pass        |
| `packages/tooling`     | Shared tsconfig, Vitest config, dependency rules                                       |
| `apps/`                | `core`, `voice-worker`, `web`, `mobile` (coming)                                       |
| `plugins/`             | One package per vendor adapter (coming)                                                |
