# Friday (جمعة) — Architecture

> An autonomous AI business partner for small businesses. It runs the business with the owner,
> acts on its own within limits the owner sets, and calls the owner when it needs a decision.

| Doc | What's in it |
|---|---|
| [README.md](README.md) | This page: context, containers, stack, principles |
| [adapters.md](adapters.md) | The adapter/plugin system: ports, factories, registry, config |
| [domain.md](domain.md) | Core modules, data model, agent runtime, autonomy and approvals |
| [onboarding.md](onboarding.md) | "Friday's First Day": the game-style interview that learns what the owner wants |
| [flows.md](flows.md) | Sequence diagrams for chat, voice, "Friday calls me", and approvals |
| [repo-and-delivery.md](repo-and-delivery.md) | Monorepo layout, dependency rules, testing, CI/CD, app updates |
| [../adr/](../adr/) | Architecture Decision Records |

Scope for now: **Android only** (APK, no store). **English first, partial Arabic.** No phone network (PSTN): every call is an in-app VoIP call.

---

## 1. System context

```mermaid
flowchart LR
  owner([Business owner / members<br/>Android app · Web])
  friday[[Friday platform]]
  claude[(Anthropic API<br/>Claude)]
  lk[(LiveKit Cloud<br/>media · turn-taking)]
  speech[(Deepgram STT<br/>Cartesia / Inworld TTS)]
  clerk[(Clerk<br/>auth)]
  fcm[(Firebase Cloud Messaging<br/>wake-up pushes)]
  biz[(Business systems<br/>suppliers · email · calendar · banking<br/>via plugins / MCP)]

  owner <-- chat · approvals · in-app calls --> friday
  friday --> claude
  friday <--> lk
  lk <--> speech
  friday --> clerk
  friday --> fcm --> owner
  friday <--> biz
```

Every box on the right is reached **through an adapter**. None of them is hard-wired into the core.

## 2. Containers

```mermaid
flowchart TB
  subgraph clients[Clients]
    mobile[apps/mobile<br/>Expo · Android APK<br/>chat · approvals · ConnectionService calls]
    web[apps/web<br/>TanStack Start<br/>chat · dashboard · settings]
  end

  subgraph backend[Backend]
    core[apps/core<br/>NestJS 12 · modular monolith<br/>REST + WebSocket gateway]
    worker[apps/voice-worker<br/>LiveKit Agents · Node<br/>VAD · STT · turns · TTS — no business logic]
    jobs[(pg-boss queues<br/>inside Postgres)]
    db[(PostgreSQL 18<br/>+ pgvector)]
  end

  mobile -- HTTPS / WSS --> core
  web -- HTTPS / WSS --> core
  mobile -- WebRTC --> lk[(LiveKit room)]
  web -- WebRTC --> lk
  worker -- WebRTC --> lk
  worker -- "brain protocol (WSS, streaming)" --> core
  core --> db
  core <--> jobs
  jobs --- db
```

**Process split.** There are two backend processes, `core` and `voice-worker`, for one reason only: the worker is a long-lived real-time process that scales by number of concurrent calls, while `core` scales by requests. The worker is **thin**. It turns speech into text, sends the text to `core`, and speaks the streamed answer. All decisions, tools, memory and policy live in `core`.

## 3. Architectural style

| Concern | Choice | Pattern |
|---|---|---|
| Overall | Modular monolith (`core`) + thin satellite processes | Hexagonal / Ports & Adapters |
| External services | Every service behind a **port** (interface) | Abstract Factory + Registry + Strategy |
| Cross-cutting on adapters | Retry, timeout, circuit-breaker, metrics, fallback | Decorator, Composite (fallback chain) |
| Module communication | Domain events through a transactional outbox | Observer / Outbox |
| Long-running work | Durable jobs (pg-boss) | Command + State machine |
| Agent tool execution | Every tool call passes a policy gate | Chain of Responsibility (middleware) |
| Lifecycle of tasks, approvals, calls | Explicit state machines | State |
| Data access | Repositories per aggregate (Prisma kept inside) | Repository + Unit of Work |
| Plugins | `definePlugin()` manifest → NestJS dynamic module | Plugin / Service Locator only at the composition root |

## 4. Tech stack (pinned 2026-11-25 against npm and release pages)

| Layer | Choice | Version | Note |
|---|---|---|---|
| Runtime | Node.js | 24 LTS | NestJS 12 needs ≥ 20.19 |
| Package manager | pnpm | 12.23 | workspaces |
| Monorepo | Turborepo | 2.11 | task graph and caching |
| Language | TypeScript | 7.0 | Checked 2026-11-25: NestJS 12.6 decorators and DI work under the TS 7 native compiler. Prisma 8 still to check. dependency-cruiser gets a private TS 6, because TS 7.0 has no compiler API yet. |
| Backend | NestJS | 12.6 | ESM-only, Standard Schema validation, Vitest default, native observability |
| ORM | Prisma | **8.0.0-rc.35** ⚠️ | Still a release candidate. Stable is 7.10.1. Only the `infrastructure/` repositories inside each `core` module touch Prisma, so the version can change without touching the domain (see ADR-0004). |
| Database | PostgreSQL + pgvector | 18 | PG 19 shipped 2026-11-19. Move to it after 19.1 and once Prisma and hosting confirm support. |
| Jobs | pg-boss | 12.39 | Queues live in Postgres, so there's no Redis to run |
| Validation / contracts | Zod | 4.6 | Standard Schema, shared by every app |
| AI harness | Vercel AI SDK + `@ai-sdk/anthropic` | 7.0 / 4.0 | Provider-agnostic, with Claude as the default adapter |
| Voice | `@livekit/agents` (Node) | 1.10 | Deepgram STT plus Cartesia or Inworld TTS, via LiveKit Inference or direct keys |
| Web | TanStack Start | 1.169 | |
| Mobile | Expo SDK (custom dev build) | 58 | `@livekit/react-native` 3.2, ConnectionService, FCM |
| Auth | Clerk (`@clerk/backend`) | 3.33 | Clerk organizations map to tenants |
| Tests | Vitest · Playwright · Maestro · Testcontainers | 5.1 · 1.65 · latest · latest | see [repo-and-delivery.md](repo-and-delivery.md) |

## 5. Principles (non-negotiable)

1. **The core depends on ports, never on vendors.** No vendor SDK is imported outside a `plugins/*` package.
2. **Every adapter is a service in its own right:**
   - its own package and its own config schema;
   - its own health check;
   - it passes the port's shared contract-test suite.
3. **One composition root.** Only `apps/*/src/composition/` chooses which adapters run.
4. **Configuration is layered:** defaults, then environment, then tenant overrides stored in the database. Each layer is validated by the adapter's schema at startup or on change.
5. **Business logic lives in `core` only.** Clients and the voice worker are interfaces to it.
6. **Everything Friday does is policy-gated and audited.** Autonomy is configured per tenant, never assumed.
7. **Feature flags for anything unfinished or private.** One example is in-app updates, which are off by default.
