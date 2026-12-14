# Onboarding: "Friday's First Day"

Friday has to learn a lot about the owner and the business before it can be useful. A settings form with 60 fields would get abandoned. Friday gets that information through a **game**: it's the new hire on its first day, interviewing its new boss.

- **When it runs:** on the first call (voice), or in the app as quick cards.
- **If the owner skips it:** Friday picks it up later, a few questions at a time, at good moments.
- **What it produces:** a structured **Business Profile** and **proposed** policy rules. Nothing the game learns changes autonomy until the owner confirms it (Principle 6).

---

## 1. The concept

| Idea | How it shows up |
|---|---|
| **Friday is on probation** | Framing for the whole game: "First day on the job. Be gentle. Or don't, I can take it." |
| **Chapters** | Short themed rounds of 3–6 questions, about 1–2 minutes each. They can be played in any order after chapter 1. |
| **Trust meter** | A progress bar per chapter (the "XP"). It fills as profile slots are filled and confirmed. A full chapter earns a badge and a line like "Promoted from intern to slightly-less-intern." |
| **Mixed formats** | Open questions, this-or-that, sliders, multiple choice, and **scenarios** ("what would you want me to do if…"). The format changes every 2–3 questions so it never feels like a form. |
| **Always skippable** | Every question offers "skip" and "ask me later". Every chapter offers "pause". Skipping costs nothing and never earns a guilt-trip line. |
| **Humor dial** | The first question sets it: `off` · `light` · `full`. Friday follows it everywhere afterwards, including in Arabic. |

### Chapters

| # | Chapter | Fills | Example question (humor = full) |
|---|---|---|---|
| 1 | **"Who's the boss?"** (always first, short) | name, how to be addressed, language, humor level, tone | "What should I call you: boss, your first name, or Your Excellency? I'll pick one and pretend you chose it." |
| 2 | **"Show me around"** | business type, products/services, hours, location, team size, currency | "Describe your business in one sentence, like you're telling a taxi driver." |
| 3 | **"Follow the money"** | monthly spend, suppliers, payment methods, invoice habits | Slider: "How much can I spend without asking? Drag until it hurts a little." |
| 4 | **"What keeps you up at night?"** | pain points, goals, priorities for the next 3 months | "If I could make one problem disappear by Friday (hah), which one?" |
| 5 | **"Would you rather…"** (scenarios) | proposed `POLICY_RULE`s per risk tier | "A supplier raises prices by 8%. Do I: A) just pay, B) haggle, C) ask you, D) dramatically quit?" |
| 6 | **"When can I bother you?"** | quiet hours, escalation preferences, who else to ring, urgency thresholds | "It's 2 a.m. and the fridge broke. Ring you, text you, or let you sleep and handle it?" |
| 7 | **"Introduce me to your tools"** | email, calendar, banking, supplier systems → integration suggestions | "Where does your business actually live: spreadsheets, WhatsApp, a notebook, or your head?" |

Chapter 1 is required before Friday does any autonomous work. The rest are optional. Missing slots fall back to safe defaults (see §5).

### Sample first call (humor = full)

> **Friday:** Hi! I'm Friday, your new business partner. It's my first day, so I've got questions. About seven minutes of them. Want to do it now, or should I wait until you've had coffee?
> **Owner:** Now is fine.
> **Friday:** Great. First, how funny should I be? Zero, a little, or full stand-up?
> **Owner:** A little.
> **Friday:** Noted. Toning it down to "mildly amusing coworker." What should I call you?
> **Owner:** Ahmad.
> **Friday:** Nice to meet you, Ahmad. In one sentence, what does your business do?
> **Owner:** We sell and repair phones in Amman, two branches.
> **Friday:** Phones and repairs, two branches. Got it. Chapter one done, trust meter at 15%. Keep going, or save the rest for later?

---

## 2. Where it lives

A new `onboarding` module in `apps/core`. It doesn't touch the voice-worker: on a call it's just another agent-runtime context, so the worker stays thin.

```mermaid
flowchart LR
  conv[conversation] --> agent[agent-runtime]
  calls[calls] --> agent
  agent -->|profile.* tools| onb[onboarding<br/>question bank · progress · nudges]
  onb --> profile[(BUSINESS_PROFILE slots)]
  onb -->|proposed rules| policy[policy]
  onb --> sched[SchedulerPort<br/>nudge jobs]
  agent -->|context builder reads| profile
```

- **The LLM runs the conversation; the question bank steers it.** The context builder adds an "interview brief" to the prompt: the current chapter, the next 2–3 unfilled slots, the humor level, and the format to use. The model phrases the question naturally and handles tangents.
- **Answers are recorded through tools**, never parsed out of free text afterwards:
  - `profile.record({slot, value, confidence})`: an internal tool with no external effect (it only writes Friday's own notes about the tenant), so it always runs as `AUTO` and is audited.
  - `profile.confirm({slots})`: Friday reads back what it understood ("So: phone sales and repairs, two branches, Amman, JOD. Right?").
  - `policy.proposeRule({tier, mode, limit})`: creates a **proposed** rule only. See §5.
  - `onboarding.skip({question | chapter, until?})` and `onboarding.pause()`.
- **Prompt caching:** profile updates are applied to the cached tenant profile at the end of a chapter, not after every answer, so the cache isn't invalidated on every turn.

## 3. Question bank

The question bank is **data, not prompts**. It lives in `packages/contracts` so web, mobile and core share one typed definition, and plugins can add questions. A supplier-integration plugin, for example, can ask about delivery days.

```ts
// illustrative shape only
defineQuestion({
  id: 'money.autoSpendLimit',
  chapter: 'follow-the-money',
  slot: 'policy.T2.spendLimit',            // the profile slot this fills
  value: z.object({ amount: z.number().nonnegative(), currency: Currency }),
  formats: ['slider', 'voice-open'],       // voice-open: asked in a call
  importance: 'high',                       // feeds just-in-time asking (§4)
  dependsOn: ['business.currency'],
  copy: {
    en: { light: 'How much can I spend without checking with you?',
          full:  'How much can I spend without asking? Drag until it hurts a little.' },
    ar: { light: '…', full: '…' },          // written by a native speaker, not machine-translated
  },
  followUp: (v) => v.amount === 0 ? 'money.whyZero' : undefined,
});
```

- Jokes are **pre-written per question and humor level**, with the LLM allowed to riff lightly around them. That keeps the humor consistent, reviewable, and safe in both languages.
- Each member role gets its own question set. The owner gets all chapters; staff members get a short chapter 1 and 6.

## 4. Skipped at first? "Unfinished business"

If the owner skips the game or pauses it, Friday doesn't nag. It fits the remaining questions in at moments when they're welcome.

| Trigger | What Friday does | Limit |
|---|---|---|
| **Just-in-time** | A task needs a missing slot. "I'm about to reorder screen protectors, but I don't know your spending limit. Quick one: how much can I spend without asking?" | Always allowed: the answer unblocks real work |
| **After a win** | Right after a completed task or a good report. "Order placed. While you're smiling, one quick question?" | 1 per day |
| **Daily 3** | An optional card in the app: three quick this-or-that questions, about 30 seconds | Shown at most once a day; hidden after 3 ignores |
| **Call tail** | At the end of a call the owner started, if it was short and calm. "Got 60 seconds for two questions?" | Only if the owner said yes before |
| **"Ask me anything"** | The owner opens the game from settings or says "let's continue the interview" | Unlimited |

**Never asks during:** escalation calls, urgent approvals, quiet hours, or within 2 hours of a rejected nudge.

**Backoff:** every ignored nudge doubles the gap before the next one (1 → 2 → 4 → 8 days, capped at 14). Only just-in-time questions bypass the backoff, because they unblock a real task.

Nudges are pg-boss delayed jobs through `SchedulerPort`, so they survive restarts. They follow the same pattern as the escalation ladder.

## 5. Safety: the game proposes, the owner decides

Answers that affect autonomy, money or contact rules never take effect directly from a joke-filled conversation.

1. Scenario answers (chapter 5) and spend limits (chapter 3) create `POLICY_RULE`s in state **`Proposed`**.
2. At the end of the chapter, the app shows a plain, joke-free **summary screen**: "Here's what I understood. Friday may spend up to 200 JOD per order without asking. ✅ Confirm / ✏️ Edit."
3. Only a confirmation in the app, from a member with the right role, makes a rule `Active`. Answers given by voice are always confirmed in the app, because anyone holding the phone can talk. This is the same rule as voice approvals ([domain.md §5](domain.md#5-state-machines), ADR-0009).
4. Until confirmed, the safe defaults from [domain.md §4](domain.md#4-policy-and-autonomy) apply: T2 and T3 always ask.

Every recorded slot and rule change is written to `audit` with its source (`voice`, `chat`, `card`, `inferred`).

## 6. Data model

```mermaid
erDiagram
  TENANT ||--o{ PROFILE_SLOT : knows
  MEMBER ||--o{ PROFILE_SLOT : answered
  MEMBER ||--|| ONBOARDING_PROGRESS : has
  MEMBER ||--o{ QUESTION_LOG : was_asked
  POLICY_RULE }o--o| PROFILE_SLOT : proposed_from

  PROFILE_SLOT {
    uuid id
    uuid tenant_id
    uuid member_id
    text key
    jsonb value
    text source
    real confidence
    timestamptz confirmed_at
  }
  ONBOARDING_PROGRESS {
    uuid member_id
    text state
    text humor_level
    jsonb chapters
    int trust_xp
    timestamptz paused_at
    timestamptz next_nudge_at
    int ignored_nudges
  }
  QUESTION_LOG {
    bigint id
    uuid member_id
    text question_id
    text channel
    text outcome
    timestamptz at
  }
```

- `PROFILE_SLOT.key` matches the question's `slot`. One slot can be filled by several questions, or inferred from activity (for example, the currency from the first invoice). An inferred value has a lower `confidence` and gets confirmed later.
- `QUESTION_LOG` (outcomes: `answered`, `skipped`, `deferred`, `ignored`) stops Friday asking the same thing twice and drives the backoff.
- `POLICY_RULE.state` (`Proposed | Active | Retired`) is defined in [domain.md §2](domain.md#2-data-model-first-cut).

## 7. State machine

```mermaid
stateDiagram-v2
  direction LR
  state Onboarding {
    [*] --> NotStarted
    NotStarted --> InProgress: first call / app opened
    NotStarted --> Deferred: "later"
    InProgress --> Paused: pause / hang up
    Paused --> InProgress: resumed (any trigger in §4)
    Deferred --> InProgress: resumed
    InProgress --> Essentials: chapter 1 done
    Essentials --> InProgress: next chapter
    Essentials --> Paused
    InProgress --> Completed: all chapters done
    Completed --> [*]
  }
```

`Essentials` means chapter 1 is done and Friday is allowed to start working. `Completed` isn't permanent: when a plugin adds new questions, the member drops back to `Paused` with only the new questions open.

## 8. First-call flow

```mermaid
sequenceDiagram
  autonumber
  participant M as Mobile app
  participant Co as core · calls
  participant A as agent-runtime
  participant O as onboarding
  participant W as voice-worker
  M->>Co: POST /calls (first ever call)
  Co->>O: progress(member) → NotStarted
  O-->>Co: interview brief (chapter 1, slots, humor=unknown)
  Co->>A: start session with onboarding context
  loop each answer
    W->>Co: brain.turn {text}
    Co->>A: HandleVoiceTurn
    A->>O: profile.record(slot, value)
    A-->>W: brain.delta (next question, with a joke)
  end
  alt owner hangs up early
    Co->>O: pause → schedule nudge (§4)
  else chapter finished
    O->>M: push "Confirm what Friday learned" (summary screen, §5)
  end
```

## 9. Testing

- **Question bank:** a unit test validates every question. It checks the schema, that `dependsOn` points to real slots, that every humor level has copy in both languages, and that there are no cycles in `followUp`.
- **Nudge policy:** unit tests for the backoff, quiet hours, "never during escalation", and daily caps, using a fake clock.
- **Voice e2e:** a scripted brain-protocol client plays a whole first call with a fake LLM. It covers hang-up mid-chapter, resume, and skip.
- **Safety:** an API e2e test checks that a spend limit spoken on a call stays `Proposed` until it's confirmed in the app.
