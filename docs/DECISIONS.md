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
