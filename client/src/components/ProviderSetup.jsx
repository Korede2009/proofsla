import React, { useState } from "react";
import { Shield, PlusCircle, Globe, Copy, Check, Save } from "lucide-react";

export default function ProviderSetup({ state, onRefresh }) {
  const [name, setName] = useState(state.provider.name);
  const [maxLatencyMs, setMaxLatencyMs] = useState(state.provider.maxLatencyMs);
  const [rebatePct, setRebatePct] = useState(state.provider.rebatePct);
  const [topUpUsd, setTopUpUsd] = useState(5000);
  const [useExternalUrl, setUseExternalUrl] = useState(state.useExternalUrl);
  const [externalUrl, setExternalUrl] = useState(
    state.externalUrl || "https://api.github.com"
  );
  const [savedMsg, setSavedMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [badgeCopied, setBadgeCopied] = useState(false);

  const badgeOrigin =
    typeof window !== "undefined" ? window.location.origin : "https://your-proofsla-url";
  const embedSnippet = `<a href="${badgeOrigin}" target="_blank" rel="noreferrer">\n  <img src="${badgeOrigin}/api/badge.svg" alt="ProofSLA Verified Uptime Bond" />\n</a>`;

  async function saveConfig(e) {
    e.preventDefault();
    setErrorMsg("");
    setSavedMsg("");
    const res = await fetch("/api/provider/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        maxLatencyMs: Number(maxLatencyMs),
        rebatePct: Number(rebatePct),
        useExternalUrl,
        externalUrl,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setSavedMsg("Provider SLA policy updated live!");
      setTimeout(() => setSavedMsg(""), 2500);
      onRefresh();
    } else {
      setErrorMsg(data.error || "Could not update policy.");
    }
  }

  async function handleTopUp() {
    const res = await fetch("/api/provider/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topUpUsd: Number(topUpUsd) }),
    });
    if (res.ok) {
      setSavedMsg(`+$${Number(topUpUsd).toLocaleString()} USDC locked into bond vault!`);
      setTimeout(() => setSavedMsg(""), 2500);
      onRefresh();
    }
  }

  function copyEmbed() {
    navigator.clipboard.writeText(embedSnippet);
    setBadgeCopied(true);
    setTimeout(() => setBadgeCopied(false), 1800);
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Provider SLA Policy Form */}
      <form
        onSubmit={saveConfig}
        className="rounded-2xl border border-slate-800 bg-[#0F1420] p-6 space-y-5"
      >
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg bg-emerald-500/15 p-2 text-emerald-400">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Configure SLA Bond Policy</h2>
            <p className="text-xs text-slate-400">
              Customize your service name, latency threshold, auto-rebate %, or monitor a real external HTTPS URL.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Monitored Service Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Max Latency SLA (ms)
              </label>
              <input
                type="number"
                min={100}
                max={10000}
                value={maxLatencyMs}
                onChange={(e) => setMaxLatencyMs(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3.5 py-2 text-sm font-mono text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Auto-Rebate per Breach (%)
              </label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={50}
                value={rebatePct}
                onChange={(e) => setRebatePct(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3.5 py-2 text-sm font-mono text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Real External URL Toggle */}
          <div className="rounded-xl border border-slate-800 bg-[#080B12] p-4 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-cyan-400" />
                <span className="text-sm font-medium text-white">
                  Monitor a Live External HTTPS URL
                </span>
              </div>
              <input
                type="checkbox"
                checked={useExternalUrl}
                onChange={(e) => setUseExternalUrl(e.target.checked)}
                className="h-4 w-4 accent-emerald-400"
              />
            </label>
            <p className="text-xs text-slate-400">
              Leave unchecked to use the built-in controllable API simulator (recommended for live demos). Check to point the 5 watchers at any real public endpoint (e.g. a broken URL like <code className="text-cyan-300">https://httpstat.us/503</code>).
            </p>
            {useExternalUrl && (
              <input
                type="url"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://api.example.com/health"
                className="w-full rounded-lg border border-slate-700 bg-[#0F1420] px-3 py-2 text-xs font-mono text-cyan-200 focus:border-cyan-400 focus:outline-none"
              />
            )}
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {errorMsg ? (
            <span className="text-xs font-medium text-rose-400">{errorMsg}</span>
          ) : savedMsg ? (
            <span className="text-xs font-medium text-emerald-400">{savedMsg}</span>
          ) : (
            <span className="text-xs text-slate-500">Public HTTPS URLs only (SSRF-protected)</span>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition"
          >
            <Save className="h-4 w-4" /> Save Policy
          </button>
        </div>
      </form>

      {/* Right column: Top-up Vault + Embeddable Badge */}
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-800 bg-[#0F1420] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-cyan-500/15 p-2 text-cyan-400">
              <PlusCircle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">Deposit Additional USDC Bond</h3>
              <p className="text-xs text-slate-400">
                Higher locked bonds increase customer trust and cover larger subscriber bases.
              </p>
            </div>
          </div>

          <div className="flex gap-3">
            <input
              type="number"
              min={100}
              step={500}
              value={topUpUsd}
              onChange={(e) => setTopUpUsd(e.target.value)}
              className="flex-1 rounded-lg border border-slate-700 bg-[#080B12] px-3.5 py-2 text-sm font-mono text-white focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleTopUp}
              className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-sm font-semibold text-cyan-300 hover:bg-cyan-500/25 transition"
            >
              + Lock USDC
            </button>
          </div>
          <div className="text-xs font-mono text-slate-400">
            Current Vault Balance:{" "}
            <span className="text-emerald-400 font-bold">
              ${state.provider.lockedBondUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })} USDC
            </span>
          </div>
        </div>

        {/* Embeddable Live Trust Badge */}
        <div className="rounded-2xl border border-slate-800 bg-[#0F1420] p-6 space-y-4">
          <div>
            <h3 className="text-lg font-bold text-white">Embeddable Pricing-Page Trust Badge</h3>
            <p className="text-xs text-slate-400 mt-1">
              Startups paste this live SVG widget onto their pricing page to prove their SLA is backed by real locked capital on Solana—updating automatically in real time.
            </p>
          </div>

          <div className="rounded-xl border border-dashed border-slate-700 bg-[#080B12] p-5 flex items-center justify-center">
            <img
              src={`/api/badge.svg?t=${Math.floor((state.quorum.lastCheckAt || 0) / 2500)}`}
              alt="ProofSLA Live Verified Badge"
              className="max-w-full"
            />
          </div>

          <div className="relative">
            <pre className="rounded-lg border border-slate-800 bg-[#070A10] p-3 text-[11px] font-mono text-slate-300 overflow-x-auto">
              {embedSnippet}
            </pre>
            <button
              type="button"
              onClick={copyEmbed}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition"
            >
              {badgeCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied Embed Snippet
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy HTML Embed Code
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
