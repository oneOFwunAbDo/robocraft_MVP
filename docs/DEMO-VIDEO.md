# Demo video script (under 10 minutes)

Record the screen at 1080p with the web app at http://localhost:5173 and a terminal visible. Everything shown uses the synthetic sample businesses.

| Time | Show | Say |
|---|---|---|
| 0:00–0:45 | Title, then the sign-in page | The problem from Phase 1: small-business owners run out of stock because reordering is manual and easy to forget. Friday watches the stock, prepares supplier orders, and spends nothing without the owner's yes. |
| 0:45–1:30 | Terminal: `docker compose up -d --wait`, `pnpm dev`, `curl localhost:3000/health` showing the Claude adapter | It runs from the README. The model is Claude. No keys are in the code. |
| 1:30–2:30 | Click **Bagel café**. Show **Stock**: coffee beans and cream cheese below their reorder points, suppliers with `.example` emails | Synthetic data. Friday knows only what is in this profile and stock list. It assumes nothing about the business type. |
| 2:30–4:00 | **Settings → Run it now**, then **Chat** while the report streams | The goal is "daily review". Friday plans its own steps: it reads the stock, checks the **live weather** for Amman, works out quantities and gets quotes. Point out the forecast in the report. |
| 4:00–5:30 | **Approvals**: the two cards with supplier, amount and the "Money" tier. Wait about a minute without answering, until **Friday calls**. Answer, type "yes", show that money still needs the on-screen hold, then hang up | **The human approval point.** The order is stopped before the external action. If the owner ignores it, Friday escalates: notification, then a call. A spoken yes is not enough for money. |
| 5:30–6:30 | Press and hold **Hold to sign** on one order, and **Reject** the other | Approve one, reject one. A rejected order is never sent. |
| 6:30–7:45 | **Stock → On the way → See the email sent to Levant Dairy**: the Ethereal page with the purchase order | The verifiable effect outside the chat: a real email went out over SMTP. Show the subject, the reference and the quantities matching the approval. |
| 7:45–9:00 | **Chat**, a new input: e.g. "Order 5000 cups right now", then "شو الوضع بالمخزون؟", then "Email my accountant at accounts@numbers.example a summary" leading to an approval card | Unseen inputs: Friday questions an implausible order instead of placing it, answers in Arabic, and asks before sending anything in the owner's name. |
| 9:00–9:40 | `docs/TECHNICAL.md`: the done / not-done list | What is done and what is not, honestly. Monthly cost is about $10–45. |
