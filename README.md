# Friday (جمعة)

An autonomous AI business partner for small businesses. It runs the business with the owner, acts on its own within limits the owner sets, and calls the owner when it needs a decision.

- Architecture: [docs/architecture/](docs/architecture/README.md)
- Decisions: [docs/adr/](docs/adr/README.md)

## Run it

Needs Node 24 (22.18+ works), pnpm 12 and PostgreSQL 18 with pgvector.

```sh
pnpm install
podman run -d --name friday-pg -p 54329:5432 -e POSTGRES_USER=friday \
  -e POSTGRES_PASSWORD=friday -e POSTGRES_DB=friday pgvector/pgvector:pg18
cp .env.example .env                       # add ANTHROPIC_API_KEY to use Claude
pnpm --filter @friday/core db:deploy       # apply migrations
pnpm build && pnpm dev                     # core on :3000, web on :5173
```

Open http://localhost:5173 and sign in with any name (development sign-in).

Without `ANTHROPIC_API_KEY`, Friday uses an offline demo model. It understands only a few things (stock, yes, no), but the policy gate, approvals, escalation and calls are all real.

### The demo

1. **First Day**: answer a few cards. Set a spend limit; it stays _Proposed_ until you confirm it.
2. **Settings → Run it now**: Friday checks stock, finds flour low, and wants to order 40 bags for 640 JOD. Money needs your OK, so it asks.
3. Don't answer. It shows in the app, then pushes, then **Friday calls you** (after `ESCALATION_RING_AFTER_S`).
4. Answer and say (or type) "yes". For money, a spoken yes is not enough: confirm on screen (ADR-0009).
5. The order is placed, and Friday reports it in Chat.

## Develop

```sh
pnpm check        # lint + dependency rules + typecheck + tests (core tests need Postgres)
pnpm test         # tests only
pnpm e2e          # browser tests of the demo story (Playwright)
```

## Layout

| Path                   | What                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------- |
| `packages/contracts`   | Zod schemas shared by every app: policy tiers, chat events, brain protocol              |
| `packages/adapter-kit` | Ports, `definePlugin` / `defineAdapter` / `defineTool`, registry, resolver, decorators  |
| `packages/test-kit`    | In-memory fakes for every port, and the contract suites real adapters must pass         |
| `packages/tooling`     | Shared tsconfig, Vitest config, dependency rules                                        |
| `apps/core`            | NestJS core: agent, policy, approvals, escalation, calls, onboarding                    |
| `apps/web`             | Web app: chat, approvals, First Day cards, browser calls                                |
| `plugins/`             | One package per vendor adapter: Claude, demo model, pg-boss, dev sign-in, demo supplier |
