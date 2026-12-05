# Core Domain

`apps/core` is a modular monolith. Each module is a bounded context: a NestJS module with its own `domain/`, `application/` (use cases), `infrastructure/` (repositories) and `interface/` (HTTP/WS) folders. Modules talk to each other through **application services or domain events**, never by reaching into each other's tables.

## 1. Modules

```mermaid
flowchart TB
  subgraph core[apps/core]
    tenancy[tenancy<br/>tenants · members · roles · channel identities]
    conv[conversation<br/>threads · messages · streaming]
    agent[agent-runtime<br/>LLM loop · tools · context building]
    policy[policy<br/>risk tiers · autonomy rules · spend limits]
    approvals[approvals<br/>requests · decisions · resume]
    autonomy[autonomy<br/>schedules · triggers · check-in loop · tasks]
    calls[calls<br/>voice sessions · ringing · brain protocol]
    notify[notifications<br/>escalation ladder · push]
    memory[memory<br/>business facts · RAG · summaries]
    integ[integrations<br/>plugin tools · MCP clients · webhooks in]
    audit[audit<br/>append-only action log]
    onboarding[onboarding<br/>interview game · business profile · nudges]
    platform[platform<br/>adapter registry · config · flags · secrets · outbox]
  end
  conv --> agent
  calls --> agent
  autonomy --> agent
  agent --> policy
  policy --> approvals
  approvals --> notify
  notify --> calls
  agent --> memory
  agent --> integ
  agent --> audit
  approvals --> audit
  agent --> onboarding
  onboarding --> policy
  everything[all modules] -.-> platform
```

## 2. Data model (first cut)

```mermaid
erDiagram
  TENANT ||--o{ MEMBER : has
  MEMBER ||--o{ DEVICE : registers
  TENANT ||--o{ ADAPTER_BINDING : configures
  TENANT ||--o{ POLICY_RULE : sets
  TENANT ||--o{ THREAD : owns
  THREAD ||--o{ MESSAGE : contains
  TENANT ||--o{ TASK : runs
  TASK ||--o{ TOOL_CALL : performs
  TOOL_CALL ||--o| APPROVAL : may_require
  APPROVAL ||--o{ NOTIFICATION : escalates_via
  TENANT ||--o{ CALL_SESSION : has
  CALL_SESSION }o--|| MEMBER : with
  TENANT ||--o{ MEMORY_ITEM : knows
  TENANT ||--o{ AUDIT_EVENT : logs
  TENANT ||--o{ OUTBOX_EVENT : emits

  TENANT {
    uuid id
    text clerk_org_id
    text name
    jsonb settings
  }
  MEMBER {
    uuid id
    uuid tenant_id
    text clerk_user_id
    text role
    text locale
  }
  DEVICE {
    uuid id
    uuid member_id
    text platform
    text push_token
    text app_version
  }
  ADAPTER_BINDING {
    uuid id
    uuid tenant_id "NULL = system default"
    text port
    text adapter_id
    jsonb config
    jsonb secret_refs "pointers into SecretsPort"
    int priority "orders fallback chains"
    bool enabled
  }
  POLICY_RULE {
    uuid id
    uuid tenant_id
    text risk_tier
    text mode
    numeric spend_limit
    text currency
    text state "Proposed | Active | Retired"
  }
  TASK {
    uuid id
    uuid tenant_id
    text origin
    text state
    jsonb plan
  }
  TOOL_CALL {
    uuid id
    uuid task_id
    text tool_id
    text risk_tier
    jsonb input
    jsonb output
    text state
  }
  APPROVAL {
    uuid id
    uuid tool_call_id
    text state
    text decided_by
    text channel
    timestamptz expires_at
  }
  CALL_SESSION {
    uuid id
    uuid member_id
    text direction
    text room
    text state
    int duration_s
  }
  MEMORY_ITEM {
    uuid id
    uuid tenant_id
    text kind
    text content
    vector embedding
  }
  AUDIT_EVENT {
    bigint id
    uuid tenant_id
    text actor
    text action
    jsonb data
    timestamptz at
  }
```

**Multi-tenancy rules:**
- Every row carries `tenant_id`.
- A Prisma client extension injects `tenant_id` from the request scope (`TenantContext` via `AsyncLocalStorage`).
- Postgres row-level security is added before the public launch, as defense in depth.

## 3. Agent runtime

```mermaid
flowchart LR
  inp[Input<br/>chat msg · voice turn · trigger] --> ctx[Context builder<br/>tenant profile · memory · open tasks · policy summary]
  ctx --> loop[AI SDK tool loop<br/>LlmPort]
  loop -->|tool call| mw
  subgraph mw[Tool middleware chain]
    direction TB
    v[validate input] --> p[policy gate] --> b[budget / rate limit] --> a[audit] --> r[run tool]
  end
  mw -->|result| loop
  p -->|needs approval| susp[Suspend task<br/>create APPROVAL] --> esc[Escalate]
  loop --> out[Stream output<br/>text tokens → WS / brain protocol]
```

- **Model routing is part of the LLM binding:**
  - `voice` profile: a fast model (Haiku class) with short context. Its replies must start in under 1 second.
  - `chat` profile: Sonnet class.
  - `background` profile (planning, contracts, research): Opus class.
- **Voice rule:** a spoken turn never waits on a slow tool. Tools above a latency budget are turned into a background task. Friday says "I'm on it, I'll call you back", and the result comes back through the ringing flow.
- **Prompt caching:** the system prompt and tenant profile are kept stable and cached, so only the tail changes per turn.

## 4. Policy and autonomy

Every tool declares a risk tier, and each tenant maps tiers to modes:

| Tier | Examples | Default mode |
|---|---|---|
| `T0_READ` | check stock, read email, look up prices | `AUTO` |
| `T1_REVERSIBLE` | draft an email, create a calendar hold | `AUTO_NOTIFY` (act, then tell) |
| `T2_FINANCIAL` | place an order, pay an invoice | `ASK_ABOVE_LIMIT` (spend limit per tenant) |
| `T3_LEGAL_IRREVERSIBLE` | sign a contract, cancel a service, send money abroad | `ALWAYS_ASK` |

Autonomy sources, all of which create a `TASK`:
- **Schedules:** cron jobs per tenant, through `SchedulerPort`.
- **Triggers:** inbound webhooks and integration events (for example, low stock).
- **Check-in loop:** a periodic "review the business state" run with a background-profile model.

## 5. State machines

```mermaid
stateDiagram-v2
  direction LR
  state Approval {
    [*] --> Pending
    Pending --> Notified: escalation step sent
    Pending --> Approved: decided before first step
    Pending --> Rejected
    Notified --> Ringing: urgency high / no response
    Ringing --> Notified: missed call → next step
    Notified --> Approved
    Notified --> Rejected
    Ringing --> Confirming: "yes" on call (T2/T3)
    Pending --> Confirming: "yes" on a call the member started
    Notified --> Confirming: "yes" on a call the member started
    Ringing --> Approved: "yes" on call (T0/T1)
    Ringing --> Rejected: "no" on call
    Confirming --> Approved: confirmed on screen (device unlock)
    Confirming --> Rejected: cancelled on screen
    Confirming --> Notified: call ended unconfirmed
    Pending --> Expired: deadline
    Notified --> Expired
    Ringing --> Expired
    Confirming --> Expired
    Approved --> [*]
    Rejected --> [*]
    Expired --> [*]
  }
```

```mermaid
stateDiagram-v2
  direction LR
  state CallSession {
    [*] --> Created
    Created --> Ringing: push sent
    Ringing --> Connected: member accepted
    Ringing --> Missed: timeout 30s
    Ringing --> Declined
    Connected --> Ended
    Missed --> [*]
    Declined --> [*]
    Ended --> [*]
  }
```

**Voice can't approve money on its own.** Anyone holding the phone can say "yes". For `T2_FINANCIAL` and `T3_LEGAL_IRREVERSIBLE`, a spoken "yes" moves the approval to `Confirming`: the call screen shows the action ("Pay 640 JOD to Acme Supplies?") with a Confirm button behind the device's own unlock (Android `BiometricPrompt` with device-credential fallback). Friday says "Tap confirm on your screen" and stays on the line. A spoken "no" is always enough, because rejecting is the safe default. See ADR-0009.

A tap on Approve in the app or web is already a deliberate on-screen act, so it goes straight to `Approved`; the mobile app still asks for device unlock first when money is involved.

**Calls without a media server.** When no `MediaPort` adapter is bound, answering a call returns `mode: "browser"`. The client then speaks the brain protocol itself on `/brain` with the member's token (the web uses the browser's speech recognition and synthesis; the phone speaks replies and takes typed or tapped answers). Everything else, including `Confirming`, works the same as with LiveKit and the voice-worker.

The `Task` lifecycle follows the same pattern: `Queued → Running → WaitingApproval → Running → Done | Failed | Cancelled`. Transitions are the only way to change state. Each one emits a domain event through the outbox.

## 6. Escalation ladder (notification strategy)

The approval's urgency and the member's preferences decide which steps run:

1. In-app message on the WebSocket, if a client is connected.
2. Push notification (FCM) with Approve/Reject actions.
3. **Ring the device** with `RingPort`, so Friday calls and asks. T2/T3 approvals still need an on-screen confirmation during the call (§5).
4. Repeat for the next member with the required role.
5. Expire, and the default action is **do nothing**.

The ladder is a list of strategies driven by pg-boss delayed jobs, so it survives restarts.
