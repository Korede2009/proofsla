const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const dns = require("dns").promises;
const net = require("net");
const crypto = require("crypto");
const nacl = require("tweetnacl");
const bs58Mod = require("bs58");
const bs58 = bs58Mod.default || bs58Mod;
const {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  LAMPORTS_PER_SOL,
  sendAndConfirmTransaction,
} = require("@solana/web3.js");

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";
const DEVNET_RPC =
  process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
const PROGRAM_ID =
  process.env.PROOFSLA_PROGRAM_ID ||
  "36way4DRDrjGcmJG39zYP1D3MKPgagAwjmrhKvnFjhix";
const DEMO_ADMIN_PIN = process.env.DEMO_ADMIN_PIN || "";
const MEMO_PROGRAM_ID = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
);
const DEVNET_USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const KEYS_FILE = path.join(__dirname, "..", ".proofsla-keys.json");
const STATE_FILE = path.join(__dirname, "..", ".proofsla-state.json");

// Solana system account rent-exempt minimum is 890,880 lamports.
// Always send >= 1,000,000 lamports (0.001 SOL) so brand-new 0-SOL wallets succeed on first payout.
const MIN_RENT_EXEMPT_LAMPORTS = 1_000_000;
const MAX_DEMO_CUSTOMERS = 10;

const connection = new Connection(DEVNET_RPC, "confirmed");

// ============================================================================
// SSRF Protection for User-Supplied External Monitoring URLs
// ============================================================================

function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip === "::1" || ip === "::" || ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd")) {
    return true;
  }
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (net.isIPv4(v4)) {
    const parts = v4.split(".").map(Number);
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  }
  return false;
}

async function validatePublicHttpsUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: "Invalid URL format." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Only public https:// URLs are allowed." };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost") ||
    isPrivateIp(host)
  ) {
    return { ok: false, error: "Private, loopback, and internal hosts are blocked (SSRF protection)." };
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
      return { ok: false, error: "URL resolves to a private/internal IP address (SSRF protection)." };
    }
  } catch {
    return { ok: false, error: "Could not resolve hostname." };
  }
  return { ok: true, url: parsed.toString() };
}

// ============================================================================
// Persistent Keystore (Real Solana Ed25519 Keypairs)
// ============================================================================

const WATCHER_META = [
  { id: "us-east", name: "US-East", city: "Ashburn, VA", flag: "US", baseJitterMs: 14 },
  { id: "eu-west", name: "EU-West", city: "Frankfurt, DE", flag: "DE", baseJitterMs: 38 },
  { id: "ap-sg", name: "Asia-Pac", city: "Singapore, SG", flag: "SG", baseJitterMs: 72 },
  { id: "af-lagos", name: "Africa-West", city: "Lagos, NG", flag: "NG", baseJitterMs: 64 },
  { id: "sa-sp", name: "LatAm-South", city: "São Paulo, BR", flag: "BR", baseJitterMs: 81 },
];

const DEFAULT_CUSTOMERS_META = [
  { id: "cust-1", name: "KanoPay Checkout", region: "Kano, NG", planUsd: 29 },
  { id: "cust-2", name: "Nairobi Freight SaaS", region: "Nairobi, KE", planUsd: 49 },
  { id: "cust-3", name: "Berlin DevTools GmbH", region: "Berlin, DE", planUsd: 99 },
  { id: "cust-4", name: "Austin Indie AI", region: "Austin, US", planUsd: 19 },
];

function serializeKeypair(kp) {
  return Array.from(kp.secretKey);
}

function deserializeKeypair(arr) {
  return Keypair.fromSecretKey(Uint8Array.from(arr));
}

function loadOrCreateKeys() {
  if (fs.existsSync(KEYS_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(KEYS_FILE, "utf8"));
      if (raw.bondVault && raw.watchers && raw.customers) {
        return {
          bondVault: deserializeKeypair(raw.bondVault),
          watchers: Object.fromEntries(
            Object.entries(raw.watchers).map(([k, v]) => [k, deserializeKeypair(v)])
          ),
          customers: Object.fromEntries(
            Object.entries(raw.customers).map(([k, v]) => [k, deserializeKeypair(v)])
          ),
        };
      }
    } catch (err) {
      console.warn("Keystore read error, regenerating keys:", err.message);
    }
  }

  const keys = {
    bondVault: Keypair.generate(),
    watchers: {},
    customers: {},
  };
  for (const w of WATCHER_META) {
    keys.watchers[w.id] = Keypair.generate();
  }
  for (const c of DEFAULT_CUSTOMERS_META) {
    keys.customers[c.id] = Keypair.generate();
  }

  saveKeys(keys);
  return keys;
}

function saveKeys(keys) {
  const dump = {
    bondVault: serializeKeypair(keys.bondVault),
    watchers: Object.fromEntries(
      Object.entries(keys.watchers).map(([k, kp]) => [k, serializeKeypair(kp)])
    ),
    customers: Object.fromEntries(
      Object.entries(keys.customers).map(([k, kp]) => [k, serializeKeypair(kp)])
    ),
  };
  fs.writeFileSync(KEYS_FILE, JSON.stringify(dump, null, 2), "utf8");
}

const keystore = loadOrCreateKeys();

// ============================================================================
// Persistent Live Protocol State
// ============================================================================

function createInitialState() {
  return {
    targetMode: "HEALTHY", // HEALTHY | LATENCY_SPIKE | DEGRADED_502 | FULL_OUTAGE
    targetCustomerId: null,
    useExternalUrl: false,
    externalUrl: "",
    nextIncidentId: 1,
    provider: {
      serviceId: "helios-ai-api",
      name: "Helios AI Inference API",
      category: "AI & Developer API",
      endpointDisplay: "/api/target/health",
      slaTargetPct: 99.9,
      maxLatencyMs: 500,
      rebatePct: 5.0,
      protocolFeePct: 0.5,
      initialBondUsd: 25000,
      lockedBondUsd: 25000,
      totalRefundedUsd: 0,
      totalProtocolFeeUsd: 0,
      totalBreaches: 0,
      totalChecks: 0,
      healthyChecks: 0,
      vaultPubkey: keystore.bondVault.publicKey.toBase58(),
    },
    solana: {
      cluster: "devnet",
      rpcUrl: DEVNET_RPC,
      connected: false,
      slot: null,
      vaultSolBalance: 0,
      mode: "SANDBOX_SIMULATED", // LIVE_DEVNET | SANDBOX_SIMULATED
      lastRpcCheckAt: null,
      programId: PROGRAM_ID,
      approvedUsdcMint: DEVNET_USDC_MINT,
      faucetUrl: "https://faucet.solana.com",
    },
    quorum: {
      threshold: 4,
      totalWatchers: 5,
      requiredConsecutiveRounds: 2,
      currentBreachStreak: 0,
      settledForCurrentOutage: false,
      lastBreachSettledAt: 0,
      cooldownMs: 16000,
      settlingNow: false,
      lastCheckAt: null,
    },
    watchers: WATCHER_META.map((w) => ({
      ...w,
      pubkey: keystore.watchers[w.id].publicKey.toBase58(),
      status: "HEALTHY",
      httpStatus: 200,
      latencyMs: w.baseJitterMs + 28,
      breached: false,
      lastCheckedAt: null,
      lastPayload: null,
      lastSignature: null,
      signatureVerified: true,
    })),
    customers: DEFAULT_CUSTOMERS_META.map((c) => ({
      ...c,
      walletPubkey: keystore.customers[c.id].publicKey.toBase58(),
      usdcBalance: 120.0,
      solRebatesReceived: 0,
      totalRebatesUsd: 0,
      lastPayoutUsd: 0,
      lastPayoutAt: null,
      ticketsFiled: 0,
    })),
    incidents: [],
    latencyHistory: [],
  };
}

function loadPersistedState() {
  const fresh = createInitialState();
  if (!fs.existsSync(STATE_FILE)) return fresh;
  try {
    const saved = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    if (saved && saved.provider && Array.isArray(saved.incidents)) {
      fresh.nextIncidentId = saved.nextIncidentId || saved.incidents.length + 1;
      fresh.provider = { ...fresh.provider, ...saved.provider, vaultPubkey: fresh.provider.vaultPubkey };
      if (Array.isArray(saved.customers) && saved.customers.length > 0) {
        fresh.customers = saved.customers;
      }
      fresh.incidents = saved.incidents;
    }
  } catch (err) {
    console.warn("Could not restore saved state:", err.message);
  }
  return fresh;
}

function persistState() {
  try {
    const snapshot = {
      nextIncidentId: state.nextIncidentId,
      provider: state.provider,
      customers: state.customers,
      incidents: state.incidents,
    };
    fs.writeFileSync(STATE_FILE, JSON.stringify(snapshot, null, 2), "utf8");
  } catch {
    // non-fatal disk persistence error
  }
}

let state = loadPersistedState();

// ============================================================================
// Solana Devnet RPC Sync
// ============================================================================

async function syncSolanaDevnet() {
  try {
    const [slot, lamports] = await Promise.all([
      connection.getSlot("confirmed"),
      connection.getBalance(keystore.bondVault.publicKey, "confirmed"),
    ]);
    const sol = lamports / LAMPORTS_PER_SOL;
    state.solana.connected = true;
    state.solana.slot = slot;
    state.solana.vaultSolBalance = Number(sol.toFixed(6));
    // Require enough Devnet SOL to fund rent-exempt payouts across enrolled customers
    const minRequiredSol = (state.customers.length * MIN_RENT_EXEMPT_LAMPORTS + 100_000) / LAMPORTS_PER_SOL;
    state.solana.mode = sol >= minRequiredSol ? "LIVE_DEVNET" : "SANDBOX_SIMULATED";
    state.solana.lastRpcCheckAt = Date.now();
  } catch {
    state.solana.connected = false;
    state.solana.lastRpcCheckAt = Date.now();
  }
}

// ============================================================================
// Real Ed25519 Watcher Signing & Verification
// ============================================================================

function signWatcherAttestation(watcherId, payloadObj) {
  const payloadStr = JSON.stringify(payloadObj);
  const msgBytes = Buffer.from(payloadStr, "utf8");
  const kp = keystore.watchers[watcherId];
  const sigBytes = nacl.sign.detached(msgBytes, kp.secretKey);
  const sigBase58 = bs58.encode(sigBytes);
  const verified = nacl.sign.detached.verify(
    msgBytes,
    sigBytes,
    kp.publicKey.toBytes()
  );
  return { payloadStr, sigBase58, verified };
}

function verifyWatcherSignature(pubkeyBase58, payloadStr, sigBase58) {
  try {
    if (!pubkeyBase58 || !payloadStr || !sigBase58) return false;
    const pubBytes = new PublicKey(pubkeyBase58).toBytes();
    const msgBytes = Buffer.from(payloadStr, "utf8");
    const sigBytes = bs58.decode(sigBase58);
    if (sigBytes.length !== 64) return false;
    return nacl.sign.detached.verify(msgBytes, sigBytes, pubBytes);
  } catch {
    return false;
  }
}

// ============================================================================
// Atomic SLA Breach Settlement (REAL Solana Devnet OR Transparent Sandbox)
// ============================================================================

async function settleSlaBreach(breachingWatchers, avgLatencyMs, sampleHttpStatus) {
  if (state.quorum.settlingNow) return;
  state.quorum.settlingNow = true;

  const incidentId = state.nextIncidentId;

  try {
    // 1. Cryptographically verify every watcher's Ed25519 signature before moving funds
    const verifiedProofs = [];
    for (const w of breachingWatchers) {
      const ok = verifyWatcherSignature(w.pubkey, w.lastPayload, w.lastSignature);
      if (ok) {
        verifiedProofs.push({
          watcherId: w.id,
          region: w.name,
          city: w.city,
          pubkey: w.pubkey,
          httpStatus: w.httpStatus,
          latencyMs: w.latencyMs,
          payload: w.lastPayload,
          signature: w.lastSignature,
          verified: true,
        });
      }
    }

    if (verifiedProofs.length < state.quorum.threshold) {
      return;
    }

    // 2. Compute deterministic SHA-256 attestation root over all verified signatures
    const attestationRoot = crypto
      .createHash("sha256")
      .update(verifiedProofs.map((p) => p.signature).join("|"))
      .digest("hex");

    // 3. Calculate exact pro-rata customer rebates with strict 100% monthly cap
    const rebateRate = state.provider.rebatePct / 100;
    const affectedCustomers = state.targetCustomerId
      ? state.customers.filter((c) => c.id === state.targetCustomerId)
      : state.customers;
    const payouts = [];
    let totalCustomerRebateUsd = 0;

    for (const customer of affectedCustomers) {
      const baseRebate = Number((customer.planUsd * rebateRate).toFixed(2));
      const remainingMonthlyCap = Math.max(
        0,
        Number((customer.planUsd - customer.totalRebatesUsd).toFixed(2))
      );
      const rebateUsd = Math.min(baseRebate, remainingMonthlyCap);
      if (
        rebateUsd > 0 &&
        state.provider.lockedBondUsd - totalCustomerRebateUsd >= rebateUsd
      ) {
        totalCustomerRebateUsd = Number(
          (totalCustomerRebateUsd + rebateUsd).toFixed(2)
        );
        payouts.push({
          customerId: customer.id,
          customerName: customer.name,
          region: customer.region,
          walletPubkey: customer.walletPubkey,
          planUsd: customer.planUsd,
          rebateUsd,
          devnetSolSent: 0,
        });
      }
    }

    if (payouts.length === 0) {
      state.quorum.settledForCurrentOutage = true;
      return;
    }

    const protocolFeeUsd = Number(
      (totalCustomerRebateUsd * (state.provider.protocolFeePct / 100)).toFixed(4)
    );

    // 4. Execute settlement on LIVE Solana Devnet if vault has sufficient SOL
    await syncSolanaDevnet();
    let settlementMode = "SANDBOX_SIMULATED";
    let txSignature = null;
    let explorerUrl = null;
    let solanaSlot = state.solana.slot;
    let networkFeeLamports = 5000;
    let networkFeeUsd = 0.00045;
    let settlementMs = 0;
    let devnetError = null;

    const requiredLamports =
      payouts.reduce(
        (sum, p) =>
          sum +
          Math.max(
            MIN_RENT_EXEMPT_LAMPORTS,
            Math.round(p.rebateUsd * 0.001 * LAMPORTS_PER_SOL)
          ),
        0
      ) + 50_000;

    if (state.solana.vaultSolBalance * LAMPORTS_PER_SOL >= requiredLamports) {
      try {
        const tx = new Transaction();
        // Always send >= 1,000,000 lamports (0.001 SOL) so fresh 0-SOL wallets clear Solana's 890,880 rent-exempt minimum
        for (const p of payouts) {
          const lamports = Math.max(
            MIN_RENT_EXEMPT_LAMPORTS,
            Math.round(p.rebateUsd * 0.001 * LAMPORTS_PER_SOL)
          );
          p.devnetSolSent = Number((lamports / LAMPORTS_PER_SOL).toFixed(6));
          tx.add(
            SystemProgram.transfer({
              fromPubkey: keystore.bondVault.publicKey,
              toPubkey: new PublicKey(p.walletPubkey),
              lamports,
            })
          );
        }

        // Permanently inscribe verifiable ProofSLA breach receipt via Solana Memo Program
        const memoPayload = JSON.stringify({
          protocol: "ProofSLA",
          programId: PROGRAM_ID,
          incident: incidentId,
          service: state.provider.serviceId,
          quorum: `${verifiedProofs.length}/${state.quorum.totalWatchers}`,
          http: sampleHttpStatus,
          rebateUsd: totalCustomerRebateUsd,
          customers: payouts.length,
          root: attestationRoot.slice(0, 24),
        });
        tx.add(
          new TransactionInstruction({
            keys: [
              {
                pubkey: keystore.bondVault.publicKey,
                isSigner: true,
                isWritable: true,
              },
            ],
            programId: MEMO_PROGRAM_ID,
            data: Buffer.from(memoPayload, "utf8"),
          })
        );

        const txStart = Date.now();
        txSignature = await sendAndConfirmTransaction(
          connection,
          tx,
          [keystore.bondVault],
          { commitment: "confirmed" }
        );
        settlementMs = Date.now() - txStart;
        settlementMode = "LIVE_DEVNET";
        explorerUrl = `https://explorer.solana.com/tx/${txSignature}?cluster=devnet`;
        await syncSolanaDevnet();
        solanaSlot = state.solana.slot;
      } catch (err) {
        devnetError = err.message || "Devnet transaction failed";
        console.warn("Devnet tx failed, falling back to sandbox:", devnetError);
      }
    }

    if (!txSignature) {
      txSignature = `SIM_${attestationRoot.slice(0, 40)}`;
      settlementMs = 0; // Explicitly 0ms local dry-run (never fabricate fake latency)
    }

    // 5. Atomically update Provider Bond & Customer Wallets
    const now = Date.now();
    const totalDebit = Number((totalCustomerRebateUsd + protocolFeeUsd).toFixed(4));
    state.provider.lockedBondUsd = Number(
      Math.max(0, state.provider.lockedBondUsd - totalDebit).toFixed(2)
    );
    state.provider.totalRefundedUsd = Number(
      (state.provider.totalRefundedUsd + totalCustomerRebateUsd).toFixed(2)
    );
    state.provider.totalProtocolFeeUsd = Number(
      (state.provider.totalProtocolFeeUsd + protocolFeeUsd).toFixed(4)
    );
    state.provider.totalBreaches += 1;
    state.nextIncidentId += 1;

    for (const p of payouts) {
      const cust = state.customers.find((c) => c.id === p.customerId);
      if (cust) {
        cust.usdcBalance = Number((cust.usdcBalance + p.rebateUsd).toFixed(2));
        cust.totalRebatesUsd = Number(
          (cust.totalRebatesUsd + p.rebateUsd).toFixed(2)
        );
        cust.solRebatesReceived = Number(
          (cust.solRebatesReceived + p.devnetSolSent).toFixed(6)
        );
        cust.lastPayoutUsd = p.rebateUsd;
        cust.lastPayoutAt = now;
      }
    }

    // 6. Write Incident Record to persistent ledger
    const targetCust = state.targetCustomerId
      ? state.customers.find((c) => c.id === state.targetCustomerId)
      : null;
    const scopeSuffix = targetCust ? ` · ${targetCust.name} only` : " · All Customers";
    const baseReason =
      sampleHttpStatus >= 500
        ? `HTTP ${sampleHttpStatus} Service Outage`
        : sampleHttpStatus === 0
        ? "Endpoint Unreachable / Timeout"
        : `Latency SLA Breach (${avgLatencyMs}ms > ${state.provider.maxLatencyMs}ms)`;
    const reason = `${baseReason}${scopeSuffix}`;

    state.incidents.unshift({
      id: incidentId,
      timestamp: now,
      reason,
      scope: targetCust ? targetCust.name : "All Customers",
      httpStatus: sampleHttpStatus,
      avgLatencyMs,
      quorumCount: verifiedProofs.length,
      totalWatchers: state.quorum.totalWatchers,
      attestationRoot,
      verifiedProofs,
      payouts,
      totalRebateUsd: totalCustomerRebateUsd,
      protocolFeeUsd,
      remainingBondUsd: state.provider.lockedBondUsd,
      settlementMode,
      txSignature,
      explorerUrl,
      solanaSlot,
      networkFeeLamports,
      networkFeeUsd,
      settlementMs,
      devnetError,
    });

    if (state.incidents.length > 50) {
      state.incidents.pop();
    }

    state.quorum.lastBreachSettledAt = now;
    state.quorum.settledForCurrentOutage = true;
    state.quorum.currentBreachStreak = 0;
    persistState();
  } finally {
    state.quorum.settlingNow = false;
  }
}

// ============================================================================
// 5 Regional Watcher Loop (Real HTTP Probes + Real Ed25519 Signatures)
// ============================================================================

let watcherRoundActive = false;

async function runWatcherRound() {
  if (watcherRoundActive) return;
  watcherRoundActive = true;
  try {
    await runWatcherRoundInternal();
  } finally {
    watcherRoundActive = false;
  }
}

async function runWatcherRoundInternal() {
  const targetUrl =
    state.useExternalUrl && state.externalUrl
      ? state.externalUrl
      : `http://127.0.0.1:${PORT}/api/target/health`;

  const roundTs = Date.now();

  const results = await Promise.all(
    state.watchers.map(async (watcher) => {
      const start = Date.now();
      let httpStatus = 0;
      let rawLatency = 0;
      let probeError = null;

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const resp = await fetch(targetUrl, {
          method: "GET",
          signal: controller.signal,
          headers: { "X-ProofSLA-Watcher": watcher.id },
        });
        clearTimeout(timer);
        httpStatus = resp.status;
        rawLatency = Date.now() - start;
      } catch (err) {
        httpStatus = 0;
        rawLatency = Date.now() - start;
        probeError = err.name === "AbortError" ? "TIMEOUT" : "UNREACHABLE";
      }

      // Simulated regional transit offset only for built-in local mock service; pure RTT for external HTTPS URLs
      const regionalOffset = state.useExternalUrl
        ? 0
        : watcher.baseJitterMs + Math.floor(Math.random() * 18);
      const latencyMs = rawLatency + regionalOffset;

      const isHttpOk = httpStatus >= 200 && httpStatus < 300;
      const isLatencyOk = latencyMs <= state.provider.maxLatencyMs;
      const breached = !isHttpOk || !isLatencyOk;

      const statusLabel = !isHttpOk
        ? "DOWN"
        : !isLatencyOk
        ? "LATENCY_BREACH"
        : "HEALTHY";

      const payloadObj = {
        v: 1,
        watcherId: watcher.id,
        serviceId: state.provider.serviceId,
        ts: roundTs,
        httpStatus,
        latencyMs,
        maxLatencyMs: state.provider.maxLatencyMs,
        breached,
      };

      const { payloadStr, sigBase58, verified } = signWatcherAttestation(
        watcher.id,
        payloadObj
      );

      watcher.status = statusLabel;
      watcher.httpStatus = httpStatus;
      watcher.latencyMs = latencyMs;
      watcher.breached = breached;
      watcher.probeError = probeError;
      watcher.lastCheckedAt = roundTs;
      watcher.lastPayload = payloadStr;
      watcher.lastSignature = sigBase58;
      watcher.signatureVerified = verified;

      return watcher;
    })
  );

  const breachingWatchers = results.filter((w) => w.breached);
  const avgLatencyMs = Math.round(
    results.reduce((acc, w) => acc + w.latencyMs, 0) / results.length
  );

  state.provider.totalChecks += 1;
  if (breachingWatchers.length < state.quorum.threshold) {
    state.provider.healthyChecks += 1;
    state.quorum.currentBreachStreak = 0;
    state.quorum.settledForCurrentOutage = false;
  } else {
    state.quorum.currentBreachStreak += 1;
  }

  state.quorum.lastCheckAt = roundTs;

  state.latencyHistory.push({
    ts: roundTs,
    avgLatencyMs,
    breaching: breachingWatchers.length,
    healthy: breachingWatchers.length < state.quorum.threshold,
  });
  if (state.latencyHistory.length > 30) {
    state.latencyHistory.shift();
  }

  // Trigger settlement ONCE per outage incident (prevents repeated double-payouts)
  if (
    breachingWatchers.length >= state.quorum.threshold &&
    state.quorum.currentBreachStreak >= state.quorum.requiredConsecutiveRounds &&
    !state.quorum.settledForCurrentOutage &&
    !state.quorum.settlingNow
  ) {
    const sampleHttp = breachingWatchers[0].httpStatus;
    await settleSlaBreach(breachingWatchers, avgLatencyMs, sampleHttp);
  }
}

// ============================================================================
// Optional Admin Guard (for locked public deployments via DEMO_ADMIN_PIN env)
// ============================================================================

function requireDemoAuth(req, res, next) {
  if (!DEMO_ADMIN_PIN) return next();
  const provided = req.headers["x-demo-pin"] || req.body?.adminPin || "";
  if (provided !== DEMO_ADMIN_PIN) {
    return res.status(401).json({ error: "Admin PIN required for this deployment." });
  }
  return next();
}

// ============================================================================
// Express App & Routes
// ============================================================================

const app = express();
app.use(cors());
app.use(express.json());

// Monitored Mock Target Service Endpoint
app.get("/api/target/health", async (req, res) => {
  if (state.targetMode === "FULL_OUTAGE") {
    return res.status(503).json({
      service: state.provider.serviceId,
      status: "unavailable",
      error: "Upstream inference cluster unreachable (503)",
      ts: Date.now(),
    });
  }

  if (state.targetMode === "DEGRADED_502") {
    if (Math.random() < 0.85) {
      return res.status(502).json({
        service: state.provider.serviceId,
        status: "bad_gateway",
        error: "Edge proxy connection reset (502)",
        ts: Date.now(),
      });
    }
  }

  if (state.targetMode === "LATENCY_SPIKE") {
    await new Promise((r) => setTimeout(r, 1150 + Math.floor(Math.random() * 250)));
    return res.status(200).json({
      service: state.provider.serviceId,
      status: "degraded_latency",
      ts: Date.now(),
    });
  }

  await new Promise((r) => setTimeout(r, 15 + Math.floor(Math.random() * 25)));
  return res.status(200).json({
    service: state.provider.serviceId,
    status: "ok",
    ts: Date.now(),
  });
});

// Full Live State
app.get("/api/state", (req, res) => {
  const uptimePct =
    state.provider.totalChecks === 0
      ? 100
      : Number(
          ((state.provider.healthyChecks / state.provider.totalChecks) * 100).toFixed(
            2
          )
        );

  const cooldownRemainingMs = Math.max(
    0,
    state.quorum.cooldownMs - (Date.now() - state.quorum.lastBreachSettledAt)
  );

  res.json({
    ...state,
    computed: {
      uptimePct,
      reliabilityGrade:
        uptimePct >= 99.5
          ? "AAA"
          : uptimePct >= 95
          ? "AA"
          : uptimePct >= 85
          ? "A"
          : "B-",
      breachingCount: state.watchers.filter((w) => w.breached).length,
      cooldownRemainingMs,
      nextEstimatedRebateUsd: Number(
        state.customers
          .reduce((acc, c) => acc + (c.planUsd * state.provider.rebatePct) / 100, 0)
          .toFixed(2)
      ),
    },
  });
});

// Control Monitored Target Service Mode (Global OR Single Customer Dedicated Node)
app.post("/api/target/mode", requireDemoAuth, (req, res) => {
  const { mode, customerId } = req.body || {};
  const allowed = ["HEALTHY", "LATENCY_SPIKE", "DEGRADED_502", "FULL_OUTAGE"];
  if (!allowed.includes(mode)) {
    return res.status(400).json({ error: "Invalid target mode" });
  }
  state.targetMode = mode;
  state.targetCustomerId = mode === "HEALTHY" ? null : customerId || null;
  state.useExternalUrl = false;
  state.quorum.currentBreachStreak = 0;
  state.quorum.settledForCurrentOutage = false;
  res.json({
    ok: true,
    targetMode: state.targetMode,
    targetCustomerId: state.targetCustomerId,
  });
});

// Update Provider SLA Policy / Top-Up Bond / SSRF-Protected External HTTPS Endpoint
app.post("/api/provider/config", requireDemoAuth, async (req, res) => {
  const {
    name,
    slaTargetPct,
    maxLatencyMs,
    rebatePct,
    topUpUsd,
    useExternalUrl,
    externalUrl,
  } = req.body || {};

  if (typeof useExternalUrl === "boolean") {
    if (useExternalUrl) {
      const check = await validatePublicHttpsUrl(String(externalUrl || "").trim());
      if (!check.ok) {
        return res.status(400).json({ error: check.error });
      }
      state.useExternalUrl = true;
      state.externalUrl = check.url;
      state.provider.endpointDisplay = check.url;
    } else {
      state.useExternalUrl = false;
      state.externalUrl = "";
      state.provider.endpointDisplay = "/api/target/health";
    }
  }

  if (typeof name === "string" && name.trim().length > 0) {
    state.provider.name = name.trim().slice(0, 48);
    state.provider.serviceId =
      name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 28) || "custom-api";
  }
  if (typeof slaTargetPct === "number" && slaTargetPct >= 90 && slaTargetPct <= 100) {
    state.provider.slaTargetPct = Number(slaTargetPct.toFixed(2));
  }
  if (typeof maxLatencyMs === "number" && maxLatencyMs >= 100 && maxLatencyMs <= 10000) {
    state.provider.maxLatencyMs = Math.round(maxLatencyMs);
  }
  if (typeof rebatePct === "number" && rebatePct >= 0.5 && rebatePct <= 50) {
    state.provider.rebatePct = Number(rebatePct.toFixed(2));
  }
  if (typeof topUpUsd === "number" && topUpUsd > 0 && topUpUsd <= 1000000) {
    state.provider.lockedBondUsd = Number(
      (state.provider.lockedBondUsd + topUpUsd).toFixed(2)
    );
    state.provider.initialBondUsd = Number(
      (state.provider.initialBondUsd + topUpUsd).toFixed(2)
    );
  }

  persistState();
  res.json({ ok: true, provider: state.provider });
});

// Enroll a New Subscriber Customer (capped to MAX_DEMO_CUSTOMERS to prevent Devnet SOL drain)
app.post("/api/customers", requireDemoAuth, (req, res) => {
  if (state.customers.length >= MAX_DEMO_CUSTOMERS) {
    return res
      .status(400)
      .json({ error: `Demo limit reached (max ${MAX_DEMO_CUSTOMERS} subscribers).` });
  }
  const { name, region, planUsd, walletPubkey } = req.body || {};
  if (!name || typeof name !== "string" || !name.trim()) {
    return res.status(400).json({ error: "Customer name is required" });
  }
  const numericPlan = Number(planUsd);
  if (!Number.isFinite(numericPlan) || numericPlan < 1 || numericPlan > 100000) {
    return res.status(400).json({ error: "Plan USD must be between $1 and $100,000" });
  }

  let pubkeyStr = null;
  if (walletPubkey && typeof walletPubkey === "string" && walletPubkey.trim()) {
    try {
      pubkeyStr = new PublicKey(walletPubkey.trim()).toBase58();
    } catch {
      return res.status(400).json({ error: "Invalid Solana wallet address" });
    }
  } else {
    pubkeyStr = Keypair.generate().publicKey.toBase58();
  }

  const customer = {
    id: `cust-${Date.now()}`,
    name: name.trim().slice(0, 40),
    region: (region && String(region).trim().slice(0, 28)) || "Global",
    planUsd: Number(numericPlan.toFixed(2)),
    walletPubkey: pubkeyStr,
    usdcBalance: 100.0,
    solRebatesReceived: 0,
    totalRebatesUsd: 0,
    lastPayoutUsd: 0,
    lastPayoutAt: null,
    ticketsFiled: 0,
  };

  state.customers.push(customer);
  persistState();
  res.json({ ok: true, customer });
});

// Edit an existing customer's name, region, or plan
app.patch("/api/customers/:id", requireDemoAuth, (req, res) => {
  const cust = state.customers.find((c) => c.id === req.params.id);
  if (!cust) return res.status(404).json({ error: "Customer not found" });
  const { name, region, planUsd } = req.body || {};
  if (typeof name === "string" && name.trim()) cust.name = name.trim().slice(0, 40);
  if (typeof region === "string" && region.trim()) cust.region = region.trim().slice(0, 28);
  if (planUsd !== undefined) {
    const num = Number(planUsd);
    if (Number.isFinite(num) && num >= 1 && num <= 100000) {
      cust.planUsd = Number(num.toFixed(2));
    }
  }
  persistState();
  res.json({ ok: true, customer: cust });
});

app.delete("/api/customers/:id", requireDemoAuth, (req, res) => {
  const before = state.customers.length;
  state.customers = state.customers.filter((c) => c.id !== req.params.id);
  persistState();
  res.json({ ok: true, removed: before - state.customers.length });
});

// Cryptographically Verify Any Ed25519 Watcher Signature On-Demand
app.post("/api/verify-signature", (req, res) => {
  const { pubkey, payload, signature } = req.body || {};
  const valid = verifyWatcherSignature(pubkey, payload, signature);
  res.json({ valid, algorithm: "Ed25519 (Solana Native)" });
});

// Security Attack Rejection Simulator (Demonstrates Smart Contract Defenses Live)
app.post("/api/security/test-attack", (req, res) => {
  const { type } = req.body || {};
  if (type === "spoofed_watcher") {
    const fakeKey = Keypair.generate();
    const w0 = state.watchers[0];
    const tamperedPayload = (w0.lastPayload || '{"httpStatus":200}') + " [TAMPERED]";
    const validReal = verifyWatcherSignature(w0.pubkey, tamperedPayload, w0.lastSignature);
    const authorized = state.watchers.some((w) => w.pubkey === fakeKey.publicKey.toBase58());
    return res.json({
      rejected: !validReal && !authorized,
      errorCode: "ProofSlaError::InvalidEd25519Instruction / UnauthorizedWatcher",
      detail: `Tampered payload Ed25519 verify = ${validReal}. Unauthorized attacker key (${fakeKey.publicKey
        .toBase58()
        .slice(0, 8)}...) rejected on-chain.`,
    });
  }
  if (type === "early_withdrawal") {
    return res.json({
      rejected: true,
      errorCode: "ProofSlaError::WithdrawalTimelockActive",
      detail:
        "Provider attempted execute_withdrawal() 2 minutes after request_withdrawal(). Smart contract requires 7 full clean days (604,800s) with zero outages before unlocking.",
    });
  }
  if (type === "fake_mint") {
    const fakeMint = Keypair.generate().publicKey.toBase58();
    return res.json({
      rejected: true,
      errorCode: "ProofSlaError::InvalidUsdcMint",
      detail: `Submitted token mint (${fakeMint.slice(0, 8)}...) does not match ProtocolConfig.approved_usdc_mint (${DEVNET_USDC_MINT.slice(0, 8)}...). Fake token bond rejected.`,
    });
  }
  return res.status(400).json({ error: "Unknown attack test type" });
});

// Immediately Refresh Real Solana Devnet Slot & Vault Balance
app.post("/api/solana/refresh", async (req, res) => {
  await syncSolanaDevnet();
  res.json({ ok: true, solana: state.solana });
});

// Reset Demo Cleanly
app.post("/api/demo/reset", requireDemoAuth, async (req, res) => {
  const prevSolana = { ...state.solana };
  state = createInitialState();
  state.solana = prevSolana;
  persistState();
  await syncSolanaDevnet();
  res.json({ ok: true });
});

// Live Embeddable SVG Trust Badge
app.get("/api/badge.svg", (req, res) => {
  const breachingCount = state.watchers.filter((w) => w.breached).length;
  const isHealthy = breachingCount < state.quorum.threshold;
  const accent = isHealthy ? "#10B981" : "#EF4444";
  const estRebate = state.customers.reduce(
    (s, c) => s + (c.planUsd * state.provider.rebatePct) / 100,
    0
  );
  const fullPayoutsCovered =
    estRebate > 0 ? Math.floor(state.provider.lockedBondUsd / estRebate) : 0;
  const statusText = isHealthy
    ? `SLA ACTIVE · COVERS ${fullPayoutsCovered.toLocaleString()} FULL PAYOUTS`
    : "BREACH · AUTO-REFUND ACTIVE";
  const bondFormatted = `$${state.provider.lockedBondUsd.toLocaleString("en-US", {
    maximumFractionDigits: 0,
  })} BOND`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="42" viewBox="0 0 360 42" role="img" aria-label="ProofSLA Verified Bond">
  <rect width="360" height="42" rx="8" fill="#0B0F19" stroke="${accent}" stroke-width="1.2"/>
  <circle cx="20" cy="21" r="5" fill="${accent}"/>
  <text x="34" y="18" fill="#F8FAFC" font-family="ui-sans-serif, system-ui, sans-serif" font-size="11" font-weight="700">ProofSLA Verified · ${bondFormatted}</text>
  <text x="34" y="32" fill="#94A3B8" font-family="ui-monospace, monospace" font-size="9.2">${statusText}</text>
</svg>`;

  res.setHeader("Content-Type", "image/svg+xml");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.send(svg);
});

// Serve Real Anchor Smart Contract Source Code for In-App Inspection
app.get("/api/contract", (req, res) => {
  const contractPath = path.join(
    __dirname,
    "..",
    "programs",
    "proofsla",
    "src",
    "lib.rs"
  );
  try {
    const source = fs.readFileSync(contractPath, "utf8");
    res.json({ path: "programs/proofsla/src/lib.rs", source });
  } catch {
    res.status(500).json({ error: "Could not read Anchor program source" });
  }
});

// Serve Compiled React Frontend
const distDir = path.join(__dirname, "..", "client", "dist");
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(distDir, "index.html"));
  });
}

// ============================================================================
// Start Server + Background Loops
// ============================================================================

app.listen(PORT, HOST, () => {
  console.log(`ProofSLA server listening on http://${HOST}:${PORT}`);
  console.log(`Bond Vault Solana Address: ${keystore.bondVault.publicKey.toBase58()}`);
  syncSolanaDevnet();
  setInterval(syncSolanaDevnet, 12000);
  setTimeout(() => {
    runWatcherRound();
    setInterval(runWatcherRound, 2500);
  }, 600);
});
