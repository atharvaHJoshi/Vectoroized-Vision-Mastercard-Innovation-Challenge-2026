# SovereignGuard — Architecture Walkthrough

A from-scratch, code-grounded explanation of the repository: the problem it exists to
solve, the invariant that makes its results honest, and every module in dependency
order with the mechanism it actually implements.

This document is descriptive, not aspirational. Where the implementation is redundant,
disabled, or structurally limited, that is stated rather than smoothed over.

---

## Contents

1. [The problem](#1-the-problem)
2. [Repository map and reading order](#2-repository-map-and-reading-order)
3. [The data contract — `schema.py`](#3-the-data-contract--schemappy)
4. [Reproducibility and configuration](#4-reproducibility-and-configuration)
5. [The synthetic world — `generators/population.py`](#5-the-synthetic-world--generatorspopulationpy)
6. [Legitimate traffic — `generators/transactions.py`](#6-legitimate-traffic--generatorstransactionspy)
7. [Features — `features.py`](#7-features--featurespy)
8. [The attack knowledge base](#8-the-attack-knowledge-base)
9. [The Red Team](#9-the-red-team)
10. [Detection — `detection.py`](#10-detection--detectionpy)
11. [The ML core — numpy from scratch](#11-the-ml-core--numpy-from-scratch)
12. [Honest evaluation — `evaluation/metrics.py`](#12-honest-evaluation--evaluationmetricspy)
13. [Explainability — `ml/treeshap.py`](#13-explainability--mltreeshapppy)
14. [Risk decision layer — `risk.py`](#14-risk-decision-layer--riskpy)
15. [Gap analysis — `evaluation/gap_analysis.py`](#15-gap-analysis--evaluationgap_analysispy)
16. [The adversarial generator](#16-the-adversarial-generator)
17. [The pipeline — `pipeline.py`](#17-the-pipeline--pipelinepy)
18. [API, snapshot, store, dashboard](#18-api-snapshot-store-dashboard)
19. [CLI — `sg.py`](#19-cli--sgpy)
20. [The six experiments](#20-the-six-experiments)
21. [Verification and tests](#21-verification-and-tests)
22. [End-to-end: `python sg.py demo`](#22-end-to-end-python-sgpydemo)
23. [Why the design is defensible](#23-why-the-design-is-defensible)
24. [Known limitations, stated plainly](#24-known-limitations-stated-plainly)
25. [One-paragraph summary](#25-one-paragraph-summary)

---

## 1. The problem

Conventional fraud detection is **reactive**:

- a model is trained on historical fraud,
- rules are written after an attack has already been observed,
- the defence is improved once attackers have already found the weakness.

Generative AI breaks that economics. The marginal cost of producing a *new variant* of
a scam has collapsed. A criminal does not need a new script; they need a new prompt. So
a detector validated on last year's fraud distribution is being measured against a
threat that no longer exists in that shape.

SovereignGuard is not "another fraud classifier". It is a **stress-testing laboratory**.
It builds a synthetic payment world, trains a detector on it, then *attacks that
specific detector*, diagnoses **why** the misses happened, generates harder attacks
aimed at that diagnosis, retrains, and **retests on attacks the retrained model has
never seen**.

```
IDENTIFY → GENERATE → ATTACK → DETECT → EXPLAIN → ADAPT → RETEST
```

The thing that makes this scientifically interesting is not the loop. It is that the
loop is **trivially easy to fake**, and the codebase spends a lot of effort refusing to
fake it (see [§17.4](#174-adversarial_loop--the-headline-experiment) and [§24](#24-known-limitations-stated-plainly)).

---

## 2. Repository map and reading order

```
sg.py                         CLI dispatcher
sovereignguard/
  config.py                   every tunable: personas, merchants, cities, scales, risk bands
  schema.py                   event / feature / label contracts + import-time leakage guard
  rng.py                      named RNG substreams so one seed reproduces everything
  features.py                 83 causal behavioural features
  detection.py                temporal grouped splits, Detector, training
  risk.py                     probability -> 0-100 score -> band -> action
  taxonomy.py + data/attack_taxonomy.json   the 7-family knowledge base
  pipeline.py                 build_world / train_baseline / diagnose / adversarial_loop
  snapshot.py                 persist a built world + trained detector for fast boot
  store.py                    SQLite persistence (PostgreSQL DDL included)
  generators/
    population.py             customers, merchants, devices
    transactions.py           legitimate traffic simulator
    attacks.py                Knobs, VictimContext, shared event helpers
    families.py               the 7 attack generators
    redteam.py                orchestration, diversity measurement, merge_world
    adversarial.py            gap-directed knobs + black-box evasion search
  ml/
    tree.py                   histogram binning + one tree builder
    models.py                 GBDT + Random Forest
    treeshap.py               exact path-dependent TreeSHAP + brute-force reference
  evaluation/
    metrics.py                ROC/PR AUC, threshold-at-FPR, per-group, bootstrap CI
    gap_analysis.py           10 evasion hypotheses, lift/attribution
  api/server.py               stdlib http.server REST API + SSE + static host
frontend/                     Next.js 14 dashboard (9 views in one shell)
experiments/run_all.py        the six measured experiments
verify.py                     14 asserting end-to-end stages
tests/                        90+ tests, runnable without pytest
```

If you want to understand the system in one pass, read in this order:

`schema.py` → `features.py` → `generators/population.py` → `generators/transactions.py`
→ `generators/attacks.py` → `generators/families.py` → `ml/tree.py` → `ml/models.py`
→ `detection.py` → `evaluation/metrics.py` → `evaluation/gap_analysis.py`
→ `generators/adversarial.py` → `pipeline.py` → `api/server.py` → `frontend/`.

---

## 3. The data contract — `schema.py`

Everything downstream depends on one rule, stated in the module docstring:

> **EVENT COLUMNS are produced by the generators. FEATURE COLUMNS are derived from
> event columns. The model may ONLY see FEATURE COLUMNS.**

Three column families:

| Family | Contents |
|---|---|
| `EVENT_COLUMNS` (30) | what a payment switch would emit: `transaction_id`, `customer_id`, `merchant_id`, `timestamp`, `amount`, method/channel/type, device, city/lat/lon, beneficiary, `auth_result`, session context (`password_changed_recently`, `failed_logins_1h`, `typing_cadence_dev`, `ip_asn_type`, `is_new_beneficiary`, `sim_swapped_recently`, `inbound_call_active`, `payment_link_referred`), … |
| `LABEL_COLUMNS` (7) | `fraud_label`, `attack_type`, `attack_id`, `attack_stage`, `difficulty`, `generator`, `campaign_id` |
| `FEATURE_COLUMNS` (83) | the model contract, ordered and stable |

The file ends with two guards that run **at import time**:

```python
FORBIDDEN_IN_FEATURES = set(LABEL_COLUMNS)
_leak = FORBIDDEN_IN_FEATURES & set(FEATURE_COLUMNS)
if _leak:
    raise RuntimeError(f"Label leakage in FEATURE_COLUMNS: {_leak}")
```

and every feature must carry a human-readable `FEATURE_LABELS` entry, because the
explanation layer needs names like "Amount vs. customer's normal amount", not `f37`.

This is the cheapest possible injection point for the project's central invariant:
**you cannot accidentally train on the answer**, because the answer is a different
column family and the intersection is asserted empty.

---

## 4. Reproducibility and configuration

### 4.1 One seed, many independent streams (`rng.py`)

```python
h = hashlib.blake2b(name.encode(), digest_size=8).digest()
offset = int.from_bytes(h, "big") % (2**31)
return np.random.default_rng(seed + offset)
```

This matters more than it looks. If all modules shared one RNG, adding a customer field
would perturb the traffic stream, the attack stream, and every downstream metric. Named
substreams mean **adding a stage never changes the draws of existing stages**, so
experiments stay comparable across code changes.

### 4.2 Scale profiles (`config.py`)

```python
"nano": ScaleProfile("nano", 300, 200, 21, 80)
"tiny": ScaleProfile("tiny", 400, 300, 30, 120)
"demo": ScaleProfile("demo", 2_000, 1_200, 45, 400)
"large": ScaleProfile("large", 10_000, 4_000, 60, 1_200)
"full": ScaleProfile("full", 100_000, 20_000, 90, 4_000)
```

(the tuple is customers, merchants, days, attack scenarios). Default scale is `demo`,
default seed `20260823`, target false-positive budget `0.010` (overridable with
`SG_TARGET_FPR`).

`nano` exists deliberately: small enough to run the whole suite in minutes, but sized so
the test window still holds ~100+ fraud events. Below that, per-segment recall is
sampling noise.

### 4.3 Personas

Seven behavioural profiles (`STUDENT`, `YOUNG_PROFESSIONAL`, `FAMILY`, `SENIOR`,
`GIG_WORKER`, `SMALL_BUSINESS`, `HIGH_NET_WORTH`), each carrying:

- lognormal amount parameters (`amount_mu`, `amount_sigma`),
- transaction rate (`txns_per_day`),
- account-age range, device-count range,
- payment-method weights,
- category affinities,
- `night_activity`, `travel_propensity`, `new_merchant_rate`, `device_change_rate`,
  `transfer_share`.

These are not decoration. They *are* the legitimate distribution, and therefore the
false-positive problem.

### 4.4 Merchant categories and geography

Fourteen categories with base ticket size, ticket sigma, intrinsic risk, card-not-present
share, and peak hours:

```python
CategorySpec("FOOD", 0.14, 5.85, 0.62, 0.10, 0.55, (12,13,19,20,21))
CategorySpec("CRYPTO_GATEWAY", 0.01, 8.20, 1.25, 0.72, 1.00, (0,1,21,22,23))
```

Twenty cities with real lat/lon and population weights. Distances drive
`distance_from_home_km`, `implied_speed_kmh`, and the impossible-travel signal. Four are
marked `HIGH_RISK_LOCATIONS` (Dubai, Singapore, Guwahati, Lucknow) — cheap hosting /
mule geography.

### 4.5 The single most important design choice

```python
LEGIT_EVENT_RATES = {
    "password_change_per_year": 0.85,
    "profile_change_per_year": 1.6,
    "new_beneficiary_per_year": 5.2,
    "failed_login_burst_per_year": 3.1,
    "large_purchase_share": 0.021,
    "device_reinstall_per_year": 1.4,
}
```

**Honest customers do suspicious things.** Real people change phones, travel, add payees,
mistype passwords, and occasionally buy something 12x their normal amount. If any of
these rates were zero, the corresponding flag (`is_new_device`, `is_new_beneficiary`,
`is_new_city`) would become a **perfect fraud oracle**: recall would hit 100% and every
reported number would be meaningless. `test_legitimate_traffic_has_low_but_nonzero_risk_events`
asserts this.

---

## 5. The synthetic world — `generators/population.py`

### 5.1 Customers

Per customer:

- persona sampled by weight,
- age sampled in the persona's range,
- home city sampled by population weight,
- **per-customer amount profile** jittered around the persona's
  (`mu = p.amount_mu + N(0, 0.28)`), so two students still differ from each other,
- account age drawn with `Beta(1.7, 2.3)` skew toward newer accounts,
- **12% of customers forced into 5–200 day old accounts**,
- `txns_per_day` drawn from a Gamma with the persona's mean,
- KYC level derived from account age + persona affluence,
- credit limit `median_amount x U(14,55)`, clipped.

The 12% recent-signup injection is a **leakage fix**, documented inline:

> Without these genuinely-new accounts, every young account in the dataset is a
> fabricated identity, and `account_age_days` plus `digital_footprint_days` become
> near-perfect oracles for `SYNTHETIC_IDENTITY` (measured at AUC 0.99+). Recent honest
> signups are what force the model to distinguish "new" from "fake".

Identity quality is drawn from **wide** Betas:

```python
identity_doc_score      = clip(Beta(4.0, 2.2), 0.05, 1.0)
contactability_score    = clip(Beta(3.5, 2.4), 0.02, 1.0)
digital_footprint_days  = account_age * U(1.3, 5.0) + 30
```

The long left tail is intentional: real portfolios contain recent migrants, young
adults, and hurried onboardings with poor document scans. A tight distribution would
make synthetic-identity detection artificially easy.

### 5.2 Merchants

Category sampled by weight; size follows a Pareto power law; `daily_volume` scales with
size; age from `Gamma(2.1, 520)`; chargeback rate rises with intrinsic category risk and
falls with age; name generated from category word lists and prefixes. Every merchant gets
an `onboarded_via` channel (`BRANCH` / `SELF_SERVE` / `AGGREGATOR` / `PARTNER`).

### 5.3 Devices

1–4 devices per customer, OS/class distributions, `first_seen_day` (primary device at 0,
others somewhere in the account's life), `is_rooted` at 2.6% (genuine users root phones
too), reputation `Beta(7.5, 1.7)` (mean ~0.80).

The device reputation distribution is load-bearing:
`generators/redteam.py::merge_world` must register attacker-created devices from
**exactly this distribution** or the registration event leaks the label ([§9.5](#95-merge_world-and-the-device-leak)).

---

## 6. Legitimate traffic — `generators/transactions.py`

This is the module that decides whether the whole project is meaningful. Four design
decisions carry most of the realism.

### 6.1 Amounts blend customer and merchant

```python
sig = sqrt(cust.amount_sigma**2 * 0.6 + m_sig[mi]**2 * 0.4)
mu  = 0.62 * log(cust.median_amount) + 0.38 * log(m_median[mi])
amount = exp(mu + sig * Z)
```

A student buying groceries and a business owner buying groceries produce different
amounts at the same merchant; the same customer at a cinema and at a travel agent
produces different amounts. Without this, `amount_ratio_customer_median` would be noise
or a trivial separator.

On top of that, `large_purchase_share = 0.021` multiplies 2.1% of transactions by
5–18x, so the tails overlap fraud.

### 6.2 Habits, not uniform sampling

Each customer gets:

- a **favourite merchant basket** (`Gamma(4, 3.2)` merchants, 5–40, sampled through
  persona category affinity), weighted Zipf-like so a few merchants dominate;
- a **personal hour profile**: the retail base curve, night mass shifted by the persona's
  `night_activity`, plus two randomly sharpened "habit hours";
- a **device share**: primary ~86%, others split the rest;
- a **beneficiary book**, some pre-existing, some added mid-window at
  `new_beneficiary_per_year`.

Merchant choice is `new_merchant_rate` exploration vs. habitual basket otherwise. This
is what makes `is_new_merchant`, `customer_merchant_txn_count`, and
`category_affinity_score` real signals.

### 6.3 Travel and life events

Travel windows are Poisson-persona-propensity over the window. During a trip the
customer's `city/lat/lon` follow the trip city, so in-person (POS) transactions move too.
Password/profile/failed-login events are scheduled on specific days and then surface as
`password_changed_recently` / `profile_changed_recently` / `failed_logins_1h` for the
following 3 days / day.

A genuine new device can appear mid-window (`persona.device_change_rate`), which produces
a legitimate `is_new_device = 1`.

### 6.4 The rest of the event

- method: preferred 72% of the time, otherwise uniform;
- channel from a method-conditional table (`UPI → APP 78%`, `CARD → POS/ECOM 44/46`, …);
- type: `TRANSFER` for P2P category or persona transfer share, occasional
  `TOPUP`/`WITHDRAWAL`, else `PURCHASE`;
- auth: 98.2% approved, 1.1% `DECLINED_AUTH`, 0.7% `DECLINED_LIMIT`;
- ASN: 0.4% hosting, 2.0% VPN, otherwise residential/mobile;
- SIM swap 0.12%, inbound call 0.6%, link-referred ~11% of e-commerce;
- typing cadence `Beta(2, 12)` (mean ~0.14, tail to ~0.5);
- session duration `Gamma(3, 45)`, clipped.

Every one of these creates a *legitimate* rate for a feature that fraud also produces.
That overlap is the detection problem.

---

## 7. Features — `features.py`

### 7.1 The causality contract

> Every feature for transaction *t* uses only information available strictly **before**
> *t*, plus static entity attributes a bank would already hold.

This is enforced **structurally**, not by convention. The per-customer loop emits all
features for row *t*, and only then executes the append block:

```python
# ================= APPEND TO HISTORY (never before emit) =================
tl.append(ts); al.append(amt)
st.s1h += amt; st.s24 += amt
st.cum_n += 1; ...
st.prev_ts, st.prev_lat, st.prev_lon, st.prev_amt = ts, ...
```

The test `test_causality_under_truncation` rebuilds features on the same stream truncated
at 25%, 50%, and 75% and requires the first *k* rows to be **bit-identical**. Any
unshifted groupby, full-series mean, or wrong window closure would change the past when
the future is removed.

### 7.2 The streaming pass

Rows are sorted by `(timestamp, transaction_id)` and grouped by customer via a stable
argsort, so each customer is processed in time order. Each customer owns a `CustState`
with:

- append-only `tl` (timestamps), `al` (amounts);
- monotonically advancing pointers `p10/p1h/p24/p7/w30_lo` — amortised O(1) sliding
  windows;
- running sums `s1h`, `s24`;
- a monotonic deque `maxdq` for the 7-day sliding maximum;
- counters `mer_cnt`, `dev_cnt`, `city_cnt`, `cat_cnt`;
- `dev_first`, `ben_first`;
- `hour_hist[24]`;
- `prev_ts/lat/lon/amt`, `esc_run`, `declines`, `risk_events`, `first_ts`;
- a cached 30-day distribution profile (`q_med`, `q_p95`, `q_stale`) refreshed every 5
  transactions rather than per row.

### 7.3 The 83 features, by group

| Group | Count | Examples and mechanism |
|---|---|---|
| **Amount** | 9 | `amount`, `amount_log`, ratio to customer median, z-score vs. prior mean/std, ratio to merchant median, ratio to 7-day max, `amount_round_number` (exact hundreds/thousands or parked just under, e.g. 4,999), `amount_pct_of_credit_limit`, ratio to 30-day p95 |
| **Velocity** | 13 | counts in 10 min / 1 h / 24 h / 7 d, sums in 1 h / 24 h, 24 h sum vs. expected daily value, `seconds_since_prev_txn`, distinct merchants/devices/cities in 24 h, `declines_last_24h`, `escalating_amount_run` (consecutive >1.15x steps) |
| **Device** | 7 | `is_new_device`, `device_age_days`, `device_txn_count`, `device_share_of_customer`, `is_emulator`, `is_rooted`, `device_reputation` |
| **Location** | 6 | `is_new_city`, haversine from home, haversine from previous txn, `implied_speed_kmh`, `is_high_risk_location`, `city_txn_count` |
| **Merchant** | 8 | `is_new_merchant`, intrinsic risk, age, chargeback rate, CNP share, log daily volume, prior pair count, `category_affinity_score` |
| **Temporal** | 6 | hour, day-of-week, `is_night`, `is_weekend`, **circular** deviation from the customer's mean hour, `is_unusual_hour_for_customer` (<1.5% of a >=10-event history) |
| **Account/identity** | 6 | `account_age_days` + elapsed stream time, KYC ordinal, doc score, contactability, digital footprint, lifetime txn count |
| **Session/auth** | 12 | password/profile change, failed logins, session duration, typing cadence deviation, hosting/VPN flags, new beneficiary, `beneficiary_age_seconds`, SIM swap, inbound call, link-referred |
| **One-hots** | 12 | method x4, channel x4, type x4 |
| **Sequence/graph** | 4 | `seq_stage_index`, `customer_risk_events_24h`, `beneficiary_indegree_24h`, `merchant_new_customer_share_24h` |

Notable mechanics:

- `_circ_hour_dev` converts the hour histogram to a vector on the unit circle and
  measures angular distance — a mean hour of 23:30 vs 00:30 must not look like 23 hours
  apart.
- `customer_risk_events_24h` increments on any new device/city/beneficiary, credential
  change, or decline.
- `amount_sum_24h_ratio_median_day = (s24 + amt) / (median_amount * txns_per_day)`.

### 7.4 Cross-account graph features

`_global_graph_features` makes a second pass over the globally time-sorted stream:

- `beneficiary_indegree_24h` — how many **distinct** accounts paid this beneficiary in
  the preceding 24 h. Mule accounts collect from many unrelated payers; a family payee
  collects from one or two.
- `merchant_new_customer_share_24h` — of the payers this merchant saw in the preceding
  24 h, what share were first-time customers. A fraudulent storefront is ~100%
  first-timers; a real shop has regulars. Defaults to `1.0` when there is no history.

Both emit before appending the current row, so they are causal too.

### 7.5 The leakage assertion

`assert_no_leakage(feats)` checks:

1. no label column present,
2. every feature present,
3. no unexpected column,
4. all values finite.

`build_features` also replaces `±inf` with NaN and fills 0, then casts to `float32`
(half the memory, and the binner only needs 64 quantiles).

### 7.6 Honest observations about the feature set

Two things a careful reader will notice, and the codebase would rather you know:

- **`seq_stage_index` is exactly `txns_last_24h`** — the "sequence position" feature is a
  duplicate, which underscores the stated limitation that the detector is
  per-transaction and MULTI_STAGE is structurally hard.
- **`is_emulator` is constant zero.** Legitimate device registration always writes `0`,
  and newly registered attacker devices also write `0`. It carries no signal. Harmless
  (the binner handles zero-variance columns), but it is not doing work.

---

## 8. The attack knowledge base

`taxonomy.py` + `data/attack_taxonomy.json` form a JSON knowledge base of seven families:

| Family | Severity | Why it is hard |
|---|---|---|
| `ACCOUNT_TAKEOVER` | CRITICAL | Hard variant hijacks an existing session — no new device |
| `TRANSACTION_MANIPULATION` | HIGH | Every transaction is unremarkable by construction |
| `SYNTHETIC_IDENTITY` | HIGH | Behaves *better* than a real customer until bust-out |
| `MERCHANT_FRAUD` | HIGH | A fake storefront looks like a new legitimate one |
| `PHISHING_PAYMENT_LINK` | HIGH | The customer genuinely authorises it; all auth passes |
| `SOCIAL_ENGINEERING` | CRITICAL | Nothing is compromised — own device, own location |
| `MULTI_STAGE` | CRITICAL | Only the *ordering* is incriminating |

Each entry specifies stages, expected signals, the role of GenAI, behavioural changes,
and mitigations. Crucially, the signal names are **feature names**, and
`taxonomy.validate()` enforces:

- taxonomy attack types == `config.ATTACK_TYPES`,
- every `expected_signals` entry exists in `FEATURE_COLUMNS`.

So the knowledge base and the feature contract cannot drift apart.

The taxonomy is *parameterised, not enumerated*. `type_mix()` normalises
`base_rate_prior` into a sampling prior. The Red Team samples that space instead of
replaying fixed scripts — which is the practical consequence of GenAI: many low-volume
variants, not a few high-volume templates.

---

## 9. The Red Team

### 9.1 Difficulty knobs (`generators/attacks.py`)

`Knobs` is the translation layer from a human label to concrete evasive behaviour:

| Field | Meaning |
|---|---|
| `amount_mult_lo/hi` | drain size as a multiple of victim median |
| `stay_under_p95` | cap below the victim's own 95th percentile |
| `p_new_device`, `p_new_city`, `p_high_risk_city`, `p_hosting_ip` | novelty / geography |
| `gap_lo_s`, `gap_hi_s`, `spread_days` | pacing |
| `n_drain_lo/hi`, `p_probe`, `p_reuse_existing_payee`, `p_credential_change` | sequence shape |
| `biometric_dev` | typing-cadence range |
| `p_round_amount` | round-number tell |

Four presets (`EASY`, `MEDIUM`, `HARD`, `ADVERSARIAL`). The gradient is the point:

| | EASY | MEDIUM | HARD | ADVERSARIAL |
|---|---|---|---|---|
| amount multiple | 12–45x | 4–14x | 1.4–4.5x | 0.9–2.4x |
| new device | 0.95 | 0.60 | 0.18 | 0.06 |
| hosting IP | 0.60 | 0.22 | 0.05 | 0.01 |
| gap | 25–240 s | 10 min–2 h | 1.5–18 h | 5–42 h |
| credential change | 0.90 | 0.55 | 0.20 | 0.06 |

The source comments record a fixed leak: EASY biometric deviation used to be
`(0.45, 0.85)`, almost entirely outside the honest `Beta(2,12)` range, producing AUC
0.9997. It is now `(0.10, 0.60)` — deliberately overlapping honest behaviour.

### 9.2 VictimContext

Built once from the **legitimate** history: median/p95/max amount, credit limit, home
city/lat/lon, known devices/merchants/categories/beneficiaries, preferred method, top six
hours, first/last timestamp, transaction count, and an `anchor_ts`.

`anchored(ts)` returns a copy with a new anchor. `redteam._sample_victim` samples a
persona uniformly, then a victim from that persona, and anchors uniformly inside the
victim's active window:

```python
lo = v.first_ts + int(0.10 * (v.last_ts - v.first_ts))
hi = max(lo + 1, v.last_ts)
return v.anchored(int(rng.integers(lo, hi + 1)))
```

Without that, every attack piles up at the end of the stream and a time-ordered split has
almost no positives to train on. That was a real timing leak.

### 9.3 The seven generators (`generators/families.py`)

Every generator returns `AttackResult(events, extra_customers, extra_merchants)` using
**the same event columns as legitimate traffic**, and stamps only label columns.

**1. `ACCOUNT_TAKEOVER`** — recon login → credential change → payee add → probe →
escalate → drain. The HARD path reuses the victim's own device, reuses an existing payee,
stays under p95, and spreads over days so no 24 h window looks abnormal. EASY produces
visible escalation (`amt >= prev x 1.4–2.6`).

**2. `TRANSACTION_MANIPULATION`** — infer a review ceiling, fire declined probes *above*
it (`DECLINED_LIMIT`), calibrate just under it, then structure the target into sub-ceiling
slices. The evasive signature is **regularity**: HARD multiplies each gap by only
0.85–1.15, so the cadence becomes machine-like. `seconds_since_prev_txn` variance is the
signal that ought to catch it.

**3. `SYNTHETIC_IDENTITY`** — mints a new customer (`extra_customers`), then ONBOARD →
CULTIVATE (2–28 normal purchases depending on difficulty) → LIMIT_GROWTH → BUST_OUT.
Difficulty scales the fabricated evidence quality:

```python
account_age  = U(2,25) EASY … U(240,560) ADVERSARIAL
doc_q        = (0.05,0.30) … (0.68,0.92)
foot_ratio   = (0.15,0.7) … (1.4,4.2)   # footprint / account_age
```

The ratio construction is a deliberate fix for an AUC 1.000 leak: an earlier version gave
synthetic identities an absolute footprint of 5–900 days while honest customers got
`account_age + 120..3600`, so the distributions barely intersected. Footprint is now a
*ratio* of account age, and honest customers include 12% recent signups.

**4. `MERCHANT_FRAUD`** — mints a fraudulent merchant (`extra_merchants`), then
SEED_TRAFFIC → RAMP → CASH_OUT across **multiple victims** (`MULTI_VICTIM`). The
signature is acceptance-side: young merchant, 100% CNP, high chargeback, and
`merchant_new_customer_share_24h ≈ 1`.

**5. `PHISHING_PAYMENT_LINK`** — mints a phishing merchant, uses the victim's **own
device and city**, sets `payment_link_referred = 1`, compresses the session to 9–55 s.
Every authentication control passes; the only evidence is contextual.

**6. `SOCIAL_ENGINEERING`** — victim coached on a live call. Own device, own city, valid
credentials. Signals: `inbound_call_active = 1`, a payee created during the call,
elevated biometric deviation (`x1.35` from the knob range), long session (180–1500 s), and
an amount pushed toward the credit ceiling on EASY/MEDIUM. Stages: PRETEXT → TRANSFER →
REINFORCE.

**7. `MULTI_STAGE`** — RECON → FOOTHOLD → MULE_PREP → TEST → FAN_OUT → CONSOLIDATE. Each
stage is individually defensible; only the ordering is incriminating. Fan-out converges
on mules that share a beneficiary in-degree signature, then consolidates on a collector.
A per-row classifier is structurally blind to this, which is exactly why it is included.

### 9.4 Orchestration and diversity (`generators/redteam.py`)

`RedTeam.generate(...)`:

1. samples the family from the taxonomy prior restricted to requested types;
2. samples difficulty from the mix;
3. samples a victim stratified by persona;
4. builds `attack_id = f"{atype[:3]}{diff[:1]}{i:06d}"`;
5. calls the generator (with extra victims for `MERCHANT_FRAUD`);
6. stamps `campaign_id`;
7. records a scenario row (n events, total value, max event, span, stage order, severity);
8. optionally calls `on_scenario` for live streaming.

`AttackBatch.diversity_report()` measures **normalised Shannon entropy** per dimension,
amount span in orders of magnitude, distinct stages/cities/devices/personas, and counts.
A representative batch scores ~0.987 family, 0.999 persona, 0.963 geography. Diversity is
a number, not a claim.

### 9.5 `merge_world` and the device leak

`merge_world` splices attack events into the legitimate timeline, extends the population
with minted customers/merchants, and registers unknown devices. The device registration is
the most commented block in the repo because it leaked twice:

1. attacker devices were given reputation `0.12` → perfect oracle;
2. after fixing that, new devices were drawn from `Beta(2,3)` (mean 0.40) while the
   registry used `Beta(7.5,1.7)` (mean 0.80) → the *registration event itself* leaked the
   label.

Now unknown devices use **exactly** the legitimate distribution, and the RNG seed is
derived from an MD5 content digest rather than `hash()` (which is randomised per process
and would silently change the world for the same seed).

---

## 10. Detection — `detection.py`

### 10.1 Temporal + campaign-grouped splits

`temporal_grouped_split(tx, frac_train=0.6, frac_valid=0.15)`:

1. sort by timestamp;
2. cut on the **time axis** at the 60% and 75% row positions;
3. bucket rows into train/valid/test;
4. reassign **whole attack campaigns** by majority bucket:

```python
maj = df.groupby("aid")["b"].agg(lambda s: int(s.value_counts().idxmax()))
bucket[has_aid] = df["aid"].map(maj)
```

Why both rules:

- **Temporal**: random shuffling lets the model see a customer's future when predicting
  their past, inflating every metric.
- **Grouped**: one takeover produces 8–12 correlated rows; splitting them across train and
  test leaks the answer.

`unseen_attack_split(tx, holdout_types, frac_train=0.7)` holds out **entire families**.
Legitimate traffic is split by time; held-out families appear only in test. The test window
also retains late *seen* families so there is a same-threshold reference — otherwise a bare
"unseen recall" number is uninterpretable.

### 10.2 `Detector`

A dataclass carrying model, `feature_names`, `threshold`, `target_fpr`, a `RiskEngine`,
metrics, and train metadata. Its surface:

- `predict_proba(Xf)` — accepts a DataFrame (checks required columns) or an array;
- `decide(Xf)` — probability + risk score + band + action + flagged;
- `evaluate(Xf, y, amounts, groups)` — metrics, operating curve, risk distribution,
  friction, per-group recall;
- `explain(Xf, top_k, max_rows)` — TreeSHAP reason codes (positive drivers, protective
  factors, base value);
- `narrative(explanation)` — analyst sentence;
- `save` / `load` — gzipped model JSON + `detector.json` metadata.

### 10.3 `train_detector`

1. `assert_no_leakage(feats)`.
2. Build `X` (float32) and `y`.
3. Fall back to a tail slice of train if validation is empty.
4. Defaults:
   - GBDT: 300 estimators, lr 0.10, depth 6, 63 leaves, min leaf 25, L2 1.0, subsample
     0.8, colsample 0.7, 64 bins, early stopping 30,
     `scale_pos_weight = clip(neg/pos, 1, 40)`.
   - Forest: 120 trees, depth 14, min leaf 5, colsample 0.35, 4096 leaves, bootstrap,
     balanced class weights.
5. Fit. GBDT gets `eval_set=(valid)` for early stopping.
6. **Choose the threshold on validation only**:

```python
thr = choose_threshold_at_fpr(y[iva], p_va, target_fpr)
```

This is the operating-point policy for the whole project: fix the false-positive budget
(a business constraint) first, then maximise recall inside it.

7. Compute validation metrics, test metrics, per-attack-type and per-difficulty recall, and
   top-20 features by cover-weighted split importance.

---

## 11. The ML core — numpy from scratch

### 11.1 Histogram binning (`ml/tree.py::Binner`)

- Quantile edges (`max_bins=64`) fitted on **training data only**.
- `transform` uses `searchsorted` and adds 1, reserving **bin 0 as the missing/sentinel
  bin**.
- Edges are persisted, so inference uses exactly the training discretisation.
- `bin_upper_value` converts a bin back to a real threshold for reporting.

### 11.2 One tree builder, two models

The split criterion is second-order gain:

```
gain  = G_L²/(H_L+λ) + G_R²/(H_R+λ) − G²/(H+λ)
value = −G / (H + λ)
```

The key insight, spelled out in the module docstring:

> With `grad = -y` and `hess = 1` this reduces exactly to
> `(Σy_L)²/n_L + (Σy_R)²/n_R - (Σy)²/n`, the variance-reduction criterion. For a 0/1
> target the variance is `p(1-p)` and Gini impurity is `2p(1-p)`, so they induce the
> **same split ordering**.

Therefore the identical builder serves gradient boosting (logistic gradients) and a random
forest (Gini-equivalent splits). Less code to trust.

Implementation details:

- per-feature `np.bincount` histograms of gradient, hessian, count;
- cumulative sums scanned for the best valid `(feature, bin)`, enforcing `min_samples_leaf`
  and `min_child_weight`;
- **histogram subtraction**: scan the smaller child, subtract from the parent for the
  larger child;
- column subsampling per tree;
- flat-array tree representation (`feature`, `threshold`, `left`, `right`, `value`,
  `cover`), with vectorised level-by-level traversal;
- `cover` is the sum of hessians reaching a node — needed by TreeSHAP.

### 11.3 GBDT (`ml/models.py`)

```python
w = where(y > 0.5, scale_pos_weight, 1.0)
base_score = log(pbar / (1 - pbar))       # weighted prevalence
for each iteration:
    p = sigmoid(F)
    grad = (p - y) * w
    hess = max(p*(1-p), 1e-6) * w
    tree = builder.build(cols, grad, hess, rows, rng)
    F += learning_rate * tree.predict_binned(Xb)
    track validation logloss; early stop; truncate to best iteration
```

`predict_proba` = `sigmoid(base_score + lr * Σ tree outputs)`.

### 11.4 Random Forest

```python
grad = -(y * w)
hess = w          # leaf value = weighted mean of y
```

Bootstrap rows; average tree outputs. `predict_proba` clips the average to `[0,1]`;
`decision_function` returns the logit.

### 11.5 Correctness evidence

On a synthetic problem with an XOR-style interaction and a known Bayes-optimal AUC of
**0.8969**, the GBDT reached **0.8842 — 98.6% of the theoretical maximum** — and recovered
exactly the four true signal features.

---

## 12. Honest evaluation — `evaluation/metrics.py`

The guiding rule: **never report accuracy alone.** At 1% prevalence, approving everything
scores 99% accuracy and is worthless.

Implemented directly in numpy:

- **`roc_auc`** — Mann–Whitney with tie-averaged ranks.
- **`pr_curve`** — descending scores, cumulative TP/FP, last index of each tied run.
- **`average_precision`** — step-wise AP (no interpolation).
- **`compute_metrics`** — TP/FP/TN/FN, precision, recall, F1, F2, specificity, FPR, FNR,
  accuracy, balanced accuracy, ROC-AUC, PR-AUC, alert rate, alerts per 1k legitimate,
  **share of fraud value detected**, latency.
- **`choose_threshold_at_fpr`**:

```python
q = quantile(neg_scores, 1 - max_fpr, method="higher")
# nudge above ties so realised FPR does not overshoot
```

- **`operating_curve`** — recall at 0.1%, 0.2%, 0.5%, 1%, 2%, 5% budgets.
- **`per_group_metrics`** — recall only for positives (precision is not attributable to an
  attack type).
- **`bootstrap_ci`** — percentile bootstrap so deltas can be judged against noise.

Every headline comparison in the project is at a **matched FPR budget**, because comparing
recall at two different thresholds is the easiest way to accidentally overstate a result.

---

## 13. Explainability — `ml/treeshap.py`

Path-dependent TreeSHAP, the Lundberg/Erion/Lee polynomial-time algorithm, implemented
because the `shap` package is unavailable:

```
O(T · L · D²)  instead of  O(2^M)
```

The implementation carries mutable path state (`d_feat`, `z_frac`, `o_frac`, `weight`) and
performs the standard `extend` / `unwind` / `recurse` dance:

- at a split, the **hot** child (the branch the row takes) and the **cold** child are both
  recursed, with cover-ratio weights;
- if a feature already appears on the path, the previous occurrence is folded in so a
  feature is never counted twice;
- at a leaf, the value is distributed across path features via `unwound_sum`.

The guarantee is **local accuracy**:

```
base_value + Σ φᵢ = model output for that row
```

and it is asserted at runtime in `shap_values(..., check=True)`.

- For GBDT, the space is the **logit** (margin): `base = base_score + lr * Σ E[tree]`.
- For the forest, the space is the averaged **probability**: `base = (1/T) * Σ E[tree]`.
- `tree_expected_value` is the cover-weighted mean leaf value.

Trust comes from `brute_force_shap`, which enumerates all 2^M subsets straight from the
Shapley definition and is compared against the fast implementation in tests. Agreement is
~2.7e-08 absolute on values of magnitude ~0.36, flat across depths 2–6 — an indexing bug
would compound with depth.

`Detector.explain` uses this to produce reason codes: top positive contributions become
"principal drivers", negative ones become "protective factors", with the base value and the
risk band/action.

---

## 14. Risk decision layer — `risk.py`

A payment system does not act on a probability; it allows, monitors, challenges, or holds.

Bands (prototype policy values, not Mastercard's):

| Band | Score | Action |
|---|---|---|
| LOW | 0–30 | ALLOW |
| MEDIUM | 30–60 | MONITOR |
| HIGH | 60–80 | STEP_UP_AUTH |
| CRITICAL | 80–100 | HOLD_REVIEW |

The probability → score map is deliberately **not** the identity. The detector's operating
threshold (chosen at the FPR budget) is pinned to the lower edge of `STEP_UP_AUTH` (60), so
the policy bands stay aligned with the model's calibration instead of drifting on every
retrain:

```python
below = (p / t) * 60
above = 60 + ((p - t) / (1 - t)) * 40
score = clip(where(p < t, below, above), 0, 100)
```

`distribution` shows fraud/legit counts per band; `friction_summary` reports what share of
honest traffic is challenged and what share of fraud is stopped versus merely monitored.

---

## 15. Gap analysis — `evaluation/gap_analysis.py`

This is the module that makes it a **lab** rather than a benchmark.

> A benchmark reports "recall was 0.82". A lab answers "and here is *why* the other 0.18
> got through, ranked by how much of the miss each cause explains".

### 15.1 Ten named hypotheses

Each hypothesis is a predicate on **features**, with a calibrated threshold:

| Key | Predicate intuition |
|---|---|
| `LOW_VALUE` | amount ratio <= legitimate p75 |
| `SLOW_PACING` | gap >= legitimate median gap |
| `FAMILIAR_DEVICE` | not new AND >=3 prior txns on device |
| `FAMILIAR_GEOGRAPHY` | not new city AND within p75 distance |
| `EXISTING_PAYEE` | not new beneficiary AND it is a transfer |
| `MERCHANT_MIMICRY` | familiar merchant OR merchant age >= p50 |
| `NO_CREDENTIAL_TRACE` | no password/profile change, no failed logins |
| `LOW_VELOCITY_FOOTPRINT` | 24 h count <= p75 |
| `THIN_BUT_CLEAN_IDENTITY` | account age >= p25 AND doc score >= 0.5 |
| `SEQUENCE_ONLY` | near start of burst AND amount ratio <= 3 |

Thresholds are calibrated from the **legitimate population** (`calibrate`), so "low value"
means "inside the band honest customers occupy", not an arbitrary rupee figure. This keeps
the analysis valid when scale or persona mix changes.

### 15.2 Two numbers per cause, and why

- `share_of_missed` — descriptive: of the attacks that got through, what fraction show this
  trait.
- **`lift`** — `share_missed / share_detected`: how much more common the trait is among
  misses than catches.

A trait present in 90% of misses *and* 90% of catches explains nothing; lift ≈ 1. This is
the causal-ish signal, and it is what the adversarial generator targets.

Two more derived quantities:

- `excess_misses_explained = (share_missed - share_detected) * n_missed` — how many misses
  the trait explains beyond the detected base rate.
- `attribution` — normalised share of positive excess across all causes.

Causes are ranked by excess, then lift. The report also contains:

- recall by attack type / difficulty / stage;
- **weakest (attack_type x difficulty) segments**;
- worked examples: the most confidently wrong misses (lowest score), with their traits.

`compare_gap_reports(before, after)` checks whether the diagnosed gap actually closed and
whether new gaps opened.

---

## 16. The adversarial generator

This is the adaptive half of the loop. It reads a `GapReport` and mutates the Red Team's
knobs in the direction the detector has been measured to be weak.

### 16.1 Auditable moves

`ADVERSARIAL_MOVES` maps each cause key to a `Move(cause_key, knob, rationale, apply)`. Each
move is the concrete behaviour a real attacker would adopt on learning a control does not
fire, annotated with the gap cause that justifies it. Examples:

- `LOW_VALUE` → compress `amount_mult` toward 0.7–1.9x, force `stay_under_p95`, raise
  `n_drain_hi` to 14.
- `SLOW_PACING` → widen gaps to 6–48 h, stretch `spread_days` to 14.
- `FAMILIAR_DEVICE` → crush `p_new_device` to 0.02 and biometric deviation to 0.02–0.12.
- `FAMILIAR_GEOGRAPHY` → stay home, no high-risk city, no hosting IP.
- `EXISTING_PAYEE` → `p_reuse_existing_payee → 0.95`.
- `NO_CREDENTIAL_TRACE` → `p_credential_change → 0.02`.
- `LOW_VELOCITY_FOOTPRINT` → 2 events, spread over 16 days, ~8 h gaps.

Two moves (`MERCHANT_MIMICRY`, `THIN_BUT_CLEAN_IDENTITY`) are effectively handled by the
difficulty label / generator branch rather than a numeric knob; the code is honest about
that (`apply` sets `label`).

### 16.2 `adapt_knobs`

```python
k = dataclasses.replace(KNOBS[base_difficulty])
k.label = "ADVERSARIAL"
for cause in gap.causes:
    if applied >= max_moves: break
    if cause["lift"] < 1.05 or cause["excess_misses_explained"] <= 0: continue
    t = clip(intensity * min(lift / 2, 1) + 0.25, 0, 1)
    move.apply(k, t)
```

Only causes with **positive excess AND lift above 1.05** are acted on. A well-defended model
therefore produces few or no moves, rather than random mutation. It also targets the weakest
segments for generation.

### 16.3 Two generation modes

- **`generate` (interpretable)** — applies the plan once, generates with
  `difficulty_mix={"ADVERSARIAL": 1.0}`, optionally concentrating on the weakest families.
- **`search` (black-box)** — for each of `rounds`:
  - pick an intensity from `(0.5, 0.8, 1.0)`;
  - generate `per_round * oversample` candidates (oversample 3x);
  - score each scenario with the **deployed detector**;
  - keep the `per_round` with the **lowest** evasion score;
  - merge the kept scenarios.

`scenario_max_score` uses the **maximum** score across a scenario's events, not the mean: a
campaign is caught if *any* event alerts, so the max is what an attacker is trying to keep
low.

The module is explicit about the honesty consequence:

> `search` uses the detector to select attacks, so attacks it produces are adversarially
> selected *against that specific model*. When they are later used to retrain, the
> improvement must be measured on a FRESH batch generated by the same process but never
> shown to the model — otherwise the reported gain is just memorisation.

---

## 17. The pipeline — `pipeline.py`

### 17.1 `build_world`

1. Validate the taxonomy.
2. Build population.
3. Generate legitimate traffic.
4. Build the Red Team.
5. **Calibrate scenario count to hit a requested prevalence**:
   - probe 60 scenarios, measure `events_per_scenario`;
   - `n_needed = round(target_prevalence * n_legit / (eps * (1 - target_prevalence)))`,
     minimum 20.
6. Generate the real attack batch.
7. `merge_world`, sort by time.
8. `build_features`, `assert_no_leakage`.
9. Return a `World`.

`World` holds `tx`, `feats`, `customers`, `merchants`, `devices`, `legit_tx`, the
`AttackBatch`, the `RedTeam`, and the build config. `World.summary()` reports counts,
prevalence, diversity, attack types.

`World.rebuild_with(batches)` re-merges the legitimate stream with the extra batches and
**recomputes features over the whole merged stream**, so new attacks inherit genuine history
context.

### 17.2 `train_baseline`

Temporal grouped split → `train_detector` → log test metrics.

### 17.3 `diagnose`

Takes the chosen split (`test` by default), scores it, and returns `analyse_gaps(...)`.

### 17.4 `adversarial_loop` — the headline experiment

This is where the project earns its claims. Step by step:

1. **Diagnose** the deployed model on the test split.
2. **Generate two independent adversarial batches**:
   - `adv_train` — via search or interpretable adaptation, stream `"adv_train"`;
   - `adv_eval` — same generator/plan, **different RNG stream** `"adv_eval_holdout"`,
     campaign `"adv_eval"`.
3. **Build one world containing both**, so features are consistent.
4. Define masks:
   - `is_eval` = rows whose `attack_id` is in `adv_eval`;
   - `is_advtrain` = rows in `adv_train`;
   - **evaluation set** = `adv_eval` + legitimate traffic from the base test window (so
     precision and FPR stay meaningful);
   - **training set** = base train window + `adv_train`, minus all `adv_eval`;
   - **validation set** = base valid + a seeded 25% of `adv_train`, minus `adv_eval`.
5. **BEFORE**: score the baseline model on the held-out batch, then **re-pin the threshold
   to the same FPR budget on that evaluation population**:

```python
thr_before = choose_threshold_at_fpr(y_eval, p_before, det.target_fpr)
```

6. **RETRAIN** on baseline + `adv_train` with slightly stronger regularisation (`lr 0.05`,
   `min_samples_leaf 30`, `l2 2.0`, early stopping 50, inherited `scale_pos_weight`), seed
   `seed + 17`.
7. **AFTER**: score the hardened model on the **identical** `F_eval`, re-pin the threshold
   again.
8. **Regression check** on the original distribution: baseline attacks + legit test,
   excluding train/valid rows.
9. **Did the gap close?** Re-run gap analysis on the new eval scores.
10. Return a `LoopResult` with `before`, `after`, `baseline_on_baseline`,
    `hardened_on_baseline`, `delta`, `gap_before`, `gap_after`, `adaptation_plan`,
    `search_history`, `diversity`, and `meta` including the methodology string.

The three honesty guards, restated:

| Guard | Mechanism |
|---|---|
| **Independent held-out batch** | `adv_train` and `adv_eval` come from different RNG substreams; `adv_eval` is excluded by index from train and valid |
| **Matched false-positive budget** | both before and after thresholds are re-pinned to `target_fpr` on the same evaluation population |
| **Regression check** | performance on the original attack distribution is reported alongside, so hardening that breaks baseline recall is visible |

That is why the headline is *"adversarial recall +13.5 points, but baseline recall -11.1
points"*. A naive implementation would print ~99% and mean nothing.

### 17.5 `save_world`

Writes customers, merchants, devices, transactions CSVs; features as parquet if
`pyarrow`/`fastparquet` is available, otherwise gzipped CSV; per-attack-type event CSVs; a
scenarios CSV; and `world_summary.json`.

---

## 18. API, snapshot, store, dashboard

### 18.1 `api/server.py`

The plan named FastAPI; this module is a dependency-free `http.server` implementation with
identical JSON contracts, so it always runs.

Routes:

| GET | POST |
|---|---|
| `/api/health` | `/api/simulate` |
| `/api/config` | `/api/redteam/generate` |
| `/api/taxonomy` | `/api/detect` |
| `/api/runs` | `/api/score` |
| `/api/gap` | `/api/attacks` |
| `/api/loop/latest` | `/api/search` |
| `/api/models` | `/api/attack` |
| `/api/experiments` | `/api/gap` |
| | `/api/loop` |

Operational details:

- **`ThreadingHTTPServer`** with `handle_error` overridden to swallow `BrokenPipeError` /
  `ConnectionResetError` — browsers abort requests constantly and those are not server
  failures.
- **Async jobs** for long operations (simulate, detect, loop), with progress lines and SSE
  streaming (`event: progress|generation|done|error`).
- **Deterministic world cache** keyed by a config fingerprint, so an identical "New
  simulation" is instant; `detect` and `gap` are memoised per `(run, detector)`.
- **Snapshot seeding** on boot, so the dashboard opens fully populated in ~seconds instead
  of a ~2-minute cold build.
- Row-level endpoints (`/api/attacks`) score on demand, support `result=missed|caught`, and
  cap scoring at 5000 rows.

### 18.2 `snapshot.py`

`data/snapshot/` contains:

```
world.pkl       the World dataclass (pure numpy/pandas, pickled)
detector/       Detector.save() output (trees + threshold + metrics)
meta.json       the exact build configuration
```

`save_snapshot` / `load_snapshot` let `serve` restore a complete lab. `meta.json` pre-warms
the world cache for the snapshot's own configuration.

### 18.3 `store.py`

SQLite by default, with plain SQL and a `postgres_ddl()` emitter. Tables mirror the plan:
`runs`, `customers`, `merchants`, `devices`, `transactions`, `attack_scenarios`, `model_runs`,
`attack_results`, `risk_scores`, `gap_analysis`, `loop_results`, `experiments`.

The fallback is careful: it catches **both** `sqlite3.Error` and `OSError`, because an
unwritable *directory* raises `OSError` from `mkdir` before SQLite is even reached. That was
a real bug found by the test suite. The default DB path is deliberately outside the repo
(`~/.local/state/sovereignguard`) because SQLite needs POSIX locking, which network mounts
and cloud-synced folders often lack.

### 18.4 Frontend

Next.js 14.2.35, pages router, plain JS/JSX:

```
pages/_app.jsx          global stylesheet imported only here
pages/index.jsx         single-page shell + NAV + SSE wiring
views/                  Overview, Live, Intelligence, RedTeam, Studio,
                        BlueTeam, Explain, GapAnalysis, AdaptiveLoop
components/             UI.jsx, Charts.jsx, DesignSystem.jsx
lib/api.js              fetch wrapper + runRealtime SSE/poll client
```

The shell is one route with a sidebar hosting nine views.

`lib/api.js::runRealtime` is worth calling out because it encodes a real backend contract:

> The backend emits **named** events: `event: progress|generation|done|error`.
> `EventSource.onmessage` only receives default-typed ("message") events, so named events
> must be subscribed with `addEventListener` — otherwise the stream stays open forever and
> the UI hangs on "Building…".

It also has a durable polling fallback for transports where SSE fails, and distinguishes a
server-sent `event: error` (has `data`) from a transport failure (no `data`) so a failure is
reported once, not twice.

---

## 19. CLI — `sg.py`

A thin argparse dispatcher over the pipeline:

| Command | What it does |
|---|---|
| `demo` | full loop end to end (defaults to `tiny`) |
| `build` | build a world, print summary + diversity, optionally save CSVs |
| `train` | train the Blue Team, print metrics, recall by difficulty/type, top features |
| `redteam` | generate attacks, print diversity and sample scenarios |
| `gap` | train, diagnose, print causes / weakest segments / remediation |
| `loop` | the adaptive loop, print plan and before/after/regression, write JSON |
| `experiments` | run the six experiments |
| `snapshot` | build + train + persist a boot seed |
| `serve` | API + dashboard |
| `taxonomy` | print the knowledge base |

Common flags: `--scale`, `--seed`, `--prevalence`, `--fpr`, `--model`, `-n`, `--rounds`,
`--intensity`, `--no-search`.

---

## 20. The six experiments

`experiments/run_all.py` writes a JSON artefact per experiment into
`experiments/results/` containing raw numbers, configuration, and environment, and mirrors
it into the store so `/api/experiments` serves the same numbers. The README quotes these
files rather than restating numbers by hand, so documentation cannot drift from measurement.

1. **Baseline** — two prevalences (1%, 5%) x two models (GBDT, RF), with bootstrap CIs on
   recall, recall by difficulty/type, top features.
2. **Attack diversity** — 1, 3, 5, 7 families. Recall usually *falls* as families are added;
   a rising number would be the suspicious result.
3. **Unseen families** — train on some, test on held-out families, with a **same-window,
   same-threshold seen-family reference** so retention (unseen recall / seen recall) is
   interpretable.
4. **Adversarial vs ordinary** — same detector, same threshold, two attack populations; the
   recall gap measures how much a static benchmark overstates durability.
5. **Adaptive training** — the headline, with the full honesty apparatus.
6. **False positives** — budget sweep (0.1%–5%) in operational units (alerts per 1k good
   txns, share of legit challenged), plus **FPR by customer persona** as a fairness check.

The findings reported are the ones a system built only to look good would have hidden:

- adversarial pressure drops recall from ~59% to ~26%;
- hardening gains +13.5 points on held-out adversarial but loses 11.1 points on baseline;
- unseen-family retention is 40–64%, while ROC-AUC stays 0.88–0.92 (the model still *ranks*
  novel fraud, it just cannot clear a threshold calibrated on different fraud);
- precision is driven by prevalence, not model quality (0.33 → 0.78 going from 1% to 5%);
- persona FPR spans 0.46%–1.46% (3.2x) while aggregate FPR stays inside budget.

---

## 21. Verification and tests

### 21.1 `verify.py` — 14 asserting stages

| Stage | Asserts |
|---|---|
| `env` | imports and optional backends |
| `tests` | the unit suite |
| `world` | population/traffic invariants |
| `redteam` | attack generation and diversity |
| `blueteam` | training and metrics |
| `explain` | TreeSHAP local accuracy |
| `risk` | band mapping and friction |
| `gap` | causes and attribution |
| `loop` | the adaptive loop |
| `audit` | leakage audit across all features |
| `api` | routes and error codes |
| `store` | persistence and artefacts |
| `cli` | command line |
| `frontend` | static import/export resolution |

Each stage **asserts concrete properties**, not just "it ran". `--stage` runs one in
isolation; dependencies are built on demand.

### 21.2 `tests/`

Runnable without pytest via `tests/run_tests.py` (memoised plain-function fixtures in
`conftest.FIXTURES`). Three tests carry most of the weight:

- **`test_causality_under_truncation`** — bit-identical features when the stream is truncated
  at 25/50/75%.
- **`test_treeshap_matches_brute_force_shapley`** — exact agreement with the Shapley
  definition.
- **`test_legitimate_traffic_has_low_but_nonzero_risk_events`** — the label-oracle guard:
  honest customers must change device, add payees, and travel at rates >0 and <10%.

Also covered: velocity windows against hand-computed arithmetic, campaign leakage across
splits, that `ADVERSARIAL_MOVES` reference real `Knobs` fields and actually mutate them,
metric known-answers against scikit-learn reference values, and that the API returns 400/404
rather than 500 on bad input.

The leakage audit itself (`test_leakage_audit.py`) computes **single-feature ROC-AUC against
the label for all 83 features** and fails if any exceeds 0.99. The distinction is the point:
a legitimate behavioural feature *correlates* with fraud; a leaked one *separates* it.

---

## 22. End-to-end: `python sg.py demo`

1. `build_world("tiny", seed)`
   - 400 customers, 300 merchants, 30 days.
   - ~31k legitimate transactions.
   - Red Team bound to the population; 60-scenario probe measures events/scenario; scenario
     count calibrated to 1% prevalence.
   - Attacks spliced in, features recomputed over the merged stream, leakage asserted.
2. `train_baseline` — temporal grouped 60/15/25 split; GBDT with class weighting; threshold
   from validation at 1% FPR; test metrics.
3. `diagnose` — gap analysis on the test split: causes, lift, attribution, weakest segments,
   worked examples.
4. `adversarial_loop`
   - search (2 rounds) generates `adv_train` by keeping the lowest-scoring candidates against
     the deployed detector;
   - `adv_eval` is generated independently;
   - both are spliced into one world;
   - baseline model is scored on held-out `adv_eval` at a re-pinned threshold;
   - hardened model is retrained on baseline + `adv_train` and scored on the same rows at a
     re-pinned threshold;
   - regression check on the original distribution;
   - gap analysis again.
5. Print the adaptation plan, before/after metrics, delta, and regression check; write
   `experiments/results/adaptive_loop.json`.

The output is deliberately unflattering: a real gain on the targeted distribution and a real
loss on the original one. That trade-off is the product, not a bug.

---

## 23. Why the design is defensible

| Planned dependency | What was built | Why it is defensible |
|---|---|---|
| XGBoost / LightGBM | histogram GBDT in numpy | verified to 98.6% of Bayes-optimal AUC |
| scikit-learn RF | bagged trees, Gini-equivalent | same builder; equivalence proven in source |
| `shap` | path-dependent TreeSHAP | verified exact against the Shapley definition |
| FastAPI | `http.server`, same routes/contracts | zero dependencies |
| PostgreSQL | SQLite + `postgres_ddl()` | same SQL, swap the connection |

Core runtime requirement: **numpy and pandas only**.

---

## 24. Known limitations, stated plainly

- Synthetic data is a model, not reality. Realism is defended by construction and sanity
  checks but not validated against a real portfolio. *Relative* before/after comparisons are
  the transferable result.
- The detector is per-transaction. MULTI_STAGE is only visible as a sequence; some
  graph/sequence context is engineered into features, but a true sequence model is future
  work — and gap analysis correctly identifies this as a structural blind spot
  (`SEQUENCE_ONLY`).
- The adversarial search is bounded by the knob space in `Knobs`. A real attacker is not.
- Risk-band thresholds are prototype policy values.
- One round of hardening degrades baseline recall (-11.1 points). The loop surfaces it but
  does not fix it; mixed-ratio adversarial/baseline retraining is the obvious next step.
- Reported figures are at `nano`/`tiny` scale; confidence intervals are wide. Use `demo` or
  larger for load-bearing results.
- The frontend is statically checked only in `verify.py`; `next build` must be run
  separately.
- Two dead/redundant features exist in the 83: `is_emulator` is constant zero, and
  `seq_stage_index` duplicates `txns_last_24h`. Neither invalidates the pipeline; both are
  worth knowing.

---

## 25. One-paragraph summary

SovereignGuard simulates a payment world realistic enough that honest customers trip the
same signals fraudsters do (`population.py`, `transactions.py`), computes 83 strictly causal
features over the merged event stream (`features.py`), attacks that world with seven
parameterised, difficulty-stepped attack families spliced into real victim timelines
(`attacks.py`, `families.py`), trains a from-scratch histogram GBDT/RF on a temporally and
campaign-grouped split at a fixed false-positive budget (`detection.py`, `ml/`), explains
every decision with exact TreeSHAP (`treeshap.py`), diagnoses *why* the misses happened with
ten calibrated evasion hypotheses ranked by lift and attributed excess (`gap_analysis.py`),
converts that diagnosis into auditable attacker knob changes plus an optional black-box
evasion search (`adversarial.py`), retrains, and proves the result on an independently
generated held-out adversarial batch at a matched FPR with a regression check on the original
distribution (`pipeline.py`). The API, dashboard, snapshot, store, CLI, experiments, and
asserting verifier make the whole loop runnable and inspectable end to end.
