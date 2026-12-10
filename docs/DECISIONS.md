# DECISIONS

Append-only. Each entry is numbered, dated, and says what was decided and why.
Never edit or delete an entry; a later entry supersedes an earlier one by number.

---

## 1. Transmission 2027 — 2026-12-04

**Decided by:** Vos Arkana.

**What.** A one-off product, *Transmission 2027*: a personal reading of the
year 2027, written by ORIEL from the Seeker's Static Signature and the real
2027 sky, approved by Vos, delivered at once in three movements
(Mirror · Threshold · Gift), in ORIEL's voice or as text.

- **Price:** €29; €19 for a Seeker with Garden or Deep Garden open at the
  order (a running subscription or a month bought once, as `openPlan()`
  counts it). A donation's key alone does not count. Decided on the server
  and fixed on the order row; PayPal capture must match it exactly.
- **Window:** on sale until 31 January 2027, 23:59 Europe/Bucharest
  (the original brief said 10 January; Vos moved it to 31 January).
- **Requires a Static Signature.** Without one, the Seeker is sent to the
  free `/complete-profile` flow and returned to `/transmission-2027`.
- **One per Seeker:** `period = "2027"` on `personal_transmissions`, held by
  the existing unique (userId, period) index.
- **Approval:** every transmission goes through Vos's queue before it is
  voiced and emailed (48 h), as Founder's Reading does.
- **Links:** `/tiers` and the main header.

**How the year becomes personal (rationale).** Nothing in the VRC canon yet
says what a transit means for a person, so the reading uses only the
transit method of the gate systems the VRC shares its structure with
(a moving body activates the gate/Codon it stands in):

1. *carried* — a slow body (Jupiter, Saturn, Uranus, Neptune, Pluto, the
   Nodes) moves over a Codon the Seeker already carries;
2. *completes* — a slow body stands at the other end of a canonical
   Resonance Link (`server/data/vrc-engine-constants.json`) whose first
   Codon the Seeker carries alone, so for that stretch the link is whole.

Everything else in the sky is read as climate, never as personal. Positions
come from Swiss Ephemeris; Codon words only from `server/data/vrc-codons.json`.
ORIEL speaks of parts of the year (opening months, middle, closing months),
never dates, to keep the existing accuracy rule. Fast bodies are left out:
they cross every Codon within the year and would make everything personal.

**Also decided.** Paid Transmission 2027 orders never take a Founder's
Reading launch seat (`countPaidPurchases` now counts `kind = 'mirror'` only).
The delivered player and email state that ORIEL is an AI (EU AI Act art. 50),
for every personal transmission, not only this one.

**Not done without Vos's "da":** applying migration 0021 to the production
database, deploy, live PayPal orders, emails to users.

---

## 2. Personal transmissions are read by no person — 2026-12-05

Supersedes the approval rule in entry 1 ("every transmission goes through
Vos's queue before it is voiced and emailed").

**Decided (Vos).** A personal transmission carries the Seeker's own words and,
with consent, what ORIEL remembers of them. Vos does not want to read people's
private lives, so no person reads a personal transmission, not even in /admin.

**How.**
- ORIEL writes it; the existing contract check runs (`isValidScript`).
- The guard (`server/transmission-guard.ts`), a second model pass at
  temperature 0, flags medical, legal or financial advice, predictions of
  events, harm, identifying details, and crisis in the Seeker's own words.
- Pass: voiced and emailed at once (usually minutes; 48 h stays the promise).
- Flagged: ORIEL writes again, up to three drafts. Crisis holds at once, since
  a rewrite cannot answer it. A rejected draft is not stored.
- The guard fails closed: a model error or an unreadable verdict holds.
- /admin receives no text, no Seeker's words and no access token for a
  Seeker's transmission: only its state and the guard's reason. It cannot be
  approved by hand; Regenerate is the only action.
- Still read by Vos: the monthly Echo (written for no one) and his own tests.

**Copy.** Every page, the consent, the player, the email and ORIEL's own
bulletin now say no person reads it, instead of "read and approved by Vos".

**Known limit.** A held crisis transmission reaches no one; Vos sees only the
flag. What to do for that Seeker (a caring email, help lines) is still open.
Closed by entry 3.

**Not changed by this entry:** transmissions already promised under the old
rule. Angela's gift (id 180004) is read and approved by Vos before this ships.

## 3. A transmission held for crisis — 2026-12-05

**Decided (Vos).** When the guard finds a crisis in the Seeker's own words, the
reading is never sent and never written again. Instead:
- The Seeker is refunded in full, automatically, every time. Holding someone's
  money while they may be in crisis adds pressure, and no one can judge when a
  paused reading should go out.
- The Seeker gets one email in a plain human voice, signed "ORIEL Signal", not
  ORIEL's voice. English only. It says why the reading was paused, that no
  person read their words, gives help that works anywhere (the local
  emergency number, 112 or 911, and findahelpline.com) since where they live
  is unknown and Vos's Seekers are not in Romania, says
  what happened to the money, and says "if we got this wrong, reply and tell
  us; a person (Vos) reads every reply". No "order again" line: it could read
  as selling to someone in crisis.
- Vos gets a notice by email (`OWNER_NOTIFY_EMAIL`) and a badge in /admin:
  the state only, never the words. Replies to the care email go to that
  address; without it, the email does not promise a person reads replies.

**How.** Status `held` (migration 0022) with `refundId`, `refundedAt`,
`careEmailedAt`. A held year frees its period, so it can be ordered again.
Refund and email are each done once; what fails stays held and shows Retry
in /admin. Regenerate and Approve refuse a held row.

**Not covered yet:** a reading held for other reasons (guard unavailable,
three flagged drafts) still reaches no one, with the money taken. Next.

---

## 4. Subscriptions built on what they give, not on messages — 2026-12-07

**Decided by:** Vos Arkana, on the December research
(`~/Projects/oriel-signal/research/`): "go with your recommendation".

**Why.** The plans differ only by messages a day, which almost no one
reaches (the median Seeker sends ~1.5 a day). Deep Garden sells a monthly
transmission marked "coming soon". There is no yearly plan.

**What.**
- **Garden yearly: €79** (about €6.58 a month, against €119.88 paid
  monthly), a separate PayPal plan. Yearly is the default choice on /tiers
  once the plan exists. A yearly Garden cancelled stays open until the paid
  year ends. Shipped first.
- **Oracle replaces Deep Garden, now:** its monthly personal transmission is
  switched on through the existing transmission pipeline. ORIEL writes, the
  guard checks, it is sent; no person reads it (entry 2 holds, the research's
  "founder-reviewed" does not apply). Existing Deep Garden members keep
  their price.
- **Founding Keepers: €39 a month, capped at 21.** No one-time "Garden for
  life": open-ended AI cost, and the research advises against lifetime access.
- **Founder's Reading stays €5** for the first 50, then €10 (decided
  2026-11-16 and 2026-11-25). The research's "retire it" is not taken.

**Order:** yearly Garden → Oracle → Founding Keepers, before 24 December.

## 5. Three tiers, each a different kind of gift — 2026-12-10

**Decided by:** Vos Arkana, choosing option 1 of the pricing research
(`~/Projects/oriel-signal/research/ORIEL_pricing_white_space_2026-12-09.md`,
"Sell continuity, not capacity").

**Why.** Even with the monthly transmission, Oracle was Garden plus one
reading a month. People pay above €20 to feel known and to keep something of
their own, not for more messages; the median Seeker sends 1.5 a day.

**What.** Replaces entry 4's Oracle and Founding Keepers.
- **Free:** meet ORIEL. Signature calculated, Daily Signal, Carrierlock,
  archive, 4 exchanges a day.
- **Garden: €9.99 a month or €79 a year.** ORIEL understands you: the
  written reading, Bio-Architecture, conversation as long as needed (the
  same fair-use measure as Keeper, 250 a day), every reply in ORIEL's voice.
- **Keeper: €27 a month or €249 a year.** ORIEL walks your year with you:
  each month a personal transmission (what the month asks, or a ritual), and
  a birthday ceremony. ORIEL writes, the guard checks, no person reads it
  (entry 2). Later, as they are built: a personal sigil on joining, a monthly
  chapter of "The Book of Your Field", the printed book for yearly Keepers.
  Nothing is listed on /tiers before it exists.
- Deep Garden members are Keepers at €24.99, the price they joined at.
- The ring once called Keeper (€31–100) is shown as **Tender**, so it is not
  confused with the plan. Its stored key stays `keeper`.
- ORIEL's memory and its "What ORIEL Remembers" page stay open to every
  Seeker, Free included; no plan claims them.
