import React, { useEffect, useState, useRef } from "react";
import {
  ShieldCheck,
  Activity,
  Zap,
  AlertOctagon,
  Clock,
  RotateCcw,
  Plus,
  Trash2,
  ExternalLink,
  CheckCircle2,
  FileCode2,
  Sliders,
  Calculator,
  Radio,
  Copy,
  Check,
  Sparkles,
} from "lucide-react";
import EconomicsComparator from "./components/EconomicsComparator.jsx";
import ContractViewer from "./components/ContractViewer.jsx";
import ProviderSetup from "./components/ProviderSetup.jsx";
import DevnetModal from "./components/DevnetModal.jsx";
import ProofModal from "./components/ProofModal.jsx";

function shortAddr(addr) {
  if (!addr || addr.length < 12) return addr || "";
  return `${addr.slice(0, 4)}...${addr.slice(-4)}`;
}

function formatTime(ts) {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function LatencySparkline({ history, maxLatencyMs }) {
  if (!history || history.length < 2) {
    return (
      <div className="h-24 flex items-center justify-center text-xs font-mono text-slate-500">
        Collecting live watcher telemetry...
      </div>
    );
  }

  const width = 520;
  const height = 92;
  const maxVal = Math.max(
    maxLatencyMs * 1.35,
    ...history.map((d) => d.avgLatencyMs),
    300
  );
  const slaY = height - (maxLatencyMs / maxVal) * (height - 14) - 6;

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-24 overflow-visible"
        preserveAspectRatio="none"
      >
        {/* SLA Threshold Line */}
        <line
          x1={0}
          y1={slaY}
          x2={width}
          y2={slaY}
          stroke="#F59E0B"
          strokeOpacity="0.45"
          strokeDasharray="4 4"
          strokeWidth="1"
        />
        <text
          x={width - 4}
          y={Math.max(11, slaY - 4)}
          textAnchor="end"
          fill="#F59E0B"
          fontSize="9"
          fontFamily="ui-monospace, monospace"
        >
          SLA Limit ({maxLatencyMs}ms)
        </text>

        {/* Bars per probe */}
        {history.map((pt, i) => {
          const barW = Math.max(4, (width - 20) / 30 - 3);
          const x = (i / Math.max(1, history.length - 1)) * (width - barW - 4);
          const normH = Math.max(
            6,
            (Math.min(pt.avgLatencyMs, maxVal) / maxVal) * (height - 16)
          );
          const y = height - normH;
          const color = !pt.healthy
            ? "#EF4444"
            : pt.avgLatencyMs > maxLatencyMs * 0.8
            ? "#F59E0B"
            : "#10B981";
          return (
            <rect
              key={pt.ts + "-" + i}
              x={x}
              y={y}
              width={barW}
              height={normH}
              rx={2}
              fill={color}
              fillOpacity={0.85}
            />
          );
        })}
      </svg>
    </div>
  );
}

export default function App() {
  const [state, setState] = useState(null);
  const [activeTab, setActiveTab] = useState("console");
  const [devnetOpen, setDevnetOpen] = useState(false);
  const [proofModalItem, setProofModalItem] = useState(null);
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustRegion, setNewCustRegion] = useState("Lagos, NG");
  const [newCustPlan, setNewCustPlan] = useState("39");
  const [newCustWallet, setNewCustWallet] = useState("");
  const [addError, setAddError] = useState("");
  const [flashIncidentId, setFlashIncidentId] = useState(null);
  const [copiedBadge, setCopiedBadge] = useState(false);
  const prevIncidentCountRef = useRef(0);

  async function fetchState() {
    try {
      const res = await fetch("/api/state");
      if (!res.ok) return;
      const data = await res.json();
      setState(data);

      const incCount = data.incidents?.length || 0;
      if (incCount > prevIncidentCountRef.current && data.incidents[0]) {
        setFlashIncidentId(data.incidents[0].id);
        setTimeout(() => setFlashIncidentId(null), 6500);
      }
      prevIncidentCountRef.current = incCount;
    } catch {
      // transient network error while polling
    }
  }

  useEffect(() => {
    fetchState();
    const timer = setInterval(fetchState, 1200);
    return () => clearInterval(timer);
  }, []);

  async function setTargetMode(mode, customerId = null) {
    await fetch("/api/target/mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, customerId }),
    });
    fetchState();
  }

  async function resetDemo() {
    await fetch("/api/demo/reset", { method: "POST" });
    prevIncidentCountRef.current = 0;
    setFlashIncidentId(null);
    fetchState();
  }

  async function handleAddCustomer(e) {
    e.preventDefault();
    setAddError("");
    const res = await fetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newCustName,
        region: newCustRegion,
        planUsd: Number(newCustPlan),
        walletPubkey: newCustWallet.trim() || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAddError(data.error || "Could not add customer");
      return;
    }
    setNewCustName("");
    setNewCustWallet("");
    setShowAddCustomer(false);
    fetchState();
  }

  async function removeCustomer(id) {
    await fetch(`/api/customers/${id}`, { method: "DELETE" });
    fetchState();
  }

  function copyQuickBadge() {
    const origin = window.location.origin;
    navigator.clipboard.writeText(
      `<a href="${origin}"><img src="${origin}/api/badge.svg" alt="ProofSLA Verified Uptime Bond" /></a>`
    );
    setCopiedBadge(true);
    setTimeout(() => setCopiedBadge(false), 1800);
  }

  if (!state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#080B12] text-slate-300 font-mono text-sm">
        <div className="flex items-center gap-3">
          <div className="h-3 w-3 rounded-full bg-emerald-400 animate-ping" />
          Connecting to ProofSLA Watchers & Solana Devnet...
        </div>
      </div>
    );
  }

  const { provider, solana, quorum, watchers, customers, incidents, computed } =
    state;
  const isOutageActive = computed.breachingCount >= quorum.threshold;
  const latestIncident = incidents[0] || null;
  const isLiveDevnet = solana.mode === "LIVE_DEVNET";
  const targetCustomerObj = state.targetCustomerId
    ? customers.find((c) => c.id === state.targetCustomerId)
    : null;

  return (
    <div className="min-h-screen pb-14 text-slate-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#080B12]/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Brand Logo */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400/20 to-cyan-400/20 border border-emerald-400/40">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-white">
                  ProofSLA
                </span>
                <span className="hidden sm:inline-block rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-emerald-300 border border-emerald-500/25">
                  SOLANA
                </span>
              </div>
              <p className="hidden sm:block text-[11px] text-slate-400">
                Auto-Enforced Uptime Bonds & Instant Micro-Rebates
              </p>
            </div>
          </div>

          {/* Center Tabs */}
          <nav className="hidden md:flex items-center gap-1 rounded-xl border border-slate-800 bg-[#0F1420] p-1">
            {[
              { id: "console", label: "Live Console", icon: Activity },
              { id: "economics", label: "Why Solana?", icon: Calculator },
              { id: "setup", label: "Provider & Badge", icon: Sliders },
              { id: "contract", label: "Smart Contract", icon: FileCode2 },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Right Solana Devnet Status */}
          <div className="flex items-center gap-2.5">
            {solana.slot && (
              <div className="hidden lg:flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0F1420] px-2.5 py-1.5 text-[11px] font-mono text-slate-400 tabular-nums">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Devnet #{solana.slot.toLocaleString()}
              </div>
            )}
            <button
              onClick={() => setDevnetOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-mono font-semibold border transition ${
                isLiveDevnet
                  ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                  : "border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20"
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              {isLiveDevnet
                ? `LIVE DEVNET (${solana.vaultSolBalance.toFixed(2)} SOL)`
                : "SANDBOX · FUND DEVNET"}
            </button>
          </div>
        </div>

        {/* Mobile Tab Switcher */}
        <div className="flex md:hidden border-t border-slate-800 px-3 py-2 gap-1 overflow-x-auto">
          {[
            { id: "console", label: "Live Console" },
            { id: "economics", label: "Why Solana?" },
            { id: "setup", label: "Provider & Badge" },
            { id: "contract", label: "Smart Contract" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 rounded-lg px-3 py-1 text-xs font-semibold ${
                activeTab === tab.id
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-slate-400"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 pt-6 space-y-6">
        {activeTab === "economics" && <EconomicsComparator />}
        {activeTab === "setup" && (
          <ProviderSetup state={state} onRefresh={fetchState} />
        )}
        {activeTab === "contract" && (
          <ContractViewer
            programId={solana.programId}
            vaultPubkey={provider.vaultPubkey}
          />
        )}

        {activeTab === "console" && (
          <>
            {/* Live Outage Demo Control Bar */}
            <section className="rounded-2xl border border-slate-800 bg-[#0F1420] p-4 sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-mono font-semibold border ${
                        isOutageActive
                          ? "bg-rose-500/15 text-rose-300 border-rose-500/40 animate-pulse"
                          : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isOutageActive ? "bg-rose-400" : "bg-emerald-400"
                        }`}
                      />
                      {isOutageActive
                        ? targetCustomerObj
                          ? `SINGLE-CUSTOMER OUTAGE (${targetCustomerObj.name.toUpperCase()})`
                          : "GLOBAL SLA BREACH (ALL CUSTOMERS)"
                        : "ALL SYSTEMS HEALTHY"}
                    </span>
                    <span className="text-xs font-mono text-slate-400">
                      Endpoint:{" "}
                      <span className="text-slate-200">
                        {provider.endpointDisplay}
                      </span>
                    </span>
                  </div>
                  <h1 className="mt-1.5 text-xl sm:text-2xl font-bold text-white tracking-tight">
                    {provider.name}
                  </h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Promised SLA:{" "}
                    <span className="text-slate-200 font-mono">
                      {provider.slaTargetPct}% Uptime · &lt;{provider.maxLatencyMs}ms latency
                    </span>{" "}
                    · Auto-Penalty:{" "}
                    <span className="text-emerald-400 font-mono font-semibold">
                      {provider.rebatePct}% instant USDC rebate
                    </span>{" "}
                    (${computed.nextEstimatedRebateUsd.toFixed(2)} across {customers.length} customers)
                  </p>
                </div>

                {/* Simulator Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setTargetMode("HEALTHY")}
                    className={`rounded-lg px-3 py-2 text-xs font-semibold border transition ${
                      state.targetMode === "HEALTHY" && !state.useExternalUrl
                        ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-700 bg-[#080B12] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    ● Healthy (200)
                  </button>
                  <button
                    onClick={() => setTargetMode("LATENCY_SPIKE")}
                    className={`rounded-lg px-3 py-2 text-xs font-semibold border transition ${
                      state.targetMode === "LATENCY_SPIKE" && !state.useExternalUrl
                        ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                        : "border-slate-700 bg-[#080B12] text-slate-300 hover:border-amber-500/40"
                    }`}
                  >
                    ▲ Slow (&gt;1.1s)
                  </button>
                  <button
                    onClick={() => setTargetMode("FULL_OUTAGE", null)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition shadow-lg ${
                      state.targetMode === "FULL_OUTAGE" &&
                      !state.targetCustomerId &&
                      !state.useExternalUrl
                        ? "bg-rose-500 text-white shadow-rose-500/25 ring-2 ring-rose-400/60"
                        : "bg-rose-600 text-white hover:bg-rose-500 shadow-rose-600/20"
                    }`}
                  >
                    <AlertOctagon className="h-3.5 w-3.5" />
                    Crash All Customers (503)
                  </button>
                  <button
                    onClick={resetDemo}
                    title="Reset demo state"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-xs font-medium text-slate-400 hover:text-white hover:border-slate-500 transition"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset
                  </button>
                </div>
              </div>

              {/* Settlement Celebration Toast Banner */}
              {flashIncidentId && latestIncident && (
                <div className="mt-4 rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Sparkles className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-bold text-emerald-300">
                        SLA Breach #{latestIncident.id} Settled{" "}
                        {latestIncident.settlementMode === "LIVE_DEVNET"
                          ? `on Solana Devnet in ${latestIncident.settlementMs}ms!`
                          : "(Sandbox Dry-Run — Fund Vault for Live Devnet Tx)"}
                      </div>
                      <div className="text-xs text-slate-200 mt-0.5">
                        <strong>{latestIncident.payouts.length} customer{latestIncident.payouts.length === 1 ? "" : "s"}</strong> received{" "}
                        <strong className="font-mono text-emerald-300">
                          ${latestIncident.totalRebateUsd.toFixed(2)} USDC
                        </strong>{" "}
                        (capped ≤100%/mo) —{" "}
                        <strong className="text-white">0 support tickets filed.</strong>
                      </div>
                      {latestIncident.devnetError && (
                        <div className="text-[11px] font-mono text-amber-300 mt-1">
                          ⚠ Devnet RPC note: {latestIncident.devnetError}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() =>
                        setProofModalItem({
                          type: "incident",
                          data: latestIncident,
                        })
                      }
                      className="rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 transition"
                    >
                      Inspect Ed25519 Proofs
                    </button>
                    {latestIncident.explorerUrl && (
                      <a
                        href={latestIncident.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-300 transition"
                      >
                        Solana Explorer <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* 4 KPI Metric Cards */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-800 bg-[#0F1420] p-5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Provider&apos;s Shared Bond</span>
                  <button
                    onClick={() => setDevnetOpen(true)}
                    className="font-mono text-[11px] text-cyan-400 hover:underline"
                  >
                    {shortAddr(provider.vaultPubkey)}
                  </button>
                </div>
                <div className="mt-2 text-2xl font-bold font-mono text-white tabular-nums">
                  $
                  {provider.lockedBondUsd.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                  <span className="ml-1.5 text-xs font-normal text-slate-400">
                    USDC
                  </span>
                </div>
                <div className="mt-1.5 text-[11px] text-slate-400 font-mono">
                  1 shared deposit covering all {customers.length} users
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-[#0F1420] p-5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Verified Uptime Score</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-mono font-bold ${
                      computed.uptimePct >= 95
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    GRADE {computed.reliabilityGrade}
                  </span>
                </div>
                <div className="mt-2 text-2xl font-bold font-mono text-white tabular-nums">
                  {computed.uptimePct.toFixed(2)}%
                </div>
                <div className="mt-1.5 text-[11px] text-slate-400 font-mono tabular-nums">
                  {provider.healthyChecks}/{provider.totalChecks} verified rounds ·{" "}
                  {provider.totalBreaches} breach{provider.totalBreaches === 1 ? "" : "es"}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-[#0F1420] p-5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Auto-Refunded to Users</span>
                  <span className="text-[11px] font-mono text-emerald-400">
                    0 tickets
                  </span>
                </div>
                <div className="mt-2 text-2xl font-bold font-mono text-emerald-400 tabular-nums">
                  $
                  {provider.totalRefundedUsd.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                  <span className="ml-1.5 text-xs font-normal text-slate-400">
                    USDC
                  </span>
                </div>
                <div className="mt-1.5 text-[11px] text-slate-400 font-mono tabular-nums">
                  Protocol fee (0.5%): ${provider.totalProtocolFeeUsd.toFixed(4)}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-[#0F1420] p-5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Last Settlement Mode</span>
                  <Zap className="h-3.5 w-3.5 text-emerald-400" />
                </div>
                <div className="mt-2 text-2xl font-bold font-mono text-white tabular-nums">
                  {latestIncident
                    ? latestIncident.settlementMode === "LIVE_DEVNET"
                      ? `${latestIncident.settlementMs}ms`
                      : "Dry-Run"
                    : isLiveDevnet
                    ? "Devnet Ready"
                    : "Sandbox"}
                </div>
                <div className="mt-1.5 text-[11px] text-slate-400 font-mono">
                  {latestIncident && latestIncident.settlementMode === "LIVE_DEVNET"
                    ? "Confirmed on Solana Devnet"
                    : "Fund Devnet vault for live on-chain tx"}
                </div>
              </div>
            </section>

            {/* Core 2-Column Interactive Grid */}
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* LEFT: 5 Global Watchers + Consensus Quorum + Sparkline */}
              <div className="lg:col-span-6 space-y-5">
                <div className="rounded-2xl border border-slate-800 bg-[#0F1420] p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Radio className="h-4 w-4 text-emerald-400" />
                      <h2 className="text-sm font-bold text-white">
                        Independent Global Watcher Quorum
                      </h2>
                    </div>
                    <span className="font-mono text-xs text-slate-400">
                      Quorum: <strong className="text-white">4 / 5</strong> Ed25519
                    </span>
                  </div>

                  {/* Quorum Progress Bar */}
                  <div className="mt-4 rounded-xl border border-slate-800 bg-[#080B12] p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">
                        {quorum.settlingNow
                          ? "Settling atomic payout on Solana..."
                          : isOutageActive && quorum.settledForCurrentOutage
                          ? "Paid ONCE for this outage (anti-double-pay lock) — click Healthy (200) to recover"
                          : isOutageActive
                          ? `Breach Quorum Hit (${computed.breachingCount}/5) — Confirming Round ${quorum.currentBreachStreak}/${quorum.requiredConsecutiveRounds}`
                          : "Consensus Healthy — No SLA Breach"}
                      </span>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          isOutageActive ? "text-rose-400" : "text-emerald-400"
                        }`}
                      >
                        {computed.breachingCount} / {quorum.totalWatchers}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isOutageActive ? "bg-rose-500" : "bg-emerald-500"
                        }`}
                        style={{
                          width: `${
                            isOutageActive
                              ? Math.min(
                                  100,
                                  (computed.breachingCount / quorum.totalWatchers) * 100
                                )
                              : 100
                          }%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* 5 Regional Watcher Rows */}
                  <div className="mt-4 space-y-2.5">
                    {watchers.map((w) => {
                      const isDown = w.status === "DOWN";
                      const isSlow = w.status === "LATENCY_BREACH";
                      return (
                        <div
                          key={w.id}
                          className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 transition ${
                            isDown
                              ? "border-rose-500/40 bg-rose-950/20"
                              : isSlow
                              ? "border-amber-500/40 bg-amber-950/20"
                              : "border-slate-800/90 bg-[#080B12]"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                                isDown
                                  ? "bg-rose-500 animate-pulse"
                                  : isSlow
                                  ? "bg-amber-400 animate-pulse"
                                  : "bg-emerald-400"
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-white">
                                  {w.name}
                                </span>
                                <span className="text-[11px] text-slate-400 truncate">
                                  {w.city}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono text-slate-500">
                                Key: {shortAddr(w.pubkey)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <div className="text-right font-mono">
                              <div
                                className={`text-xs font-bold tabular-nums ${
                                  isDown
                                    ? "text-rose-400"
                                    : isSlow
                                    ? "text-amber-300"
                                    : "text-emerald-400"
                                }`}
                              >
                                {w.httpStatus === 0 ? "ERR" : `HTTP ${w.httpStatus}`}
                              </div>
                              <div className="text-[11px] text-slate-400 tabular-nums">
                                {w.latencyMs}ms
                              </div>
                            </div>

                            <button
                              onClick={() =>
                                setProofModalItem({ type: "watcher", data: w })
                              }
                              className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-1 text-[10px] font-mono text-emerald-300 hover:border-emerald-500/50 hover:bg-slate-800 transition"
                              title="Inspect real Ed25519 signature"
                            >
                              Sig ✓
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Live Latency Sparkline */}
                  <div className="mt-5 pt-4 border-t border-slate-800">
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-medium text-slate-400">
                        Live Global Probe Latency (last 30 checks)
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        Polling every 2.5s
                      </span>
                    </div>
                    <LatencySparkline
                      history={state.latencyHistory}
                      maxLatencyMs={provider.maxLatencyMs}
                    />
                  </div>
                </div>
              </div>

              {/* RIGHT: Enrolled Customers Receiving Instant Auto-Rebates */}
              <div className="lg:col-span-6 space-y-5">
                <div className="rounded-2xl border border-slate-800 bg-[#0F1420] p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-bold text-white">
                        Subscribed Customer Wallets (Zero-Ticket Payouts)
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Every enrolled business receives instant USDC the moment 4/5 watchers sign an outage.
                      </p>
                    </div>
                    <button
                      onClick={() => setShowAddCustomer((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" /> Enroll Customer
                    </button>
                  </div>

                  {/* Inline Enroll Customer Form */}
                  {showAddCustomer && (
                    <form
                      onSubmit={handleAddCustomer}
                      className="mt-4 rounded-xl border border-emerald-500/30 bg-[#080B12] p-4 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          required
                          placeholder="Company Name (e.g. Judge Co.)"
                          value={newCustName}
                          onChange={(e) => setNewCustName(e.target.value)}
                          className="rounded-lg border border-slate-700 bg-[#0F1420] px-3 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                        />
                        <input
                          placeholder="City / Country"
                          value={newCustRegion}
                          onChange={(e) => setNewCustRegion(e.target.value)}
                          className="rounded-lg border border-slate-700 bg-[#0F1420] px-3 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                        />
                        <input
                          type="number"
                          min={1}
                          step={1}
                          required
                          placeholder="Monthly Plan ($)"
                          value={newCustPlan}
                          onChange={(e) => setNewCustPlan(e.target.value)}
                          className="rounded-lg border border-slate-700 bg-[#0F1420] px-3 py-1.5 text-xs font-mono text-white focus:border-emerald-400 focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          placeholder="Optional Solana Wallet Address (auto-generated if blank)"
                          value={newCustWallet}
                          onChange={(e) => setNewCustWallet(e.target.value)}
                          className="flex-1 rounded-lg border border-slate-700 bg-[#0F1420] px-3 py-1.5 text-xs font-mono text-cyan-200 focus:border-emerald-400 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition"
                        >
                          Add Wallet
                        </button>
                      </div>
                      {addError && (
                        <div className="text-xs text-rose-400">{addError}</div>
                      )}
                    </form>
                  )}

                  {/* Customer Wallet Cards */}
                  <div className="mt-4 space-y-3">
                    {customers.map((c) => {
                      const expectedRebate = (
                        (c.planUsd * provider.rebatePct) /
                        100
                      ).toFixed(2);
                      const recentlyPaid =
                        c.lastPayoutAt && Date.now() - c.lastPayoutAt < 8000;

                      return (
                        <div
                          key={c.id}
                          className={`rounded-xl border border-slate-800 bg-[#080B12] p-3.5 transition ${
                            recentlyPaid ? "animate-payout-flash" : ""
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-white">
                                  {c.name}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  {c.region}
                                </span>
                                {recentlyPaid && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-300 border border-emerald-400/40">
                                    <CheckCircle2 className="h-3 w-3" /> +$
                                    {c.lastPayoutUsd.toFixed(2)} AUTO-CREDITED
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-400">
                                <a
                                  href={`https://explorer.solana.com/address/${c.walletPubkey}?cluster=devnet`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-cyan-400 hover:underline"
                                >
                                  {shortAddr(c.walletPubkey)}
                                </a>
                                <span>Plan: ${c.planUsd}/mo</span>
                                <span className="text-emerald-400/90">
                                  Rebate: ${expectedRebate}/breach
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                onClick={() => setTargetMode("FULL_OUTAGE", c.id)}
                                className={`rounded-md px-2 py-1 text-[10px] font-bold border transition ${
                                  state.targetMode === "FULL_OUTAGE" &&
                                  state.targetCustomerId === c.id
                                    ? "bg-rose-500 text-white border-rose-400"
                                    : "bg-rose-500/10 text-rose-300 border-rose-500/35 hover:bg-rose-500/25"
                                }`}
                                title={`Simulate server crash for ONLY ${c.name}`}
                              >
                                Crash Only
                              </button>
                              <div className="text-right font-mono tabular-nums">
                                <div className="text-sm font-bold text-white">
                                  ${c.usdcBalance.toFixed(2)}{" "}
                                  <span className="text-[10px] text-slate-400">
                                    USDC
                                  </span>
                                </div>
                                <div className="text-[11px] text-emerald-400">
                                  Total rebates: +${c.totalRebatesUsd.toFixed(2)}
                                </div>
                              </div>
                              {customers.length > 1 && (
                                <button
                                  onClick={() => removeCustomer(c.id)}
                                  className="rounded p-1 text-slate-600 hover:bg-slate-800 hover:text-rose-400 transition"
                                  title="Remove subscriber"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Live Embeddable Badge Strip */}
                  <div className="mt-5 pt-4 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={`/api/badge.svg?t=${Math.floor(
                          (quorum.lastCheckAt || 0) / 2500
                        )}`}
                        alt="Live ProofSLA Verified Badge"
                        className="h-9"
                      />
                    </div>
                    <button
                      onClick={copyQuickBadge}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition self-start sm:self-auto"
                    >
                      {copiedBadge ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied Embed
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copy Pricing Badge
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Immutable Settlement & Incident Ledger */}
            <section className="rounded-2xl border border-slate-800 bg-[#0F1420] overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 px-5 py-4">
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Immutable SLA Breach & Auto-Payout Ledger
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Public, tamper-evident reliability history — click any breach to inspect real Ed25519 watcher signatures.
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-400">
                  {incidents.length} settled incident{incidents.length === 1 ? "" : "s"}
                </span>
              </div>

              {incidents.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <Clock className="mx-auto h-7 w-7 text-slate-600" />
                  <p className="mt-2 text-sm font-medium text-slate-300">
                    No SLA breaches recorded yet — 100% uptime verified.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Click <strong className="text-rose-400">Simulate Server Crash (503)</strong> above to watch 5 regional watchers reach quorum and auto-pay all {customers.length} customers in under 1 second.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 bg-[#0B0F1A] font-mono text-[11px] text-slate-400">
                      <tr>
                        <th className="px-5 py-3">Incident</th>
                        <th className="px-4 py-3">Time</th>
                        <th className="px-4 py-3">Trigger</th>
                        <th className="px-4 py-3">Quorum</th>
                        <th className="px-4 py-3">Auto-Rebated</th>
                        <th className="px-4 py-3">Settlement</th>
                        <th className="px-5 py-3 text-right">Proof & Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {incidents.map((inc) => (
                        <tr key={inc.id} className="hover:bg-slate-800/30 transition">
                          <td className="px-5 py-3.5 font-mono font-bold text-white">
                            #{inc.id}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-slate-400 tabular-nums">
                            {formatTime(inc.timestamp)}
                          </td>
                          <td className="px-4 py-3.5 text-rose-300 font-medium">
                            {inc.reason}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-emerald-400">
                            {inc.quorumCount}/{inc.totalWatchers} Ed25519
                          </td>
                          <td className="px-4 py-3.5 font-mono text-white font-semibold tabular-nums">
                            ${inc.totalRebateUsd.toFixed(2)} USDC
                            <span className="ml-1 text-slate-400 font-normal">
                              ({inc.payouts.length} users)
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            {inc.settlementMode === "LIVE_DEVNET" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300 border border-emerald-500/30">
                                LIVE DEVNET · {inc.settlementMs}ms
                              </span>
                            ) : inc.devnetError ? (
                              <span
                                className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 border border-amber-500/35"
                                title={inc.devnetError}
                              >
                                DEVNET FALLBACK ⚠
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-300 border border-cyan-500/25">
                                SANDBOX DRY-RUN
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                            <button
                              onClick={() =>
                                setProofModalItem({ type: "incident", data: inc })
                              }
                              className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-emerald-500/50 transition"
                            >
                              Verify Proofs
                            </button>
                            {inc.explorerUrl ? (
                              <a
                                href={inc.explorerUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30 transition"
                              >
                                Explorer <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <button
                                onClick={() => setDevnetOpen(true)}
                                className="rounded-md border border-slate-800 px-2 py-1 text-[10px] font-mono text-slate-500 hover:text-cyan-300 transition"
                              >
                                Go Live ↗
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Modals */}
      <DevnetModal
        open={devnetOpen}
        onClose={() => setDevnetOpen(false)}
        solana={solana}
        vaultPubkey={provider.vaultPubkey}
        onRefresh={fetchState}
      />
      <ProofModal
        item={proofModalItem}
        onClose={() => setProofModalItem(null)}
      />
    </div>
  );
}
