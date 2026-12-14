# Friday: technical description

Team Ice&Fire · Track: Small & Medium Enterprises · RoboCraft 2.0.0, Phase 2

Friday is an AI business partner for small businesses. It checks the stock list on a schedule, works out what is running low, prepares supplier orders, and sends them only after the owner approves.

## Architecture

```
 Web app (TanStack Start)       Android app (Expo)
        │  REST + WebSocket (chat, approvals, calls)
        ▼
 Core (NestJS modular monolith, TypeScript)
  ├─ Agent runtime: plans with Claude, calls tools in a loop
  ├─ Tool pipeline: every tool call → policy gate → audit
  ├─ Policy (risk tiers T0–T3, owner rules) and approvals (escalation ladder: app → push → call)
  ├─ Inventory (stock list, purchase orders), onboarding, autonomy (scheduled reviews)
  └─ Ports + plugins: each external service is an adapter behind a port
        │
        ├─ PostgreSQL 18 (Prisma): all records and the audit log
        └─ pg-boss queue: scheduled reviews, background tasks, escalation timers
```

The core never names a vendor. Plugins register adapters (for example `MailPort`, `SupplierPort`, `LlmPort`) and tools. The composition root binds them from configuration, so a business can swap SMTP for another channel without touching the agent.

## How the agent works

1. **Goal**: the owner writes or says one in chat or on a call, or the scheduled daily review starts one.
2. **Planning**: Claude gets the goal, the business profile (only what the owner said in onboarding; unknowns are stated as unknown), a stock summary and the tool list. It decides the steps itself: read the stock list, check the weather, get quotes, place orders, report.
3. **Policy gate**: before any tool runs, the gate classifies the call by risk tier and the owner's rules:
   - T0 reads run on their own.
   - T1 reversible changes run, and the owner is told.
   - Messages sent in the owner's name ask first by default.
   - Money (T2) and irreversible actions (T3) ask, unless the owner confirmed a spending limit.
4. **Execution and audit**: approved calls run, and every call, decision and result goes to the audit log.

## External tools (all real calls)

| Tool | Service | Role |
|---|---|---|
| `supplier.placeOrder` | SMTP email (Nodemailer). With no SMTP server set, an **Ethereal** test mailbox | Emails the purchase order to the supplier. The order is checkable: each email has a public link, shown in chat and on the Stock screen |
| `mail.send` | Same SMTP / Ethereal | Any email in the business's name (accountant, customer) |
| `context.weather` | **Open-Meteo** geocoding + forecast API | Forecast for the business's own city: demand for perishables, deliveries |
| `context.exchangeRate` | **ExchangeRate-API** open endpoint | Supplier quotes in another currency |
| Model | **Anthropic Claude**, through the Claude Code CLI or the Claude API | Planning, tool choice, writing |
| Computer use (Windows only, optional) | Chrome via Playwright/CDP, Windows UI Automation | Browser (including fields inside iframes), WhatsApp Web, Gmail, Discord, desktop apps, voice notes |
| `whatsapp.inbox`, `email.inbox`, `email.read`, `discord.inbox`, `discord.read`, `discord.send` | WhatsApp Web, Gmail, Discord in Friday's Chrome | Read unread chats, emails and Discord mentions; read and post in Discord channels |
| `browser.signIn`, `browser.pay` | Friday's Chrome + the encrypted vault | Fill a saved login or card straight into the page. The model never sees the secret; payments wait for the owner's hold-to-sign |
| `routine.create` | pg-boss schedules | "Every weekday at 8:30 send me a stock summary on WhatsApp", one-off reminders |
| `inbox.watch` | pg-boss schedule + the inbox tools | The message listener: checks unread WhatsApp and Gmail, and Discord mentions, every 5, 15 or 60 minutes; only new messages start a model call |
| Voice calls | **LiveKit** rooms with LiveKit Inference (**Deepgram** speech-to-text, **Cartesia** text-to-speech) | Real two-way calls. The voice worker hands each turn to core, so a call has the same tools, memory and approvals as chat |

Internal tools read and edit Friday's own records: `inventory.check`, `inventory.upsertItems`, `inventory.receive`, `supplier.quote` and `supplier.listOrders`. The weather and exchange-rate tools return live data, never canned results.

## Model

Claude, with three profiles:
- **Haiku** for voice turns (latency).
- **Sonnet** for chat.
- **Opus** for background work such as the daily review (planning quality).

We chose Claude for reliable tool use, long instructions and good Arabic (Jordanian dialect included). The same code runs on the Claude Code CLI (a developer login, no key) or the Claude API (`ANTHROPIC_API_KEY`). An offline demo model exists only for automated tests and offline rehearsal. It is not used for judging.

## Human approval point

Approval sits in the core tool middleware (`ToolPipeline`), immediately before the external write. An action that needs approval is paused, not dropped. The owner sees:
- the action in plain words, e.g. "Order 11 tub of Cream cheese (2 kg tub) from Levant Dairy for 104.5 JOD";
- the amount and the risk tier;
- the expiry time.

Where it shows up:
- The **Approvals** screen, where money is signed by press-and-hold.
- If unanswered: a notification, then **Friday calls the owner** on the web or the Android app.

On a call, a spoken "yes" for money is not enough: it must be confirmed on screen (biometric on Android). Rejection, expiry or silence means no action.

## What is done, and what is not

**Done and working**
- The agent loop with real tools.
- Per-business stock list and purchase orders, with orders emailed to suppliers.
- Live weather and exchange rates.
- Policy tiers with owner-confirmed rules.
- Approvals with the escalation ladder: in-app, push, then a call.
- Voice calls over LiveKit (Deepgram listens, Cartesia speaks, core is the brain), with barge-in and live captions. Without LiveKit keys, calls fall back to the browser's own speech.
- Routines and reminders on the owner's schedule, delivered to chat or the owner's own WhatsApp, email or Discord.
- A message listener for WhatsApp, Gmail and Discord mentions that follows the owner's rules for new messages.
- An encrypted vault (AES-256-GCM) for cards and logins, filled into pages without the model seeing them.
- Messages to the owner's own addresses go without approval; anything to anyone else still asks.
- Onboarding cards in English and Arabic.
- Scheduled daily review.
- Audit log.
- A dark web app built with shadcn/ui.
- Windows computer use (browser, WhatsApp Web, Gmail, Discord, webmail, desktop).
- Unit tests, database integration tests and browser end-to-end tests.

**Not done yet**
- A completed card payment on a live checkout: the test-card run reached Pay on Stripe's demo page, which never confirms.
- Two-way voice on Android: Friday speaks, but the owner types.
- The Android redesign.
- Clerk sign-in (a development sign-in is used).
- pgvector memory.
- WhatsApp Cloud API: WhatsApp works only through WhatsApp Web on Windows.
- Hosted deployment.

## Estimated monthly cost (one business)

| Item | Estimate |
|---|---|
| Claude API (daily review + chat; prompt caching) | $5–15 |
| Database (managed Postgres starter tier) | $0–20 |
| Email (SMTP via the business's own mailbox, or a transactional provider's free tier) | $0 |
| Weather and exchange rates (free tiers, no key) | $0 |
| Hosting (one small container) | $5–7 |
| **Total** | **≈ $10–45 per month** |

Voice calls are extra and scale with call minutes (LiveKit Cloud plus the speech models it bills for). The message listener costs nothing while the inbox is quiet: checking runs no model call.
