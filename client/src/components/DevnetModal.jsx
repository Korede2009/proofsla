import React, { useState } from "react";
import { X, Copy, Check, ExternalLink, RefreshCw, Zap } from "lucide-react";

export default function DevnetModal({ open, onClose, solana, vaultPubkey, onRefresh }) {
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);

  if (!open) return null;

  const isLive = solana.mode === "LIVE_DEVNET";

  function copyAddress() {
    navigator.clipboard.writeText(vaultPubkey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function checkBalance() {
    setChecking(true);
    try {
      await fetch("/api/solana/refresh", { method: "POST" });
      await onRefresh();
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#0F1420] p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-mono font-semibold text-emerald-300">
              <Zap className="h-3 w-3" /> SOLANA DEVNET SETTLEMENT
            </span>
            <h3 className="mt-2 text-lg font-bold text-white">
              {isLive
                ? "Live Solana Devnet Settlement Active!"
                : "Enable 100% Real On-Chain Devnet Transactions"}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-400 leading-relaxed">
          {isLive
            ? "Your Bond Vault is funded on Solana Devnet. Every SLA breach executes a REAL atomic multi-recipient Solana transaction + Memo proof with a clickable Solana Explorer link."
            : "Right now ProofSLA runs real Ed25519 watcher signatures in Instant Sandbox Mode (so your demo always works). To broadcast REAL live transactions to Solana Devnet with clickable Solana Explorer proofs, fund this vault address with free test SOL in 10 seconds:"}
        </p>

        <div className="mt-4 rounded-xl border border-slate-800 bg-[#080B12] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Bond Vault Devnet Address</span>
            <span className="font-mono text-emerald-400 font-bold">
              {solana.vaultSolBalance.toFixed(4)} SOL
            </span>
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded-lg bg-[#0F1420] border border-slate-800 px-3 py-2 text-xs font-mono text-cyan-300">
              {vaultPubkey}
            </code>
            <button
              onClick={copyAddress}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 transition shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>

        <ol className="mt-4 space-y-2 text-xs text-slate-300 list-decimal list-inside">
          <li>Click <strong>Copy</strong> above to copy your persistent Bond Vault address.</li>
          <li>
            Open{" "}
            <a
              href="https://faucet.solana.com"
              target="_blank"
              rel="noreferrer"
              className="text-emerald-400 underline hover:text-emerald-300 inline-flex items-center gap-1"
            >
              faucet.solana.com <ExternalLink className="h-3 w-3" />
            </a>{" "}
            → select <strong>Devnet</strong> → paste the address → request free test SOL.
          </li>
          <li>Click <strong>Check Devnet Balance</strong> below. Once balance ≥ 0.01 SOL, all future SLA crashes settle LIVE on Solana Devnet!</li>
        </ol>

        <div className="mt-6 flex items-center justify-between gap-3">
          <a
            href={`https://explorer.solana.com/address/${vaultPubkey}?cluster=devnet`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-400 hover:text-cyan-300"
          >
            View Vault on Explorer <ExternalLink className="h-3.5 w-3.5" />
          </a>

          <button
            onClick={checkBalance}
            disabled={checking}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
            {checking ? "Syncing Devnet..." : "Check Devnet Balance"}
          </button>
        </div>
      </div>
    </div>
  );
}
