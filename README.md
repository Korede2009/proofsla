# ProofSLA — Auto-Enforced Uptime Bonds on Solana

> **Put Your Money Where Your SLA Is.**  
> ProofSLA turns unenforceable "99.99% uptime" legal promises into live, code-enforced USDC refund vaults on Solana—automatically compensating every affected customer in under 1 second the moment an API, SaaS, or RPC provider goes down. **Zero support tickets. Zero disputes.**

---

## Solana Devnet Deployment & Libraries Used

| Component | Details |
| --- | --- |
| **Network** | Solana Devnet (`https://api.devnet.solana.com`) |
| **Solana Program ID (Anchor / Rust)** | [`36way4DRDrjGcmJG39zYP1D3MKPgagAwjmrhKvnFjhix`](https://explorer.solana.com/address/36way4DRDrjGcmJG39zYP1D3MKPgagAwjmrhKvnFjhix?cluster=devnet) *(Verified executable on Solana Devnet)* |
| **Demo Bond Vault Address** | `A3zn3MjYLtBGxyTZR6iRXioHh72KZJMb5J5myqdCTdxd` |
| **Solana Rust Crates** | `anchor-lang`, `anchor-spl` (SPL Token CPI transfers, PDAs, Events, Custom Errors) |
| **Solana JS/TS SDKs & Programs** | `@solana/web3.js` (`Connection`, `Keypair`, `PublicKey`, `SystemProgram`, `Transaction`, `TransactionInstruction`, `sendAndConfirmTransaction`), **Solana Memo Program** (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`), `tweetnacl` (Solana-native Ed25519 signing/verification), `bs58`, custom PDA derivation SDK (`sdk/proofsla-client.ts`) |
| **Live Demo URL** | https://proofsla.onrender.com/ |
| **Demo Video (< 3 mins)** | https://youtu.be/_VevlnUByJk |
| **Launch Thread (X / Twitter)** | https://x.com/OlamilekanSs_01/status/2127026997968990254?s=20 |

---

## The Problem

Every cloud provider, AI API, payment gateway, and RPC node advertises **"99.99% Uptime SLA."**  
In reality, SLAs are broken:

1. **Vendors grade their own homework:** Status pages stay green while apps crash.
2. **Customers almost never get refunded:** Claiming a $2–$50 outage credit requires discovering the outage, collecting logs, opening a ticket within 15 days, and waiting 30–60 days for billing approval. Over 90% of affected businesses never claim it.
3. **Legacy payment rails make auto-refunds impossible:** Sending a $1.00 SLA rebate to 5,000 global customers via Stripe ($0.30 + 2.9%) burns **$1,645 in fees** (33% of the payout). International bank wires are completely impossible for micro-rebates.
4. **Reliable startups can't out-trust giants:** New AI APIs and developer tools struggle to win enterprise contracts against incumbents because buyers have no verifiable proof of uptime reliability.

---

## The Solution: ProofSLA

ProofSLA replaces passive PDF promises with **programmable, money-backed SLA guarantees** powered by Solana:

1. **Lock a Refundable USDC Bond:** A provider locks USDC (e.g., $25,000) into a Solana PDA vault governed by the ProofSLA Anchor program—with a mandatory **7-day withdrawal notice timelock** so providers cannot drain funds during an outage.
2. **Independent Global Watcher Quorum (4-of-5 Ed25519):** Five independent regional watcher nodes (`US-East`, `EU-West`, `Asia-Pac`, `Africa-West`, `LatAm-South`) probe the endpoint continuously and sign every check with native Solana **Ed25519** keys.
3. **Sub-Second Atomic Auto-Rebates:** When at least **4 of 5 watchers** confirm consecutive SLA breaches (HTTP 5xx outage or latency > threshold), ProofSLA settles atomically on Solana—streaming exact USDC rebates directly to every subscribed customer wallet in **~400ms** with **zero support tickets**.
4. **Public Reliability Credit Score + Live Pricing Badge:** Every settled breach writes an immutable `IncidentRecord` PDA on Solana. Reliable providers lose **$0** and embed a live **`ProofSLA Verified · $25,000 Bond Active`** badge right on their pricing page to close customers faster.

---

## Architecture Transparency: Anchor Program vs. Live Web Demo

To keep our engineering scope 100% transparent for technical reviewers:

| Layer | What It Actually Runs Today |
| --- | --- |
| **Solana Rust/Anchor Program (`programs/proofsla/src/lib.rs`)** | Full production-oriented Anchor program enforcing: approved USDC SPL mint, provider-signed subscriber enrollment, on-chain SLA threshold enforcement (`HTTP 5xx/timeout` or `avg_latency_ms > max_latency_ms`), native Solana `Ed25519Program` signature introspection across `>= 2` (default `4/5`) distinct authorized watchers, sequential program-assigned `incident_id`, scalable two-phase batch settlement (`record_sla_breach` → `distribute_rebate_batch`, max 8 subscribers per tx across unlimited txs), 30-day 100% monthly rebate cap, and an un-bypassable 7-day withdrawal timelock with 48h execution expiry. |
| **Interactive Web Demo (`server/index.js` + `client/`)** | Runs 5 distinct Ed25519-keyed watcher workers inside one demo Node.js server (adding simulated geographic jitter for the built-in controllable mock API, or pure RTT for SSRF-validated public `https://` URLs). When the demo Devnet vault wallet is funded via `faucet.solana.com`, it broadcasts **real atomic multi-recipient Solana Devnet SOL transfers** (`>= 1,000,000 lamports` per customer to clear rent exemption) plus a **real Solana Memo Program receipt** with clickable Explorer links. When unfunded, it runs in clearly badged **Sandbox Dry-Run** mode while still executing real `tweetnacl` Ed25519 signing/verification. |
| **Next Production Milestone** | Deploy the 5 watcher workers across separate geo-distributed hosts and point the relayer directly at `record_sla_breach` + `distribute_rebate_batch` on our deployed Anchor program using Devnet/Mainnet Circle USDC ATAs. |

---

## Why Solana? (Zero-Ticket Cash Rebates vs. Manual Invoice Credits)

Today, cloud/API vendors rely on **manual invoice credits**—forcing customers to detect outages, gather logs, file tickets within 15 days, and wait 30–60 days (over 90% never claim). Automating real cash micro-rebates ($0.80–$5.00) globally across borders on traditional payout/wire rails destroys unit economics. On Solana:

| Metric (5,000 Global Customers, $1.00 Rebate Each) | Legacy Cash/Payout Rails | ProofSLA on Solana |
| --- | --- | --- |
| **Customer Action Needed** | Detect outage + open ticket + wait 30–60d | **Zero tickets (automatic)** |
| **Network / Payout Cost** | ~$0.30 + 2.9% (~$1,645) or $15–$35 wires | **~$1.25 total (~$0.00025/transfer)** |
| **Settlement Finality** | Days to weeks | **Sub-second (~400ms–1s)** |
| **Custody / Trust** | Vendor grades own uptime & holds funds | **Locked Solana PDA Vault + 7-Day Lock** |

---

## On-Chain Security Guarantees (Audited Anchor Program)

1. **Native Solana `Ed25519Program` Cryptographic Verification:** `record_sla_breach` introspects Solana's `sysvar::instructions` to verify real preceding `Ed25519Program` precompile signature instructions from `>= 4 of 5` distinct authorized watchers bound to the exact `(provider_bond, next_incident_id, http_status, avg_latency_ms, attestation_root)` payload.
2. **Provider-Signed Enrollment:** Only `provider_authority` can call `register_subscriber`, preventing arbitrary attackers from enrolling fake `$1M` plans to drain bonds.
3. **Scalable Two-Phase Settlement (`record_sla_breach` → `distribute_rebate_batch`):** Separates breach verification from permissionless batch payout cranking so a single outage cleanly scales to 50,000+ subscribers across unlimited transactions with zero double-payouts.
4. **Program-Controlled Sequential `incident_id`:** Monotonic counter (`provider_bond.next_incident_id`) derived on-chain; callers cannot forge or skip incident IDs.
5. **Un-Bypassable 7-Day Withdrawal Timelock:** Withdrawals cannot be requested within 7 days of a breach, and any new verified breach automatically invalidates in-flight withdrawal requests.
6. **Strict 100% Monthly Rebate Cap:** `SubscriberPolicy` tracks a 30-day rolling billing cycle (`period_rebates_received`) so no customer can ever receive more than 100% of their monthly subscription.
7. **Approved USDC Mint Enforcement:** `ProtocolConfig.approved_usdc_mint` strictly enforces Circle USDC SPL mints on all provider vaults, blocking worthless fake tokens.

---

## Architecture

```
┌───────────────────────────┐        ┌──────────────────────────────────────────┐
│  Provider (API/RPC/SaaS)  │        │  5 Independent Regional Watchers         │
│  Locks USDC into Bond PDA │        │  US-East · EU-West · SG · Lagos · SP     │
│  (7-day withdraw timelock)│        │  Real HTTP probes + Ed25519 signatures   │
└─────────────┬─────────────┘        └────────────────────┬─────────────────────┘
              │                                           │ 4/5 Quorum + Signed Proof
              ▼                                           ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│                    ProofSLA Solana Program (Anchor / Rust)                    │
│  • Verifies authorized watcher quorum & anti-replay cooldown                  │
│  • Computes pro-rata rebates (monthly_plan * rebate_bps / 10,000)             │
│  • Atomically transfers USDC from Bond Vault PDA -> Customer Token Accounts   │
│  • Writes immutable IncidentRecord PDA + emits SlaBreachSettled event         │
└───────────────────────────────────────┬───────────────────────────────────────┘
                                        │ ~400ms finality · <$0.0005 fee
                                        ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│  Enrolled Global Customers (Instant USDC Rebates · 0 Support Tickets Filed)   │
│  + Public Reliability Leaderboard + Live Embeddable Pricing-Page SVG Badge    │
└───────────────────────────────────────────────────────────────────────────────┘
```

---

## Repository Structure

```
proofsla/
├── Cargo.toml                         # Root Rust workspace (with overflow-checks = true)
├── Anchor.toml                        # Anchor workspace config (Solana Devnet)
├── programs/proofsla/
│   ├── Cargo.toml                     # Anchor Rust program manifest
│   └── src/lib.rs                     # Audited Solana Anchor program (Ed25519 introspection, two-phase batches, 100% cap, 7d+48h timelock, approved USDC mint)
├── tests/
│   └── proofsla.ts                    # Anchor PDA & Ed25519 attestation verification test suite
├── sdk/
│   └── proofsla-client.ts             # TypeScript PDA derivation & Ed25519 precompile helper SDK
├── server/
│   └── index.js                       # Express backend + SSRF-protected monitoring + 5 Ed25519 watchers + Solana Devnet Memo/SOL settlement
├── client/                            # React + Vite + Tailwind interactive Live Console
│   └── src/
│       ├── App.jsx                    # Real-time monitoring console, global & single-customer crash triggers, persistent ledger
│       └── components/
│           ├── EconomicsComparator.jsx # Zero-ticket cash rebates vs. manual invoice credits calculator
│           ├── ProviderSetup.jsx      # Custom SLA policy config, SSRF-safe external HTTPS monitor & SVG badge embed
│           ├── ContractViewer.jsx     # In-app Rust smart contract + interactive Attack Defense Simulator
│           ├── DevnetModal.jsx        # 1-click Devnet vault funding guide for live on-chain transactions
│           └── ProofModal.jsx         # Real-time Ed25519 signature verifier + Tamper Attack Test
└── README.md
```

---

## Quick Start (Run Locally in 60 Seconds)

### Prerequisites
- Node.js 20+ and npm

### 1. Install & Build
```bash
npm install
cd client && npm install && npm run build && cd ..
```

### 2. Start ProofSLA
```bash
npm start
```
Open **`http://localhost:3000`** in your browser.

### 3. Enable Live Solana Devnet Transactions (Optional — 15 Seconds)
ProofSLA works immediately out of the box with **real Ed25519 watcher cryptography** and live Solana Devnet slot sync. To make every simulated outage broadcast a **100% real atomic multi-recipient transaction + Memo proof on Solana Devnet** (with clickable `explorer.solana.com` links):

1. Click **`SANDBOX · FUND DEVNET`** in the top-right header.
2. Copy the Bond Vault Solana address.
3. Request free Devnet SOL at **[https://faucet.solana.com](https://faucet.solana.com)**.
4. Click **`Check Devnet Balance`** — the app switches automatically to **`LIVE DEVNET`**!

### 4. Build & Deploy the Rust/Anchor Program (When Anchor CLI Is Installed)
```bash
anchor build
anchor deploy --provider.cluster devnet
```

---

## Business Model

1. **Provider SaaS Subscription ($99–$499/mo):** Multi-region SLA monitoring, verified trust badge widget, and public reliability status page.
2. **0.5% Protocol Settlement Fee:** Automatically routed to the protocol treasury on settled breach payouts.
3. **Enterprise Reliability Directory:** Verified leaderboard helping engineering teams pick reliable AI APIs, Solana RPCs, and payment gateways backed by real locked capital.

---

## Go-To-Market Wedge

- **Phase 1 (Day 1 Wedge):** Solana RPC providers, Web3 indexers, and AI inference API startups—teams that already advertise 99.99% uptime SLAs, use USDC natively, and compete fiercely on developer trust.
- **Phase 2:** Developer SaaS, payment gateways, and cloud middleware globally.
- **Phase 3:** Decentralized staking-backed watcher network + composable B2B SLA insurance liquidity pools.
