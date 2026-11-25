# Repository, Testing & Delivery

## 1. Monorepo layout (pnpm workspaces + Turborepo)

```
friday/
├─ apps/
│  ├─ core/                 NestJS 12 — modular monolith
│  │  └─ src/
│  │     ├─ composition/    ← the ONLY place that imports plugins/*
│  │     ├─ modules/        tenancy · conversation · agent-runtime · policy · approvals
│  │     │                  autonomy · calls · notifications · memory · integrations · audit
│  │     └─ platform/       adapter resolver · config · flags · secrets · outbox · tenant context
│  ├─ voice-worker/         LiveKit Agents (Node) — STT/TTS/turns + brain-protocol client
│  ├─ web/                  TanStack Start
│  └─ mobile/               Expo SDK 58 (custom dev build), Android only
├─ packages/
│  ├─ contracts/            Zod schemas: REST DTOs, WS events, brain protocol, plugin manifest types
│  ├─ adapter-kit/          Port tokens + interfaces, definePlugin/defineAdapter/defineTool,
│  │                        registry, resolver, decorators (retry, timeout, breaker, metrics, fallback)
│  ├─ test-kit/             In-memory fakes for every port + contract-test suites
│  ├─ api-client/           Generated typed client for web/mobile
│  └─ tooling/              tsconfig bases, Biome config, dependency-cruiser rules
├─ plugins/
│  ├─ llm-anthropic/        stt-deepgram/         tts-cartesia/       tts-inworld/
│  ├─ media-livekit/        ring-livekit-app/     push-fcm/           auth-clerk/
│  ├─ queue-pgboss/         memory-pgvector/      secrets-env/        updates-github/
│  └─ (later) tts-elevenlabs/ telephony-twilio/ whatsapp/ mcp-<integration>/ …
├─ infra/                   docker-compose (postgres 18 + pgvector), env templates
├─ docs/                    architecture/ + adr/
├─ turbo.json  pnpm-workspace.yaml  package.json
```

Conventions:
- ESM everywhere.
- `"type": "module"`, workspace protocol `workspace:*`.
- Every package has `build`, `lint`, `typecheck` and `test` scripts so Turborepo can run them as a task graph.
- Packages are named `@friday/<name>`.

## 2. Testing strategy

| Level | Tool | Scope | Runs on |
|---|---|---|---|
| Unit | Vitest | Domain logic, use cases, state machines, policy | every PR (affected only) |
| Contract | Vitest + `test-kit` suites | Every adapter against its port's contract | every PR (affected plugins) |
| Integration | Vitest + Testcontainers (Postgres 18) | Repositories, outbox, pg-boss, Prisma migrations | every PR |
| API e2e | Vitest + supertest/WS client, fake adapters | Full `core` over HTTP/WS: chat turn, approval flow, brain protocol | every PR |
| Voice e2e | Scripted brain-protocol client + fake STT/TTS | Voice turn, interruption, hang-up, "call me back" | every PR |
| Web e2e | Playwright | Sign-in (Clerk test mode), chat, approvals inbox | PR to `main` |
| Mobile e2e | Maestro on Android emulator | Onboarding, chat, incoming-call screen (fake push) | nightly + release |
| Live smoke | Real vendor keys, tiny budget | One real call: LiveKit + Deepgram + TTS + Claude | manual / nightly, secrets only on `main` |

The rule is that **no PR test touches a paid vendor**. Fakes from `test-kit` make that possible.

## 3. CI/CD (GitHub Actions)

```mermaid
flowchart LR
  pr[Pull request] --> setup[pnpm install<br/>cache + Turbo cache]
  setup --> q[lint · typecheck · depcruise]
  q --> u[unit + contract]
  q --> i[integration + api e2e<br/>Postgres service]
  u & i --> w[web e2e<br/>Playwright]
  w --> ok{all green}
  main[Push to main] --> img[Build images: core, voice-worker] --> stg[Deploy staging]
  tag[Tag mobile-v*] --> apk[Gradle release build<br/>signed APK] --> rel["GitHub Release (private)<br/>+ update manifest"]
  nightly[Nightly] --> me[Maestro on emulator] & smoke[Live smoke call]
```

- `turbo run <task> --affected`, so only what changed gets built and tested.
- Migrations: `prisma migrate deploy` runs as a separate step before the new `core` image takes traffic.
- **APK signing keystore** lives only in CI secrets and one offline backup. If it's lost, every user has to reinstall.
- Renovate for dependency updates, grouped by ecosystem.
- Changesets later, when packages are published for the open-source release.

## 4. In-app updates (toggleable, off by default)

There is no Play Store, so the app updates itself. It's controlled by flags because the repo is private for now.

```mermaid
flowchart LR
  app[Android app] -- "GET /app/updates?version=…&channel=…" --> core
  core --> flag{flag app.updates.enabled<br/>per tenant / global}
  flag -- off --> none[204 No Content]
  flag -- on --> up[AppUpdatePort]
  up --> gh[github-releases adapter<br/>reads private releases with a server-side token]
  up --> sh[self-hosted adapter<br/>blob storage + manifest]
  core -- "{version, sha256, notes, signed download URL}" --> app
  app --> ver[verify sha256 + same signing cert] --> install[PackageInstaller prompt]
```

- The GitHub token **never ships in the APK**. `core` proxies the request, or hands out short-lived signed URLs.
- There are channels (`stable`, `beta`, `dev`) and a forced-update `minSupportedVersion`, so old app versions don't break against a new API.
- JS-only fixes can also go through Expo EAS Update, behind its own flag, as a separate `AppUpdatePort` adapter.
- **Google developer verification:** it goes global in 2027. Before then, register the signing certificate through the Android Developer Console; the free limited-distribution account covers up to 20 devices.

## 5. Environments

| Env | Database | Media / speech | LLM | Purpose |
|---|---|---|---|---|
| local | docker-compose Postgres 18 | fakes by default; real keys opt-in | fake or Claude | development |
| ci | Testcontainers | fakes | fake | tests |
| staging | Neon/Supabase (PG 18) | LiveKit Cloud Build + direct Deepgram/Cartesia keys | Claude Haiku/Sonnet | hackathon demo |
| prod (later) | managed PG 18/19 | LiveKit Cloud paid or self-hosted | Claude | real tenants |
