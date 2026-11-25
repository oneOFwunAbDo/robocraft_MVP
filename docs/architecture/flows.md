# Key Flows

## 1. Chat turn (app or web)

```mermaid
sequenceDiagram
  autonumber
  participant C as Client (app/web)
  participant G as core · WS gateway
  participant A as core · agent-runtime
  participant L as LlmPort (Claude)
  participant T as Tool middleware
  C->>G: message.send {threadId, text} (Clerk JWT)
  G->>A: HandleMessage(tenant, member, text)
  A->>L: streamText(context, tools)
  loop streaming
    L-->>A: token / tool-call
    A->>T: run tool (validate → policy → audit)
    T-->>A: result or SUSPENDED(approvalId)
    A-->>G: message.delta
    G-->>C: message.delta
  end
  A-->>G: message.done
```

## 2. Voice turn (in-app call, owner calls Friday)

```mermaid
sequenceDiagram
  autonumber
  participant M as Mobile app
  participant Co as core · calls
  participant LK as LiveKit room
  participant W as voice-worker
  participant A as core · agent-runtime
  M->>Co: POST /calls (start)
  Co->>LK: create room, dispatch agent (metadata: tenant, member, adapter bindings)
  Co-->>M: {room, token}
  M->>LK: join (WebRTC)
  W->>LK: join
  W->>Co: brain.open {callSessionId} (WSS, service token)
  loop each turn
    M-->>LK: audio
    LK-->>W: audio → STT (Deepgram) → end-of-turn detector
    W->>Co: brain.turn {text, lang}
    Co->>A: HandleVoiceTurn (voice profile)
    A-->>Co: token stream
    Co-->>W: brain.delta …
    W->>LK: TTS audio (streamed as tokens arrive)
    Note over W,Co: user interrupts → W sends brain.cancel, Co aborts the LLM stream
  end
```

**Brain protocol** (in `packages/contracts`, versioned):
- Worker → core: `brain.open`, `brain.turn`, `brain.cancel`, `brain.close`.
- Core → worker: `brain.delta`, `brain.done`, `brain.action` (for example `hangup` or `transfer`), `brain.error`.

Because the worker speaks only this protocol, replacing LiveKit with another media stack is just another worker.

## 3. "Friday calls me" (ringing an Android device, no PSTN)

```mermaid
sequenceDiagram
  autonumber
  participant Ap as core · approvals
  participant R as RingPort (livekit-app-ring)
  participant P as PushPort (FCM)
  participant D as Android app (killed / locked)
  participant LK as LiveKit
  participant W as voice-worker
  Ap->>R: ring(member, reason, approvalId)
  R->>LK: create room + member token, dispatch agent with call context
  R->>P: high-priority data message {callSessionId, room, token, caller:"Friday"}
  P-->>D: FCM wakes app
  D->>D: ConnectionService (self-managed) → full-screen incoming call UI
  alt accepted
    D->>LK: join room
    W->>LK: join, speaks first ("Hi, I need your OK on …")
    Note over W,Ap: approvals.decide: "no" → Rejected. "yes" on T2/T3 → Confirming
    D->>Ap: on-screen Confirm behind device unlock → Approved
  else timeout 30s / declined
    R->>Ap: CallMissed → escalation ladder continues (push + chat message)
  end
```

**Android requirements, handled in the app's onboarding checklist:**
- `MANAGE_OWN_CALLS` plus a self-managed `ConnectionService`.
- `POST_NOTIFICATIONS`.
- `USE_FULL_SCREEN_INTENT`: check `canUseFullScreenIntent()` and deep-link to Settings if it's off.
- Ask the user to exempt the app from battery optimisation, and to allow Autostart on Xiaomi and similar phones.
- Devices without Google Play Services (newer Huawei): `PushPort` falls back to the `unifiedpush` adapter, or to a foreground-service socket.

## 4. Autonomous action with approval

```mermaid
sequenceDiagram
  autonumber
  participant S as SchedulerPort (pg-boss)
  participant Au as core · autonomy
  participant A as agent-runtime
  participant Po as policy
  participant Ap as approvals
  participant N as notifications
  S->>Au: tick: daily-inventory-review(tenant)
  Au->>A: run Task (background profile)
  A->>Po: tool supplier.placeOrder (T2, $640)
  Po-->>A: ASK (limit $300)
  A->>Ap: create Approval, Task → WaitingApproval
  Ap->>N: escalate (push → ring)
  N-->>Ap: "yes" by voice → Confirming
  N-->>Ap: confirmed on call screen (device unlock) → Approved
  Ap->>Au: ApprovalGranted event (outbox)
  Au->>A: resume Task
  A->>A: run tool → audit → notify "Order placed"
```
